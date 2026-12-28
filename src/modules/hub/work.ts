import { z } from "zod";
import { db } from "@/src/lib/db";
import type { Prisma, StaffUser } from "@/src/generated/prisma/client";
import { ActivityType, WorkArea } from "@/src/generated/prisma/enums";
import { can, Permission } from "@/src/lib/permissions";
import { accessOf } from "@/src/modules/content/access";
import { leadWhere } from "@/src/modules/leads/scope";
import { areasFor, moduleForArea } from "./modules";

/**
 * Follow-ups for the admin work inbox. Every function takes the acting staff
 * member and limits itself to the areas their role can open, so a caller
 * cannot read or change an item by guessing its id.
 */
export class WorkError extends Error {}

type Actor = Pick<StaffUser, "id" | "role">;

export const PAGE_SIZE = 50;

export const INBOX_VIEWS = ["open", "today", "overdue", "upcoming", "unassigned", "mine", "completed", "all"] as const;
export type InboxView = (typeof INBOX_VIEWS)[number];

export const inboxFiltersSchema = z.object({
  view: z.enum(INBOX_VIEWS).catch("open"),
  area: z.nativeEnum(WorkArea).optional().catch(undefined),
  owner: z.string().max(60).optional().catch(undefined),
  q: z.string().trim().max(200).optional().catch(undefined),
  page: z.coerce.number().int().min(1).catch(1),
});
export type InboxFilters = z.infer<typeof inboxFiltersSchema>;

const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a due date")
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, "Choose a valid due date");

export const workInputSchema = z.object({
  area: z.nativeEnum(WorkArea, { error: "Choose an area" }),
  title: z.string().trim().min(1, "Enter a name or reference").max(120),
  nextStep: z.string().trim().min(1, "Enter the next step").max(200),
  dueOn: day,
  ownerId: z.string().min(1).nullable(),
  notes: z.string().trim().max(4000).nullable(),
});
export type WorkInput = z.infer<typeof workInputSchema>;

/** Today's calendar day in India, whatever the server's time zone. */
export function istDay(now = new Date()): string {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}
const asDate = (d: string) => new Date(`${d}T00:00:00Z`);

function viewWhere(view: InboxView, actor: Actor, today: Date): Prisma.WorkItemWhereInput {
  const open = { completed_at: null };
  switch (view) {
    case "open": return open;
    case "today": return { ...open, due_on: today };
    case "overdue": return { ...open, due_on: { lt: today } };
    case "upcoming": return { ...open, due_on: { gt: today } };
    case "unassigned": return { ...open, owner_id: null };
    case "mine": return { ...open, owner_id: actor.id };
    case "completed": return { completed_at: { not: null } };
    case "all": return {};
  }
}

/** Follow-ups this person may see: areas their role opens, leads in their scope, and for speakers only content that is theirs. */
async function readable(actor: Actor): Promise<Prisma.WorkItemWhereInput> {
  const [leads, access] = await Promise.all([leadWhere(actor), accessOf(actor)]);
  return {
    AND: [
      { area: { in: areasFor(actor.role) } },
      ...(Object.keys(leads).length ? [{ OR: [{ lead_id: null }, { lead: leads }] }] : []),
      ...(access.speakerId === null ? [] : [{ OR: [{ area: { not: WorkArea.CONTENT } }, { owner_id: actor.id }, { created_by_id: actor.id }] }]),
    ],
  };
}

async function inboxWhere(actor: Actor, f: Omit<InboxFilters, "page">, now: Date): Promise<Prisma.WorkItemWhereInput> {
  const and: Prisma.WorkItemWhereInput[] = [
    await readable(actor),
    viewWhere(f.view, actor, asDate(istDay(now))),
  ];
  if (f.area) and.push({ area: f.area });
  if (f.owner) and.push({ owner_id: f.owner });
  if (f.q) {
    const has = { contains: f.q, mode: "insensitive" as const };
    and.push({ OR: [{ title: has }, { next_step: has }, { owner: { name: has } }] });
  }
  return { AND: and };
}

