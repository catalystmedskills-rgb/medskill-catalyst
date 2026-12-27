import { db } from "@/src/lib/db";
import { requireStaff } from "@/src/lib/auth";
import { EVENT, mode } from "@/src/modules/workshop/event";
import { whatsappReady } from "@/src/modules/workshop/whatsapp";
import { groupInvite } from "@/src/modules/workshop/confirmation";
import { deliver } from "@/src/modules/workshop/mail";
import { revalidatePath } from "next/cache";

export const dynamic = "force-dynamic";
async function edit(data: FormData) {
  "use server";
  await requireStaff("ADMIN");
  await db.workshopBooking.updateMany({
    where: {
      event: EVENT,
      id: String(data.get("id")),
      paid: { not: null },
      refunded: null,
    },
    data: {
      attended1: data.has("sat"),
      attended2: data.has("sun"),
      upgraded: data.has("upgrade"),
      ...(!data.has("followup") ? { followup: false } : {}),
      ...(!data.has("whatsapp") ? { whatsapp: false } : {}),
    },
  });
  revalidatePath("/admin/workshop");
}
async function retry() {
  "use server";
  await requireStaff("ADMIN");
  if (process.env.FOUNDATION_ENABLED === "true") await deliver();
  revalidatePath("/admin/workshop");
}
export default async function WorkshopAdmin() {
  await requireStaff("ADMIN");
  if (process.env.FOUNDATION_ENABLED !== "true")
    return (
      <p>
        Workshop delivery paused. Review the{" "}
        <a href="/workshop">workshop page</a>.
      </p>
    );
  const all = await db.workshopBooking.findMany({
    where: { event: EVENT },
    include: { messages: true },
    orderBy: { created: "desc" },
  });
  const active = all.filter((b) => b.paid && !b.refunded);
  const revenue = active.reduce((sum, b) => sum + b.amount, 0) / 100;
  const waReady = whatsappReady();
  const pending = active
    .flatMap((b) => b.messages)
    .filter((m) => !m.sent && m.attempts < 8 && m.due <= new Date());
  const due = pending.filter(m => waReady || !m.kind.startsWith("wa_"));
  const held = pending.length - due.length;
  const sources = Array.from(
    new Set(
      all.map((b) =>
        String(
          (b.attribution as { utm_source?: string }).utm_source || "direct",
        ),
      ),
    ),
  );
  return (
    <section className="grid gap-5">
      <h1 className="text-2xl font-bold">January Foundation · {mode()}</h1>
      <p>
        {all.length} checkout starts · {active.length} paid · ₹
        {revenue.toLocaleString("en-IN")} gross after excluding refunds ·{" "}
        {active.filter((b) => b.attended1 && b.attended2).length} attended both
        · {active.filter((b) => b.upgraded).length} upgrades
      </p>
      <div>
        {sources.map((s) => {
          const group = all.filter(
            (b) =>
              ((b.attribution as { utm_source?: string }).utm_source ||
                "direct") === s,
          );
          return (
            <p key={s}>
              {s} · {group.filter((b) => b.paid && !b.refunded).length} paid of{" "}
              {group.length}
            </p>
          );
        })}
      </div>
      <div className="rounded border p-4">
        <h2 className="font-semibold">January delivery</h2>
        <p>Group invitation {groupInvite() ? "configured" : "hidden"} · WhatsApp {waReady ? "configured" : "paused"} · {held} WhatsApp messages held</p>
        <p>{active.filter(b=>b.attended1).length} attended Day 1 · {active.filter(b=>b.attended2).length} attended Day 2</p>
        <p>Queued now · {due.filter(m=>!m.kind.startsWith("wa_")).length} email · {due.filter(m=>m.kind.startsWith("wa_")).length} WhatsApp</p>
      </div>
      <form action={retry}>
        <button
          disabled={!due.length}
          className="rounded bg-brand-navy px-3 py-2 text-white"
        >
          Send next batch · {due.length} due
        </button>
      </form>
      {all.map((b) => (
        <form key={b.id} action={edit} className="grid gap-2 border-b py-3">
          <input type="hidden" name="id" value={b.id} />
          <strong>
            {b.name} · {b.stage} ·{" "}
            {b.refunded ? "Refund recorded" : b.paid ? "Paid" : "Pending"}
          </strong>
          <p>
            {b.email} · {b.phone} · {b.orderId} · {b.paymentId}
          </p>
          {b.paid && !b.refunded && (
            <>
              <p>
                {b.messages
                  .map(
                    (m) =>
                      m.kind +
                      " " +
                      (m.sent
                        ? "sent"
                        : m.attempts >= 8
                          ? "skipped or failed"
                          : m.attempts
                            ? "retry"
                            : "scheduled"),
                  )
                  .join(" · ")}
              </p>
              <div className="flex flex-wrap gap-4">
                {[
                  ["sat", "Day 1", b.attended1],
                  ["sun", "Day 2", b.attended2],
                  ["upgrade", "Immersion paid", b.upgraded],
                  ["followup", "Email opt-in", b.followup],
                  ["whatsapp", "WhatsApp opt-in", b.whatsapp],
                ].map(([name, label, value]) => (
                  <label key={String(name)}>
                    <input
                      type="checkbox"
                      name={String(name)}
                      defaultChecked={!!value}
                      disabled={
                        !value && (name === "followup" || name === "whatsapp")
                      }
                    />{" "}
                    {label}
                  </label>
                ))}
                <button className="underline">Save</button>
              </div>
            </>
          )}
        </form>
      ))}
    </section>
  );
}
