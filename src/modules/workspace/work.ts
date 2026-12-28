import "server-only";
import { z } from "zod";
import { db } from "@/src/lib/db";
import { can, Permission } from "@/src/lib/permissions";
import { CredentialError } from "@/src/modules/credentials/errors";
import { getWork } from "@/src/modules/hub/work";
import { tell } from "./notices";
import { workScope, type Actor } from "./people";

/** Moving a shared task along. Creating and editing its details stays in the work inbox (src/modules/hub/work.ts). */
export const STATES = { assigned: "Not started", in_progress: "In progress", waiting: "Waiting", blocked: "Blocked", in_review: "In review", completed: "Finished", cancelled: "Cancelled" } as const;
export type WorkState = keyof typeof STATES;
const move = z.object({ id: z.string().min(1), version: z.number().int(), to: z.enum(["assigned", "in_progress", "waiting", "blocked", "in_review", "completed", "cancelled"]), reason: z.string().trim().max(1000).default("") });

/** The task, if this person may see it: it is theirs, they asked for it, they help with it, or the inbox shows it to them. */
export async function findWork(actor: Actor, id: string) {
  const w = await db.workItem.findUnique({
    where: { id },
    include: { owner: { select: { id: true, name: true } }, created_by: { select: { id: true, name: true } }, completed_by: { select: { name: true } }, depends_on: { select: { id: true, title: true, completed_at: true } }, comments: { orderBy: { at: "asc" }, include: { staff: { select: { name: true } } } } },
  });
  if (!w) return null;
  const involved = [w.owner_id, w.created_by_id, ...w.collaborator_ids].includes(actor.id) || (!!w.owner_id && (await workScope(actor)).ids?.includes(w.owner_id));
  // A lead that moved to someone else takes its follow-ups along, whoever wrote them.
  if (w.lead_id !== null || !involved) return (await getWork(actor, id)) ? w : null;
  return w;
}
export type WorkDetail = NonNullable<Awaited<ReturnType<typeof findWork>>>;

export async function actOnWork(actor: Actor, raw: z.input<typeof move>, now = new Date()) {
  const o = move.parse(raw);
  const w = await findWork(actor, o.id);
  if (!w) throw new CredentialError("Task not found.", "NOT_FOUND");
  if (![w.owner_id, w.created_by_id, ...w.collaborator_ids].includes(actor.id) && !can(actor.role, Permission.WorkEdit)) throw new CredentialError("You can read this task but not change it.", "NOT_ALLOWED");
  if ((o.to === "blocked" || o.to === "waiting") && !o.reason) throw new CredentialError(o.to === "blocked" ? "Say what is stopping you." : "Say what you are waiting for.");
  if (o.to === "completed" && w.depends_on && !w.depends_on.completed_at) throw new CredentialError(`“${w.depends_on.title}” has to be finished first.`, "CONFLICT");
  const ends = o.to === "completed" || o.to === "cancelled";
  await db.$transaction(async (tx) => {
    const { count } = await tx.workItem.updateMany({
      where: { id: w.id, version: o.version },
      data: { state: o.to === "completed" ? "assigned" : o.to, blocked_reason: o.to === "blocked" || o.to === "waiting" ? o.reason : "", completed_at: ends ? now : null, completed_by_id: ends ? actor.id : null, version: { increment: 1 }, updated_at: now },
    });
    if (!count) throw new CredentialError("Someone else changed this task. Refresh and try again.", "CONFLICT");
    await tx.auditLog.create({ data: { actor_id: actor.id, action: `work.${o.to}`, entity_type: "work_item", entity_id: w.id, before: { state: w.state, completed_at: w.completed_at }, after: { state: o.to, reason: o.reason } } });
    if (o.reason) await tx.workComment.create({ data: { work_item_id: w.id, staff_id: actor.id, text: o.reason } });
    // Once it is over, earlier unread notices about it only distract.
    if (ends) await tx.notification.updateMany({ where: { href: `/admin/tasks/${w.id}`, kind: "update", read_at: null, cancelled_at: null }, data: { cancelled_at: now } });
    const others = [w.created_by_id, ...(w.owner_id ? [w.owner_id] : [])].filter((x) => x !== actor.id);
    if (["completed", "cancelled", "blocked"].includes(o.to)) await tell(tx, others, { dedupe: `work:${w.id}:${o.to}:${o.version}`, title: `${STATES[o.to]}: ${w.title}`, body: o.reason || w.next_step, href: `/admin/tasks/${w.id}` });
  });
}