const include = {
  owner: { select: { id: true, name: true } },
  completed_by: { select: { name: true } },
  created_by: { select: { name: true } },
} satisfies Prisma.WorkItemInclude;

export type WorkRow = Prisma.WorkItemGetPayload<{ include: typeof include }>;

const orderFor = (view: InboxView): Prisma.WorkItemOrderByWithRelationInput[] =>
  view === "completed" ? [{ completed_at: "desc" }, { id: "asc" }] : [{ due_on: "asc" }, { created_at: "asc" }, { id: "asc" }];

export async function listWork(actor: Actor, f: InboxFilters, now = new Date()) {
  const where = await inboxWhere(actor, f, now);
  const total = await db.workItem.count({ where });
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(f.page, pages);
  const items = await db.workItem.findMany({ where, include, orderBy: orderFor(f.view), skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE });
  return { items, total, page, pages };
}

/** Rows for the CSV. Notes are private and deliberately not selected. */
export async function exportWork(actor: Actor, f: InboxFilters, now = new Date()) {
  if (!can(actor.role, Permission.WorkExport)) throw new WorkError("Your role cannot export follow-ups");
  return db.workItem.findMany({
    where: await inboxWhere(actor, f, now),
    orderBy: orderFor(f.view),
    select: { id: true, area: true, title: true, next_step: true, due_on: true, completed_at: true, owner: { select: { name: true } } },
  });
}

export async function workCounts(actor: Actor, now = new Date()) {
  const today = asDate(istDay(now));
  const allowed = await readable(actor);
  const n = (view: InboxView) =>
    db.workItem.count({ where: { AND: [allowed, viewWhere(view, actor, today)] } });
  const [overdue, dueToday, upcoming, unassigned] = await Promise.all([n("overdue"), n("today"), n("upcoming"), n("unassigned")]);
  return { overdue, today: dueToday, upcoming, unassigned };
}

export async function getWork(actor: Actor, id: string): Promise<WorkRow | null> {
  return db.workItem.findFirst({ where: { AND: [{ id }, await readable(actor)] }, include });
}

export async function leadWork(actor: Actor, leadId: bigint) {
  if (!areasFor(actor.role).includes(WorkArea.LEADS)) return [];
  return db.workItem.findMany({
    where: { AND: [{ lead_id: leadId, area: WorkArea.LEADS }, await readable(actor)] },
    include,
    orderBy: [{ completed_at: { sort: "desc", nulls: "first" } }, { due_on: "asc" }],
    take: 20,
  });
}

function assertCanEdit(actor: Actor, area: WorkArea) {
  if (!can(actor.role, Permission.WorkEdit)) throw new WorkError("Your role can view follow-ups but not change them");
  if (!areasFor(actor.role).includes(area)) throw new WorkError(`Your role cannot use the ${moduleForArea(area).name} area`);
}

/** An owner must be active and able to open the area, or the item would be invisible to them. */
async function assertOwner(tx: Prisma.TransactionClient, ownerId: string | null, area: WorkArea) {
  if (!ownerId) return;
  const owner = await tx.staffUser.findUnique({ where: { id: ownerId }, select: { is_active: true, role: true, name: true } });
  if (!owner?.is_active) throw new WorkError("Choose an active staff member as the owner");
  if (!areasFor(owner.role).includes(area)) {
    throw new WorkError(`${owner.name} cannot open ${moduleForArea(area).name}, so they cannot own this follow-up`);
  }
}

const snapshot = (w: { area: WorkArea; title: string; next_step: string; due_on: Date; owner_id: string | null; completed_at: Date | null }) => ({
  area: w.area,
  title: w.title,
  next_step: w.next_step,
  due_on: w.due_on.toISOString().slice(0, 10),
  owner_id: w.owner_id,
  completed_at: w.completed_at?.toISOString() ?? null,
});

const auditRow = (actor: Actor, action: string, id: string, before: object | undefined, after: object) => ({
  data: { actor_id: actor.id, action, entity_type: "work_item", entity_id: id, before, after },
});

