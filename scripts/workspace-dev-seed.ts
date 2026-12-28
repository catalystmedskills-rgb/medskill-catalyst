/**
 * LOCAL ONLY. Fills an empty local database with made-up people and work, so
 * the workspace can be tried as a speaker, editor, manager, sales or accounts.
 *   DATABASE_URL=postgresql://…localhost… npx tsx --conditions=react-server scripts/workspace-dev-seed.ts
 */
import { randomUUID } from "node:crypto";
import { db } from "@/src/lib/db";
import type { StaffRole } from "@/src/generated/prisma/enums";
import { runContentOperation } from "@/src/modules/content/service";
import { runPlanOperation } from "@/src/modules/content/plan";
import { createWork } from "@/src/modules/hub/work";
import { openPaymentCase } from "@/src/modules/workspace/payments";
import { saveProfile } from "@/src/modules/workspace/people";

const host = new URL(process.env.DATABASE_URL ?? "postgresql://none").hostname;
if (!["localhost", "127.0.0.1"].includes(host)) throw new Error("This only runs against a database on this computer.");

const day = (n: number) => new Date(Date.now() + 330 * 60_000 + n * 864e5).toISOString().slice(0, 10);
const v = async (id: string) => ({ id, version: (await db.contentPost.findUniqueOrThrow({ where: { id } })).version });

async function main() {
  if (await db.staffUser.count({ where: { clerk_user_id: { startsWith: "seed-" } } })) return console.log("Already seeded.");
  const person = (name: string, role: StaffRole) => db.staffUser.create({ data: { name, role, email: `${name.toLowerCase().replace(/\W+/g, ".")}@example.test`, clerk_user_id: `seed-${randomUUID()}` } });
  const owner = await person("Asha Owner", "ADMIN"), gagan = await person("Gagan Victor", "VIEWER"), shilpi = await person("Shilpi Verma", "VIEWER"), mira = await person("Mira Content", "COUNSELOR"), dev = await person("Dev Editor", "VIEWER"), ravi = await person("Ravi Sales", "COUNSELOR"), neha = await person("Neha Sales Lead", "COUNSELOR"), kabir = await person("Kabir Accounts", "ACCOUNTS");
  const profile = (s: { id: string }, department: string, designation: string, managerId: string | null, workScope: "own" | "team" | "org" = "own", leadScope: "own" | "team" = "own") => saveProfile(owner, { staffId: s.id, department, designation, managerId, workScope, leadScope });
  await profile(gagan, "Founders", "Co-founder and speaker", null); await profile(shilpi, "Founders", "Co-founder and speaker", null);
  await profile(mira, "Marketing", "Content manager", owner.id, "team"); await profile(dev, "Creative", "Video editor", mira.id);
  await profile(neha, "Sales", "Sales manager", owner.id, "team", "team"); await profile(ravi, "Sales", "Sales executive", neha.id); await profile(kabir, "Finance", "Accountant", owner.id);

  for (const s of [gagan, shilpi]) await runPlanOperation(owner, { op: "speaker.save", name: s.name, staff_id: s.id, active: true });
  await runPlanOperation(owner, { op: "member.set", staff_id: dev.id, role: "editor" });
  for (const s of [owner, gagan]) await runContentOperation(owner, { op: "approver.set", staff: s.id, approved: true });
  await runPlanOperation(owner, { op: "campaign.save", id: "jan-test", name: "January workshop (test)", starts_on: day(-5), ends_on: day(20), event_starts: day(12), event_ends: day(13) });
  const sp = Object.fromEntries((await db.contentSpeaker.findMany()).map((s) => [s.staff_id!, s.id]));

  const script = "You studied biology for three years. Nobody told you hospitals are hiring for this.\n\nThere are two people in every cath lab who are not doctors and not nurses.\n\nOne of them knows the device better than anyone in the room.\n\nThat could be you.\n\nMost graduates never hear about this job, because colleges do not talk about it.\n\nSo here is what the day looks like. You reach the hospital by eight. You check the devices for the first case. You stand next to the surgeon and answer questions.\n\nIf that sounds like you, follow along. This week I am explaining how people get in.";
  const make = async (title: string, speaker: string, at: number, platform = "Instagram", format = "Reel") => {
    const id = `seed-${randomUUID().slice(0, 8)}`;
    await runPlanOperation(mira, { op: "item.create", id, changes: { title, platform, format, date: day(at), time: "19:30", campaign_id: "jan-test", script, direction: "Stand near the window. Hold the catheter model at the end.", captions: [{ id: "A", text: "Which part surprised you?" }], caption_pick: "A", owner_id: mira.id, editor_id: dev.id, speaker_id: sp[speaker] } });
    return id;
  };
  const approve = async (id: string) => runPlanOperation(owner, { op: "idea.decide", items: [await v(id)], decision: "approved" });
  const scripted = async (id: string) => { await approve(id); await runPlanOperation(mira, { op: "script.submit", ...(await v(id)) }); await runPlanOperation(owner, { op: "script.decide", ...(await v(id)), decision: "approved" }); };

  const g = [await make("The hospital job nobody told you about", gagan.id, 3), await make("What a clinical specialist does by 9 am", gagan.id, 5), await make("Three questions MedTech interviews always ask", gagan.id, 8, "YouTube", "Short")];
  const s = [await make("Biotech graduate? Read this before your MBA", shilpi.id, 4), await make("How I would start again in 2027", shilpi.id, 9, "LinkedIn", "Video")];
  for (const id of [...g, ...s]) await scripted(id);
  await runPlanOperation(mira, { op: "shoot.save", speaker_id: sp[gagan.id], starts_at: `${day(1)}T10:00`, minutes: 60, location: "Office studio", props: "catheter model, navy shirt", items: g.slice(0, 2) });
  const review = await make("Cath lab tour in 40 seconds", shilpi.id, 6);
  await approve(review); await runPlanOperation(mira, { op: "script.submit", ...(await v(review)) });
  for (let i = 1; i <= 4; i++) await make(`Proposed idea ${i}`, gagan.id, 10 + i);

  await createWork(mira, { area: "CONTENT", title: "Workshop banner for LinkedIn", nextStep: "Design it and share the link", dueOn: day(0), ownerId: dev.id, notes: "Use the navy background." });
  await createWork(owner, { area: "CONTENT", title: "Send the January numbers", nextStep: "Put them in one page", dueOn: day(-3), ownerId: mira.id, notes: null });
  const lead = (name: string, to: string | null) => db.lead.create({ data: { full_name: name, email: `${name.toLowerCase().replace(" ", ".")}@example.test`, mobile: `98${Math.floor(1e7 + Math.random() * 8e7)}`, source: "ORGANIC", form_type: "test", assigned_to_id: to } });
  for (const [n, to] of [["Priya Test", ravi.id], ["Arjun Test", ravi.id], ["Sana Test", neha.id], ["Vikram Test", null], ["Isha Test", null]] as const) await lead(n, to);
  await openPaymentCase({ id: "pay_TESTseed1", order_id: "order_TESTseed1", amount: 9900, currency: "INR", method: "upi", email: "unknown.payer@example.test", contact: "+919800000001" });
  console.log("Seeded.");
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
