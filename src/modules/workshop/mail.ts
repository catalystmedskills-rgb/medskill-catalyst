import { whatsappReady, sendReminder } from "./whatsapp";
import { db } from "@/src/lib/db";
import { sendEmail } from "@/src/lib/email";
import { EVENT, PRICE, START, meetings } from "./event";

const hour = 3600000;
export function schedule(now: number, followup: boolean, whatsapp = false) {
  const entries: [string, number][] = [
    ["confirmation", now],
    ["prep", START - 60 * hour],
    ["saturday", START - 12 * hour],
    ["sunday", START + 12 * hour],
    ["recap", START + 36 * hour],
  ];
  if (whatsapp)
    entries.push(
      ["wa_saturday", START - 12 * hour],
      ["wa_sunday", START + 12 * hour],
    );
  if (followup) entries.push(["immersion", START + 84 * hour]);
  return entries
    .filter(([kind, due]) => kind === "confirmation" || due > now)
    .map(([kind, due]) => ({ kind, due: new Date(due) }));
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
  const now = new Date();
  await db.$transaction(async (tx) => {
    const updated = await tx.workshopBooking.updateMany({
      where: { id: b.id, paid: null },
      data: { paymentId: p.id, paid: now },
    });
    if (updated.count)
      await tx.workshopMessage.createMany({
        data: schedule(
          now.getTime(),
          b.followup,
          b.whatsapp && whatsappReady(),
        ).map((m) => ({ ...m, bookingId: b.id })),
      });
  });
  await deliver(b.id);
  return true;
}
export async function deliver(bookingId?: string) {
  const urls = meetings();
  if (!urls) throw Error("Meeting links missing");
  const now = new Date();
  const due = await db.workshopMessage.findMany({
    where: {
      bookingId,
      sent: null,
      due: { lte: now },
      attempts: { lt: 8 },
      booking: { event: EVENT, paid: { not: null }, refunded: null },
    },
    include: { booking: true },
    take: 30,
    orderBy: { due: "asc" },
  });
  let delivered = 0;
  const started = Date.now();
  for (const m of due) {
    if (Date.now() - started > 44000) break;
    const b = m.booking;
    const copy: Record<string, [string, string, number]> = {
      confirmation: [
        "Your ₹2,500 workshop booking is confirmed",
        "Save these private links for 23 and 24 January 2027, both at 6 PM IST.\nSaturday " +
          urls[0] +
          "\nSunday " +
          urls[1],
        Infinity,
      ],
      prep: [
        "Bring one device question",
        "Pick a device you have seen in a hospital. What does it measure and who chooses it? Bring your answer on Saturday.",
        START - 12 * hour,
      ],
      saturday: [
        "Day 1 starts today at 6 PM IST",
        "Join the live Foundation workshop on 23 January. " + urls[0],
        START,
      ],
      sunday: [
        "Day 2 starts today at 6 PM IST",
        "Bring your device example. We’ll map employers and roles. " + urls[1],
        START + 24 * hour,
      ],
      recap: [
        "Your MedTech role map",
        "Pick one device, two employers and a role at each. Compare two job descriptions. Reply with the skill you want to practise first.",
        START + 84 * hour,
      ],
      immersion: [
        "Would you like to explore the Immersion Program?",
        "The optional ₹25,000 program goes deeper into hospital buying, device sales and careers. Reply INTERESTED for a conversation or STOP to opt out.",
        START + 168 * hour,
      ],
    };
    const wa = m.kind.startsWith("wa_");
    const [subject, text, until] = copy[m.kind.replace(/^wa_/, "")];
    if (
      (wa && !b.whatsapp) ||
      +now >= until ||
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
      ? { ok: await sendReminder(b.phone, m.kind).catch(() => false) }
      : await sendEmail({
          to: b.email,
          subject,
          text: body,
          html:
            "<p>" +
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