export async function createWork(actor: Actor, input: WorkInput, leadId: bigint | null = null) {
  assertCanEdit(actor, input.area);
  if (leadId !== null && input.area !== WorkArea.LEADS) throw new WorkError("A lead follow-up must stay in Leads");
  const inScope = await leadWhere(actor);
  return db.$transaction(async (tx) => {
    await assertOwner(tx, input.ownerId, input.area);
    if (leadId !== null && !(await tx.lead.findFirst({ where: { AND: [{ id: leadId }, inScope] }, select: { id: true } }))) {
      throw new WorkError("Lead not found");
    }
    const item = await tx.workItem.create({
      data: {
        area: input.area,
        lead_id: leadId,
        title: input.title,
        next_step: input.nextStep,
        notes: input.notes || null,
        owner_id: input.ownerId,
        due_on: asDate(input.dueOn),
        created_by_id: actor.id,
      },
    });
    await tx.auditLog.create(auditRow(actor, "work.create", item.id, undefined, snapshot(item)));
    if (leadId !== null) {
      await tx.activity.create({
        data: { type: ActivityType.SYSTEM, lead_id: leadId, actor_id: actor.id, body: `Follow-up set for ${input.dueOn}: ${input.nextStep}` },
      });
    }
    return item;
  });
}

const STALE = "Someone else changed this follow-up. Reopen it to see the latest version, then try again.";

export async function updateWork(actor: Actor, id: string, version: number, input: WorkInput) {
  const allowed = await readable(actor);
  return db.$transaction(async (tx) => {
    const before = await tx.workItem.findFirst({ where: { AND: [{ id }, allowed] } });
    if (!before) throw new WorkError("Follow-up not found");
    assertCanEdit(actor, before.area);
    assertCanEdit(actor, input.area);
    if (before.lead_id !== null && input.area !== WorkArea.LEADS) throw new WorkError("A lead follow-up must stay in Leads");
    // An owner who has since been deactivated can stay on record; a new choice must be valid.
    if (input.ownerId !== before.owner_id || input.area !== before.area) await assertOwner(tx, input.ownerId, input.area);
    const { count } = await tx.workItem.updateMany({
      where: { id, version },
      data: {
        area: input.area,
        title: input.title,
        next_step: input.nextStep,
        notes: input.notes || null,
        owner_id: input.ownerId,
        due_on: asDate(input.dueOn),
        version: { increment: 1 },
        updated_at: new Date(),
      },
    });
    if (count !== 1) throw new WorkError(STALE);
    const after = await tx.workItem.findUniqueOrThrow({ where: { id } });
    await tx.auditLog.create(auditRow(actor, "work.update", id, snapshot(before), snapshot(after)));
    return after;
  });
}

/** Completing twice (or reopening an open item) changes nothing and logs nothing. */
export async function setWorkDone(actor: Actor, id: string, done: boolean) {
  const allowed = await readable(actor);
  return db.$transaction(async (tx) => {
    const before = await tx.workItem.findFirst({ where: { AND: [{ id }, allowed] } });
    if (!before) throw new WorkError("Follow-up not found");
    assertCanEdit(actor, before.area);
    const { count } = await tx.workItem.updateMany({
      where: { id, completed_at: done ? null : { not: null } },
      data: {
        completed_at: done ? new Date() : null,
        completed_by_id: done ? actor.id : null,
        version: { increment: 1 },
        updated_at: new Date(),
      },
    });
    const after = await tx.workItem.findUniqueOrThrow({ where: { id } });
    if (count === 1) {
      await tx.auditLog.create(auditRow(actor, done ? "work.complete" : "work.reopen", id, snapshot(before), snapshot(after)));
      if (before.lead_id !== null) {
        await tx.activity.create({
          data: { type: ActivityType.SYSTEM, lead_id: before.lead_id, actor_id: actor.id, body: `Follow-up ${done ? "completed" : "reopened"}: ${before.next_step}` },
        });
      }
    }
    return after;
  });
}

/** Active staff, with the areas each can own. */
export async function assignableStaff() {
  const staff = await db.staffUser.findMany({ where: { is_active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, role: true } });
  return staff.map((s) => ({ id: s.id, name: s.name, areas: areasFor(s.role) }));
}
