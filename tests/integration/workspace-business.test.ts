import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { db, staff } from "../helpers";
import { attentionSignals } from "@/src/modules/hub/signals";
import { createWork, exportWork, getWork, inboxFiltersSchema, listWork } from "@/src/modules/hub/work";
import { dashboardStats, getLead, leadMoney, listLeads } from "@/src/modules/leads/queries";
import { addLeadActivity, assignLeads, transitionLead } from "@/src/modules/leads/service";
import { saveProfile } from "@/src/modules/workspace/people";
import { listCases, openPaymentCase, runPayment } from "@/src/modules/workspace/payments";
import { myWork, teamWork } from "@/src/modules/workspace/tasks";
import { listNotices, syncNotices } from "@/src/modules/workspace/notices";
import { actOnWork, addComment } from "@/src/modules/workspace/work";
import type { StaffUser } from "@/src/generated/prisma/client";

/** Acceptance tests 6-8 of the business workspace brief, and shared tasks. */
const NOW = new Date("2027-01-10T06:00:00Z");
let admin: StaffUser, head: StaffUser, asha: StaffUser, ravi: StaffUser, accounts: StaffUser;
const profile = (staffId: string, over: object = {}) => saveProfile(admin, { staffId, department: "Sales", designation: "", managerId: null, workScope: "own", leadScope: "own", ...over });
beforeEach(async () => {
  await db.$executeRawUnsafe(`TRUNCATE content_posts, work_items, notifications, staff_profiles, leads, payment_cases, workshop_bookings, invoices CASCADE`);
  await db.staffUser.updateMany({ data: { is_active: false } });
  [admin, head, asha, ravi, accounts] = [await staff("ADMIN"), await staff("COUNSELOR"), await staff("COUNSELOR"), await staff("COUNSELOR"), await staff("ACCOUNTS")];
  await profile(head.id, { workScope: "team", leadScope: "team" });
  await profile(asha.id, { managerId: head.id });
  await profile(ravi.id, { managerId: head.id });
});
const lead = (owner: string | null, email = `${randomUUID()}@example.test`) => db.lead.create({ data: { full_name: `Lead ${email.slice(0, 4)}`, email, mobile: "+919876543210", assigned_to_id: owner } });
const ids = async (a: StaffUser) => (await listLeads(a, { page: 1 })).leads.map((l) => l.id);
const f = (o = {}) => inboxFiltersSchema.parse({ view: "all", ...o });

describe("6. sales assignment", () => {
  it("shows an executive only their own leads, by list, id, search, counts and signals", async () => {
    const [mine, theirs, none] = [await lead(asha.id), await lead(ravi.id), await lead(null)];
    expect(await ids(asha)).toEqual([mine.id]);
    expect(await getLead(asha, theirs.id)).toBeNull();
    expect((await listLeads(asha, { page: 1, q: theirs.email })).total).toBe(0);
    expect((await dashboardStats(asha)).total).toBe(1);
    expect((await attentionSignals(asha, NOW)).filter((s) => s.module === "Leads")).toEqual([]);
    expect((await ids(head)).length).toBe(3);
    expect((await ids(admin)).length).toBe(3);
    await expect(transitionLead(asha, theirs.id, "CONTACTED")).rejects.toThrow(/not found/i);
    await expect(addLeadActivity(asha, theirs.id, "NOTE", "x")).rejects.toThrow(/not found/i);
    await expect(assignLeads(asha, [none.id], asha.id)).rejects.toThrow(/assign/i);
  });
  it("moves access and open follow-ups with the lead, and only to someone who can work on it", async () => {
    const l = await lead(asha.id);
    const w = await createWork(asha, { area: "LEADS", title: "Call", nextStep: "Call back", dueOn: "2027-01-11", ownerId: asha.id, notes: null }, l.id);
    expect(await getWork(asha, w.id)).not.toBeNull();
    await assignLeads(head, [l.id], ravi.id);
    expect(await ids(asha)).toEqual([]);
    expect(await ids(ravi)).toEqual([l.id]);
    expect(await getWork(asha, w.id)).toBeNull();
    expect((await listWork(asha, f())).total).toBe(0);
    expect(await exportWork(asha, f())).toEqual([]);
    expect((await getWork(ravi, w.id))!.owner_id).toBe(ravi.id);
    expect((await syncNotices(ravi, NOW), await listNotices(ravi.id)).length).toBeGreaterThan(0);
    await db.staffUser.update({ where: { id: asha.id }, data: { is_active: false } });
    await expect(assignLeads(head, [l.id], asha.id)).rejects.toThrow(/active/i);
    expect(await db.auditLog.count({ where: { action: "lead.assign", entity_id: l.id.toString() } })).toBe(1);
  });
  it("never leaves an active lead without a next step", async () => {
    const l = await lead(asha.id);
    const next = async () => (await myWork(asha, NOW)).undated.map((t) => t.next);
    expect(await next()).toEqual(["Make the first call"]);
    await transitionLead(asha, l.id, "CONTACTED");
    expect(await next()).toEqual(["Set the next follow-up"]);
    await createWork(asha, { area: "LEADS", title: "Call", nextStep: "Call back", dueOn: "2027-01-10", ownerId: asha.id, notes: null }, l.id);
    expect(await next()).toEqual([]);
    expect((await myWork(asha, NOW)).today.map((t) => t.next)).toEqual(["Call back"]);
  });
});

