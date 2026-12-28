import "server-only";
import { z } from "zod";
import { db } from "@/src/lib/db";
import { can, Permission } from "@/src/lib/permissions";
import { CredentialError } from "@/src/modules/credentials/errors";
import { isAdmin, type Actor } from "./people";

/**
 * Payments that need a person. A case can only be opened by the Razorpay
 * webhook, after its signature was checked: nobody can type one in. Nothing
 * here calls Razorpay, moves money or messages a customer.
 */
type Captured = { id: string; order_id?: string; amount?: number; currency?: string; method?: string; email?: string; contact?: string };

/** Called by the webhook for a captured payment no order here explains. Safe to repeat. */
export async function openPaymentCase(p: Captured) {
  await db.paymentCase.createMany({
    data: [{ provider_payment_id: p.id, provider_order_id: p.order_id ?? "", amount_paise: p.amount ?? 0, currency: p.currency ?? "INR", method: p.method ?? "", payer_email: p.email ?? "", payer_phone: p.contact ?? "" }],
    skipDuplicates: true,
  });
}

function need(actor: Actor) {
  if (!can(actor.role, Permission.PaymentsManage)) throw new CredentialError("Only accounts can work on payments.", "NOT_ALLOWED");
}

export async function listCases(actor: Actor, closed = false) {
  need(actor);
  return db.paymentCase.findMany({ where: { state: closed ? { in: ["matched", "refunded"] } : { in: ["open", "refund_requested"] } }, orderBy: closed ? { closed_at: "desc" } : { at: "asc" }, take: 100, include: { owner: { select: { name: true } }, closed_by: { select: { name: true } } } });
}

/** Records of exactly this amount that are still unpaid. */
export async function candidates(actor: Actor, amountPaise: number) {
  need(actor);
  const [bookings, invoices] = await Promise.all([
    db.workshopBooking.findMany({ where: { amount: amountPaise, paid: null, refunded: null }, orderBy: { created: "desc" }, take: 30 }),
    db.invoice.findMany({ where: { total: amountPaise / 100, status: { not: "paid" } }, orderBy: { created_at: "desc" }, take: 30 }),
  ]);
  return [
    ...bookings.map((b) => ({ type: "workshop" as const, id: b.id, name: b.name, detail: `Workshop booking, ${b.email}`, at: b.created })),
    ...invoices.map((i) => ({ type: "invoice" as const, id: String(i.id), name: i.bill_name, detail: `Invoice ${i.invoice_no}${i.bill_email ? `, ${i.bill_email}` : ""}`, at: i.created_at })),
  ];
}

/** Webhook deliveries that arrived but never finished. Razorpay retries these; after a while someone should look. */
export async function stuckEvents(actor: Actor, now = new Date()) {
  need(actor);
  return db.webhookEvent.findMany({ where: { processed_at: null, created_at: { lt: new Date(now.getTime() - 15 * 60_000) } }, orderBy: { created_at: "desc" }, take: 20, select: { id: true, type: true, created_at: true } });
}

const on = { id: z.string().min(1), version: z.number().int() };
const operation = z.discriminatedUnion("op", [
  z.object({ op: z.literal("case.take"), ...on }),
  z.object({ op: z.literal("case.match"), ...on, type: z.enum(["workshop", "invoice"]), target: z.string().min(1).max(64) }),
  z.object({ op: z.literal("case.explain"), ...on, note: z.string().trim().min(3, "Say what the payment was for.").max(500) }),
  z.object({ op: z.literal("case.refund"), ...on, note: z.string().trim().min(3, "Say why it should be refunded.").max(500) }),
  z.object({ op: z.literal("case.refunded"), ...on, reference: z.string().trim().min(3, "Enter the Razorpay refund reference.").max(100) }),
  z.object({ op: z.literal("case.reopen"), ...on }),
]);
const changed = () => new CredentialError("Someone else changed this payment. Refresh and try again.", "CONFLICT");

export async function runPayment(actor: Actor, raw: unknown) {
  need(actor);
  const o = operation.parse(raw);
  const now = new Date();
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM payment_cases WHERE id = ${o.id} FOR UPDATE`;
    const c = await tx.paymentCase.findUnique({ where: { id: o.id } });
    if (!c) throw new CredentialError("Payment not found.", "NOT_FOUND");
    if (c.version !== o.version) throw changed();
    const from = (...states: string[]) => { if (!states.includes(c.state)) throw changed(); };
    const closing = { closed_at: now, closed_by_id: actor.id, owner_id: c.owner_id ?? actor.id };
    const data = await (async () => {
      switch (o.op) {
        case "case.take": from("open"); return { owner_id: actor.id };
        case "case.explain": from("open"); return { state: "matched", matched_type: "other", note: o.note, ...closing };
        case "case.refund": from("open"); return { state: "refund_requested", note: o.note, owner_id: c.owner_id ?? actor.id };
        case "case.reopen": from("refund_requested"); return { state: "open" };
        case "case.refunded":
          if (!isAdmin(actor)) throw new CredentialError("Only an admin can confirm a refund.", "NOT_ALLOWED");
          from("refund_requested");
          return { state: "refunded", note: `${c.note} (${o.reference})`, ...closing };
        case "case.match": {
          from("open");
          if (c.currency !== "INR") throw new CredentialError("Only rupee payments can be matched here.");
          if (o.type === "workshop") {
            const b = await tx.workshopBooking.findUnique({ where: { id: o.target } });
            if (!b) throw new CredentialError("Booking not found.", "NOT_FOUND");
            if (b.paid) throw new CredentialError("That booking is already paid.", "CONFLICT");
            if (b.amount !== c.amount_paise) throw new CredentialError("The amounts don’t match.");
            const { count } = await tx.workshopBooking.updateMany({ where: { id: b.id, paid: null, refunded: null }, data: { paid: c.at, paymentId: c.provider_payment_id } });
            if (!count) throw new CredentialError("That booking is already paid.", "CONFLICT");
          } else {
            if (!/^\d{1,18}$/.test(o.target)) throw new CredentialError("Invoice not found.", "NOT_FOUND");
            const i = await tx.invoice.findUnique({ where: { id: BigInt(o.target) } });
            if (!i) throw new CredentialError("Invoice not found.", "NOT_FOUND");
            if (Math.round(Number(i.total) * 100) !== c.amount_paise) throw new CredentialError("The amounts don’t match.");
            const { count } = await tx.invoice.updateMany({ where: { id: i.id, status: { not: "paid" } }, data: { status: "paid", updated_at: now } });
            if (!count) throw new CredentialError("That invoice is already paid.", "CONFLICT");
          }
          return { state: "matched", matched_type: o.type, matched_id: o.target, ...closing };
        }
      }
    })();
    await tx.paymentCase.update({ where: { id: c.id }, data: { ...data, version: { increment: 1 } } });
    await tx.auditLog.create({ data: { actor_id: actor.id, action: `payment.${o.op.slice(5)}`, entity_type: "payment_case", entity_id: c.id, before: { state: c.state, owner_id: c.owner_id }, after: data as object } });
  });
}
