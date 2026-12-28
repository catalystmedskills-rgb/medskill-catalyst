import {
  confirmationEmail,
  isNote,
  notes,
  noteEmail,
  noteUntil,
} from "./confirmation";
import { isWaNote, waNotes } from "./templates";
import { whatsappReady, sendReminder } from "./whatsapp";
import { db } from "@/src/lib/db";
import { sendEmail } from "@/src/lib/email";
import { CONSENT, EVENT, PRICE, START, meetings } from "./event";

const hour = 3600000;
/** Every learner gets the emails. WhatsApp opt-in adds messages; it never replaces one. */
export function schedule(now: number, followup: boolean, whatsapp = false) {
  const entries: [string, number][] = [["confirmation", now]];
  const add = (kind: string, at: number) => {
    const due = START + at * hour;
    // Skip lessons that would land on top of the confirmation. Session-day
    // reminders only need an hour's gap.
    const sessionDay = /day[12]$/.test(kind);
    if (due - now >= (sessionDay ? 1 : 24) * hour) entries.push([kind, due]);
  };
  for (const [kind, { at }] of Object.entries(notes)) add(kind, at);
  if (whatsapp)
    for (const [kind, { at }] of Object.entries(waNotes)) add("wa_" + kind, at);
  entries.push(["recap", START + 42 * hour]);
  if (followup) entries.push(["immersion", START + 90 * hour]);
  return entries
    .filter(([kind, due]) => kind === "confirmation" || due > now)
    .map(([kind, due]) => ({ kind, due: new Date(due) }))
    .sort((a, b) => +a.due - +b.due);
}
export async function capture(p: {
  id: string;
  order_id: string;
  amount?: number;
  currency?: string;
  status: string;
}) {
  const b = await db.workshopBooking.findUnique({
    where: { orderId: p.order_id },
  });
  if (!b) return false;
  if (
    p.status !== "captured" ||
    p.amount !== PRICE ||
    b.amount !== PRICE ||
    p.currency !== "INR" ||
    b.event !== EVENT ||
    (b.paymentId && b.paymentId !== p.id)
  )
    throw Error("Invalid workshop capture");
  const test = !!process.env.RAZORPAY_KEY_ID?.startsWith("rzp_test_");
  const now = new Date();
  await db.$transaction(async (tx) => {
    const updated = await tx.workshopBooking.updateMany({
      where: { id: b.id, paid: null, refunded: null },
      data: { paymentId: p.id, paid: now },
    });
    if (updated.count)
      await tx.workshopMessage.createMany({
        data: schedule(
          now.getTime(),
          b.followup,
          b.whatsapp && b.consentVersion === CONSENT,
        )
          .filter((m) => !test || m.kind === "confirmation")
          .map((m) => ({ ...m, bookingId: b.id })),
      });
  });
  await deliver(b.id);
  return true;
}
/**
 * What Razorpay has confirmed as refunded, added up from the signed messages we
 * store. Each refund counts once however often it is delivered, in any order.
 * Unclear entries are left out, so the total is never higher than the truth.
 */
async function confirmedRefunds(paymentId: string) {
  const stored = await db.webhookEvent.findMany({
    where: {
      provider: "razorpay",
      type: "refund.processed",
      payload: { path: ["payload", "refund", "entity", "payment_id"], equals: paymentId },
    },
    select: { payload: true },
  });
  const amounts = new Map<string, number>();
  let unclear = false;
  for (const { payload } of stored) {
    const refund: Record<string, unknown> =
      (payload as unknown as { payload?: { refund?: { entity?: Record<string, unknown> } } }).payload?.refund?.entity ?? {};
    const { id, amount, currency } = refund;
    if (typeof id !== "string" || typeof amount !== "number" || !Number.isSafeInteger(amount) || amount <= 0 || currency !== "INR") {
      unclear = true;
      continue;
    }
    const seen = amounts.get(id);
    if (seen !== undefined && seen !== amount) unclear = true;
    amounts.set(id, Math.min(seen ?? amount, amount));
  }
  return { total: [...amounts.values()].reduce((sum, n) => sum + n, 0), unclear };
}
/**
 * Record a processed refund. This is bookkeeping, so it runs even while the
 * workshop is switched off.
 *
 * Business rule (owner decision, 28 Dec 2026): a learner keeps their place until
 * the full payment has been refunded.
 */