const booking = (email: string, over = {}) => db.workshopBooking.create({ data: { event: "jan27", name: "Priya", email, phone: `+9198${Math.floor(Math.random() * 1e8)}`, stage: "x", attribution: {}, consentVersion: "1", amount: 99900, orderId: `order_${randomUUID()}`, ...over } });
const captured = (over = {}) => ({ id: `pay_${randomUUID().slice(0, 8)}`, order_id: "order_elsewhere", amount: 99900, currency: "INR", method: "upi", email: "p@example.test", contact: "+91987", ...over });

describe("7. accounting exception", () => {
  it("opens one case per payment, assigns it, and matches it once to a record of the same amount", async () => {
    const p = captured();
    await openPaymentCase(p); await openPaymentCase(p);
    const [c] = await listCases(accounts);
    expect(await db.paymentCase.count()).toBe(1);
    expect((await myWork(accounts, NOW)).undated.map((t) => t.kind)).toEqual(["payment"]);
    await expect(listCases(asha)).rejects.toThrow();
    await expect(runPayment(asha, { op: "case.take", id: c.id, version: 1 })).rejects.toThrow();
    const [wrong, right] = [await booking("a@example.test", { amount: 100 }), await booking("b@example.test")];
    await expect(runPayment(accounts, { op: "case.match", id: c.id, version: 1, type: "workshop", target: wrong.id })).rejects.toThrow(/amount/);
    await runPayment(accounts, { op: "case.match", id: c.id, version: 1, type: "workshop", target: right.id });
    expect((await db.workshopBooking.findUniqueOrThrow({ where: { id: right.id } })).paymentId).toBe(p.id);
    await expect(runPayment(accounts, { op: "case.match", id: c.id, version: 1, type: "workshop", target: right.id })).rejects.toThrow(/changed/);
    const again = captured(); await openPaymentCase(again);
    const [c2] = await listCases(accounts);
    await expect(runPayment(accounts, { op: "case.match", id: c2.id, version: 1, type: "workshop", target: right.id })).rejects.toThrow(/already/);
    expect((await myWork(accounts, NOW)).undated).toHaveLength(1);
    expect(await db.workshopMessage.count()).toBe(0);
  });
  it("needs an admin to close a refund that accounts asked for", async () => {
    await openPaymentCase(captured());
    const [c] = await listCases(accounts);
    await runPayment(accounts, { op: "case.refund", id: c.id, version: 1, note: "Paid twice" });
    expect((await myWork(admin, NOW)).approvals.map((t) => t.kind)).toEqual(["refund"]);
    await expect(runPayment(accounts, { op: "case.refunded", id: c.id, version: 2, reference: "rfnd_1" })).rejects.toThrow(/admin/i);
    await runPayment(admin, { op: "case.refunded", id: c.id, version: 2, reference: "rfnd_1" });
    expect((await db.paymentCase.findUniqueOrThrow({ where: { id: c.id } })).state).toBe("refunded");
  });
});