const comment = z.object({ id: z.string().min(1), text: z.string().trim().min(1, "Write something first.").max(4000), link: z.union([z.literal(""), z.string().trim().max(2000).refine((v) => v.startsWith("https://") && URL.canParse(v), "Use a full https link.")]).default("") });
export async function addComment(actor: Actor, raw: z.input<typeof comment>) {
  const o = comment.parse(raw);
  const w = await findWork(actor, o.id);
  if (!w) throw new CredentialError("Task not found.", "NOT_FOUND");
  return db.$transaction(async (tx) => {
    const c = await tx.workComment.create({ data: { work_item_id: w.id, staff_id: actor.id, text: o.text, link: o.link } });
    await tell(tx, [w.created_by_id, w.owner_id, ...w.collaborator_ids].filter((x): x is string => !!x && x !== actor.id), { dedupe: `comment:${c.id}`, title: `Comment on ${w.title}`, body: o.text.slice(0, 200), href: `/admin/tasks/${w.id}` });
    return c;
  });
}

const details = z.object({ id: z.string().min(1), version: z.number().int(), priority: z.enum(["low", "normal", "high", "urgent"]), helpers: z.array(z.string().min(1)).max(10), dependsOn: z.string().min(1).nullable() });
/** Priority, helpers and what has to be finished first. Only the person who asked for the task or its owner sets these. */
export async function setDetails(actor: Actor, raw: z.input<typeof details>) {
  const o = details.parse(raw);
  const w = await findWork(actor, o.id);
  if (!w) throw new CredentialError("Task not found.", "NOT_FOUND");
  if (![w.owner_id, w.created_by_id].includes(actor.id) && !can(actor.role, Permission.WorkEdit)) throw new CredentialError("You can read this task but not change it.", "NOT_ALLOWED");
  const helpers = [...new Set(o.helpers)].filter((x) => x !== w.owner_id);
  if ((await db.staffUser.count({ where: { id: { in: helpers }, is_active: true } })) !== helpers.length) throw new CredentialError("Choose active staff as helpers.");
  // A circle of tasks waiting for each other could never be finished.
  for (let next = o.dependsOn; next; ) {
    if (next === w.id) throw new CredentialError("That task is already waiting for this one.", "CONFLICT");
    const step: { depends_on_id: string | null } | null = await db.workItem.findUnique({ where: { id: next }, select: { depends_on_id: true } });
    if (!step) throw new CredentialError("Task not found.", "NOT_FOUND");
    next = step.depends_on_id;
  }
  if (o.dependsOn && !(await findWork(actor, o.dependsOn))) throw new CredentialError("Task not found.", "NOT_FOUND");
  await db.$transaction(async (tx) => {
    const { count } = await tx.workItem.updateMany({ where: { id: w.id, version: o.version }, data: { priority: o.priority, collaborator_ids: helpers, depends_on_id: o.dependsOn, version: { increment: 1 } } });
    if (!count) throw new CredentialError("Someone else changed this task. Refresh and try again.", "CONFLICT");
    await tx.auditLog.create({ data: { actor_id: actor.id, action: "work.details", entity_type: "work_item", entity_id: w.id, before: { priority: w.priority, helpers: w.collaborator_ids, depends_on: w.depends_on_id }, after: { priority: o.priority, helpers, depends_on: o.dependsOn } } });
  });
}