export async function recordRefund(
  paymentId: string,
  payment?: { id: string; order_id: string; captured?: boolean; amount_refunded?: number },
) {
  // The refund can arrive before we have recorded the capture. Razorpay also
  // refunds attempts it never captured; those must leave the booking payable.
  const orderId =
    payment?.captured === true && payment.id === paymentId && payment.order_id ? payment.order_id : null;
  const booking = await db.workshopBooking.findFirst({
    where: { refunded: null, OR: [{ paymentId }, ...(orderId ? [{ orderId, paid: null }] : [])] },
    select: { id: true, amount: true },
  });
  if (!booking) return;
  const { total, unclear } = await confirmedRefunds(paymentId);
  if (total < booking.amount) {
    // Razorpay does not say whether its own running total includes refunds still
    // in progress, so that figure alone never ends someone's place.
    if (unclear || (payment?.amount_refunded ?? 0) >= booking.amount)
      console.error("[workshop] refund needs a manual check, place kept", booking.id, { confirmed: total, reported: payment?.amount_refunded ?? null });
    return;
  }
  const refunded = new Date();
  if (orderId) {
    // Record both, so the late capture can't confirm the place.
    const early = await db.workshopBooking.updateMany({
      where: { orderId, paid: null },
      data: { paymentId, paid: refunded, refunded },
    });
    if (early.count) return;
  }
  // Checked second: a capture recorded a moment ago is found here by its payment.
  await db.workshopBooking.updateMany({
    where: { paymentId, refunded: null },
    data: { refunded },
  });
}
export async function deliver(bookingId?: string) {
  const urls = meetings();
  if (!urls) throw Error("Meeting links missing");
  const test = !!process.env.RAZORPAY_KEY_ID?.startsWith("rzp_test_");

  const now = new Date();
  const waReady = whatsappReady();
  const due = await db.workshopMessage.findMany({
    where: {
      bookingId,
      sent: null,
      due: { lte: now },
      attempts: { lt: 8 },
      // While WhatsApp is switched off its messages wait, so they can't hold up email.
      ...(waReady ? {} : { NOT: { kind: { startsWith: "wa_" } } }),
      booking: { event: EVENT, paid: { not: null }, refunded: null },
    },

    take: 30,
    orderBy: { due: "asc" },
  });
  let delivered = 0;
  const started = Date.now();
  for (const m of due) {
    if (Date.now() - started > 44000) break;
    // Check the current consent and refund state again just before claiming a queued send.
    const b = await db.workshopBooking.findFirst({
      where: {
        id: m.bookingId,
        paid: { not: null },
        refunded: null,
        event: EVENT,
      },
    });
    if (!b) continue;
    const wa = m.kind.startsWith("wa_");
    const key = m.kind.replace(/^wa_/, "");
    const content = wa
      ? null
      : key === "confirmation"
        ? confirmationEmail(urls, test, b.name)
        : isNote(key)
          ? noteEmail(key, urls, b.name)
          : null;
    const copy: Record<string, [string, string, number]> = {
      recap: [
        "Your MedTech role map",
        "Pick one device, two employers and a role at each. Compare two job descriptions. Reply with the skill you want to practise first.",
        START + 84 * hour,
      ],
      immersion: [
        "Would you like to explore the Immersion Program?",
        "The optional ₹25,000 (plus GST) program goes deeper into hospital buying, MedTech sales and careers. Reply INTERESTED for a conversation or STOP to opt out.",
        START + 168 * hour,
      ],
    };
    const waUntil =
      isWaNote(key) && b.whatsapp && b.consentVersion === CONSENT
        ? START + waNotes[key].until * hour
        : 0;
    const [subject, text, until] = wa
      ? (["", "", waUntil] as const)
      : content
        ? ([
            content.subject,
            content.text,
            isNote(key) ? noteUntil(key) : Infinity,
          ] as const)
        : (copy[key] ?? ["", "", 0]);

    if (
      (test && key !== "confirmation") ||
      Date.now() >= until ||
      (m.kind === "immersion" && (!b.followup || b.upgraded))
    ) {
      await db.workshopMessage.update({
        where: { id: m.id },
        data: { attempts: 8 },
      });
      continue;
    }
    const claim = await db.workshopMessage.updateMany({
      where: { id: m.id, sent: null, due: { lte: now }, attempts: m.attempts },
      data: { attempts: { increment: 1 }, due: new Date(+now + 10 * 60000) },
    });
    if (!claim.count) continue;
    const body = text + "\n\nMedSkills Catalyst · info@medskillscatalyst.com";
    const result = wa
      ? { ok: await sendReminder(b.phone, m.kind, urls).catch(() => false) }
      : await sendEmail({
          to: b.email,
          subject,
          text: content ? text : body,
          html: content
            ? content.html
            : "<p>" +
              body
                .replaceAll("&", "&amp;")
                .replaceAll("<", "&lt;")
                .replaceAll("\n", "<br>") +
              "</p>",
          timeoutMs: 7000,
          idempotencyKey: "workshop-" + m.id,
        });
    if (result.ok) {
      await db.workshopMessage.update({
        where: { id: m.id },
        data: { sent: new Date() },
      });
      delivered++;
    }
    if (due.length > 1) await new Promise((r) => setTimeout(r, 550));
  }
  return { attempted: due.length, delivered };
}
