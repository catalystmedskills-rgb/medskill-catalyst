import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { db, staff } from "../helpers";
import { areasFor, modulesFor } from "@/src/modules/hub/modules";
import { attentionSignals } from "@/src/modules/hub/signals";
import { createWork, exportWork, getWork, inboxFiltersSchema, istDay, listWork, setWorkDone, updateWork, workCounts, workInputSchema, type WorkInput } from "@/src/modules/hub/work";

const NOW = new Date("2027-01-10T06:00:00Z");
const input = (over: Partial<WorkInput> = {}): WorkInput => ({ area: "LEADS", title: "Asha", nextStep: "Call back", dueOn: "2027-01-10", ownerId: null, notes: null, ...over });
const f = (over: Record<string, unknown> = {}) => inboxFiltersSchema.parse(over);
const lead = () => db.lead.create({ data: { full_name: "Lead One", email: `${randomUUID()}@example.test` } });

beforeEach(async () => {
  await db.workItem.deleteMany();
});

describe("work inbox", () => {
  it("uses the calendar day in India", () => {
    expect(istDay(new Date("2027-01-09T18:29:00Z"))).toBe("2027-01-09");
    expect(istDay(new Date("2027-01-09T18:30:00Z"))).toBe("2027-01-10");
  });

  it("sorts items into overdue, today, upcoming, unassigned and completed", async () => {
    const a = await staff("ADMIN");
    await createWork(a, input({ title: "late", dueOn: "2027-01-09", ownerId: a.id }));
    await createWork(a, input({ title: "today" }));
    await createWork(a, input({ title: "soon", dueOn: "2027-01-11" }));
    const done = await createWork(a, input({ title: "finished", dueOn: "2027-01-01" }));
    await setWorkDone(a, done.id, true);
    expect(await workCounts(a, NOW)).toEqual({ overdue: 1, today: 1, upcoming: 1, unassigned: 2 });
    const titles = async (o: Record<string, unknown>) => (await listWork(a, f(o), NOW)).items.map((i) => i.title);
    expect(await titles({})).toEqual(["late", "today", "soon"]);
    expect(await titles({ view: "mine" })).toEqual(["late"]);
    expect(await titles({ view: "completed" })).toEqual(["finished"]);
    expect(await titles({ view: "all", q: "FINI" })).toEqual(["finished"]);
  });

  it("falls back safely on bad filters and pages past the end", async () => {
    const a = await staff("ADMIN");
    await createWork(a, input());
    const r = await listWork(a, f({ view: "nope", area: "X", page: "999" }), NOW);
    expect(r).toMatchObject({ total: 1, page: 1, pages: 1 });
    expect(r.items).toHaveLength(1);
  });

  it("hides areas a role cannot open, including by id", async () => {
    const a = await staff("ADMIN");
    const c = await staff("COUNSELOR");
    const w = await createWork(a, input({ area: "INVOICES" }));
    expect(await getWork(c, w.id)).toBeNull();
    expect((await listWork(c, f({ view: "all" }), NOW)).total).toBe(0);
    expect((await listWork(c, f({ view: "all", area: "INVOICES" }), NOW)).total).toBe(0);
    expect(await exportWork(c, f({ view: "all" }), NOW)).toEqual([]);
    await expect(setWorkDone(c, w.id, true)).rejects.toThrow("not found");
    await expect(updateWork(c, w.id, 1, input())).rejects.toThrow("not found");
    await expect(createWork(c, input({ area: "INVOICES" }))).rejects.toThrow("cannot use");
  });

  it("lets viewers and issuers read but not write or export", async () => {
    const a = await staff("ADMIN");
    const w = await createWork(a, input());
    for (const role of ["VIEWER", "ISSUER"] as const) {
      const s = await staff(role);
      expect(await getWork(s, w.id)).not.toBeNull();
      await expect(createWork(s, input())).rejects.toThrow("not change");
      await expect(setWorkDone(s, w.id, true)).rejects.toThrow("not change");
      await expect(exportWork(s, f(), NOW)).rejects.toThrow("cannot export");
    }
  });

  it("only accepts an active owner who can open the area", async () => {
    const a = await staff("ADMIN");
    const c = await staff("COUNSELOR");
    const gone = await staff("COUNSELOR", { is_active: false });
    await expect(createWork(a, input({ area: "INVOICES", ownerId: c.id }))).rejects.toThrow("cannot open Invoices");
    await expect(createWork(a, input({ ownerId: gone.id }))).rejects.toThrow("active staff");
    const w = await createWork(a, input({ ownerId: c.id }));
    await db.staffUser.update({ where: { id: c.id }, data: { is_active: false } });
    // Someone who has left stays on record while other fields change.
    await expect(updateWork(a, w.id, 1, input({ ownerId: c.id, nextStep: "Email" }))).resolves.toMatchObject({ version: 2 });
  });

  it("refuses a stale edit instead of overwriting", async () => {
    const a = await staff("ADMIN");
    const w = await createWork(a, input());
    await updateWork(a, w.id, 1, input({ nextStep: "First" }));
    await expect(updateWork(a, w.id, 1, input({ nextStep: "Second" }))).rejects.toThrow("Someone else changed");
    expect((await getWork(a, w.id))!.next_step).toBe("First");
    // Completing also counts as a change.
    await setWorkDone(a, w.id, true);
    await expect(updateWork(a, w.id, 2, input())).rejects.toThrow("Someone else changed");
  });

  it("audits every change once and completes idempotently", async () => {
    const a = await staff("ADMIN");
    const w = await createWork(a, input());
    await updateWork(a, w.id, 1, input({ nextStep: "Email" }));
    await setWorkDone(a, w.id, true);
    await setWorkDone(a, w.id, true);
    await setWorkDone(a, w.id, false);
    const log = await db.auditLog.findMany({ where: { entity_type: "work_item", entity_id: w.id } });
    // Sorted: rows written in the same millisecond have no reliable order.
    expect(log.map((l) => l.action).sort()).toEqual(["work.complete", "work.create", "work.reopen", "work.update"]);
    expect(log.every((l) => l.actor_id === a.id)).toBe(true);
  });

  it("records lead follow-ups on the lead timeline and keeps them in Leads", async () => {
    const a = await staff("ADMIN");
    const l = await lead();
    const w = await createWork(a, input(), l.id);
    await setWorkDone(a, w.id, true);
    const bodies = (await db.activity.findMany({ where: { lead_id: l.id } })).map((x) => x.body).sort();
    expect(bodies).toEqual(["Follow-up completed: Call back", "Follow-up set for 2027-01-10: Call back"]);
    await expect(updateWork(a, w.id, 2, input({ area: "HIRING" }))).rejects.toThrow("stay in Leads");
    await expect(createWork(a, input(), BigInt(999999999))).rejects.toThrow("Lead not found");
  });

  it("leaves private notes out of the export", async () => {
    const a = await staff("ADMIN");
    await createWork(a, input({ notes: "private" }));
    const rows = await exportWork(a, f(), NOW);
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain("private");
  });

  it("rejects impossible dates and blank next steps", () => {
    expect(workInputSchema.safeParse(input({ dueOn: "2027-02-30" })).success).toBe(false);
    expect(workInputSchema.safeParse(input({ dueOn: "2027-13-01" })).success).toBe(false);
    expect(workInputSchema.safeParse(input({ nextStep: "  " })).success).toBe(false);
  });
});