describe("8. cross-department handoff", () => {
  it("carries a lead from registration to verified payment without anyone copying a status", async () => {
    const l = await lead(asha.id, "priya@example.test");
    await db.activity.create({ data: { type: "SYSTEM", body: "x", lead_id: l.id } });
    expect(await leadMoney(l)).toEqual([]);
    const b = await booking("priya@example.test");
    expect((await leadMoney(l)).map((m) => m.paid)).toEqual([false]);
    // Marking the lead converted by hand is not a payment.
    await db.lead.update({ where: { id: l.id }, data: { status: "LINK_SENT" } });
    await transitionLead(asha, l.id, "CONVERTED");
    expect((await leadMoney(l)).map((m) => m.paid)).toEqual([false]);
    await db.lead.update({ where: { id: l.id }, data: { status: "LINK_SENT" } });
    await openPaymentCase(captured());
    const [c] = await listCases(accounts);
    await runPayment(accounts, { op: "case.match", id: c.id, version: 1, type: "workshop", target: b.id });
    expect((await leadMoney(l)).map((m) => m.paid)).toEqual([true]);
    expect((await myWork(asha, NOW)).undated.map((t) => t.next)).toEqual(["Payment verified. Finish the enrolment"]);
  });
});

describe("shared tasks", () => {
  const add = (owner: string, over = {}) => createWork(admin, { area: "CONTENT", title: "Banner", nextStep: "Design it", dueOn: "2027-01-10", ownerId: owner, notes: null, ...over });
  it("lets a viewer act on their own task, explains a block, and tells the person who asked", async () => {
    const viewer = await staff("VIEWER");
    const w = await add(viewer.id);
    await expect(actOnWork(viewer, { id: w.id, version: 1, to: "blocked", reason: "" })).rejects.toThrow(/stopping/);
    await actOnWork(viewer, { id: w.id, version: 1, to: "blocked", reason: "No logo file" });
    expect((await teamWork(admin, NOW)).people.find((p) => p.id === viewer.id)!.blocked).toBe(1);
    await addComment(viewer, { id: w.id, text: "Here it is", link: "https://example.com/logo" });
    await expect(addComment(asha, { id: w.id, text: "hello" })).resolves.toBeDefined();
    await expect(actOnWork(asha, { id: w.id, version: 1, to: "completed" })).rejects.toThrow(/changed/);
    await actOnWork(viewer, { id: w.id, version: 2, to: "completed" }, NOW);
    expect((await listNotices(admin.id)).map((n) => n.kind)).toEqual(["update"]);
    expect((await myWork(viewer, NOW)).done.map((d) => d.title)).toEqual(["Banner"]);
  });
  it("holds a task until the one it depends on is finished", async () => {
    const first = await add(asha.id), second = await add(ravi.id);
    await db.workItem.update({ where: { id: second.id }, data: { depends_on_id: first.id } });
    await expect(actOnWork(ravi, { id: second.id, version: 1, to: "completed" })).rejects.toThrow(/first/);
    expect((await myWork(ravi, NOW)).today[0].blocked).toMatch(/Banner/);
  });
  it("limits a manager to their own team, escalates what is late, and refuses a circle of managers", async () => {
    const outsider = await staff("COUNSELOR");
    await add(asha.id, { dueOn: "2027-01-05" }); await add(outsider.id, { dueOn: "2027-01-05" });
    const t = await teamWork(head, NOW);
    expect(t.people.map((p) => p.id).sort()).toEqual([head.id, asha.id, ravi.id].sort());
    expect(t.people.find((p) => p.id === asha.id)!.overdue).toBe(1);
    await syncNotices(head, NOW); await syncNotices(head, NOW);
    expect((await listNotices(head.id)).filter((n) => n.kind === "escalation")).toHaveLength(1);
    await expect(profile(head.id, { managerId: asha.id })).rejects.toThrow(/report/);
    await expect(saveProfile(head, { staffId: asha.id, department: "", designation: "", managerId: null, workScope: "org", leadScope: "all" })).rejects.toThrow(/admin/i);
  });
});