describe("hub navigation and signals", () => {
  it("matches the role matrix in the approved design", () => {
    const names = (r: Parameters<typeof modulesFor>[0]) => modulesFor(r).map((m) => m.name).sort();
    expect(names("ADMIN")).toHaveLength(8);
    expect(names("ACCOUNTS")).toEqual(["Content", "Credentials", "Hiring", "Invoices", "Leads", "Masterclass"]);
    expect(names("COUNSELOR")).toEqual(["Content", "Credentials", "Hiring", "Leads", "Masterclass"]);
    expect(names("ISSUER")).toEqual(["Content", "Credentials", "Leads", "Masterclass"]);
    expect(names("VIEWER")).toEqual(names("ISSUER"));
    expect(areasFor("VIEWER")).not.toContain("HIRING");
  });

  it("counts live work and hides invoice counts from other roles", async () => {
    await lead();
    await db.invoice.create({ data: { invoice_no: randomUUID(), bill_name: "X", due_date: new Date("2027-01-09") } });
    await db.invoice.create({ data: { invoice_no: randomUUID(), bill_name: "Y", due_date: new Date("2027-01-09"), status: "paid" } });
    const admin = await attentionSignals(await staff("ADMIN"), NOW);
    expect(admin.find((s) => s.module === "Invoices")?.count).toBe(1);
    expect(admin.find((s) => s.module === "Leads")!.count).toBeGreaterThan(0);
    expect((await attentionSignals(await staff("COUNSELOR"), NOW)).some((s) => s.module === "Invoices")).toBe(false);
  });
});
