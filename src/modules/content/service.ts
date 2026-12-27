import "server-only";
import { z } from "zod";
import { db } from "@/src/lib/db";
import { Prisma, type ContentPost, type StaffUser } from "@/src/generated/prisma/client";
import { can, Permission } from "@/src/lib/permissions";
import { CredentialError } from "@/src/modules/credentials/errors";
import { istDay } from "@/src/modules/hub/work";
import { contentKey, FORMATS, isApproved, LOCK, reviewBlocker, tooLong, type MediaRef } from "./rules";

/**
 * The social calendar. The browser sends one named operation at a time; every
 * rule that matters (who may do it, what is locked, what counts as approved)
 * is checked here, inside a transaction that holds the post's row.
 *
 * Nothing here talks to Buffer. A post with a scheduled_id is held by Buffer
 * and stays locked: only Buffer can release it.
 */
type Actor = Pick<StaffUser, "id" | "role">;
type Tx = Prisma.TransactionClient;

const bad = (message: string) => new CredentialError(message, "VALIDATION");
const conflict = (message: string) => new CredentialError(message, "CONFLICT");
const missing = (what: string) => new CredentialError(`${what} not found.`, "NOT_FOUND");
const STALE = "Someone else changed this post. Read it again first.";

const day = z.string().refine((v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v, "Choose a valid date");
const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const line = (max: number) => z.string().trim().max(max);
const httpsUrl = z.string().trim().max(2000).refine((v) => v.startsWith("https://") && URL.canParse(v), "Use a valid HTTPS link.");

const fields = z
  .object({
    code: line(40).default(""),
    title: line(300).min(1, "Add a title first."),
    platform: z.string(),
    format: z.string(),
    date: day,
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a time"),
    caption: z.string().max(10_000).default(""),
    brief: z.string().max(20_000).default(""),
    link: z.union([z.literal(""), httpsUrl]).default(""),
    audience: line(200).default(""),
    owner: line(120).default(""),
    due: z.union([z.literal(""), day]).default(""),
    measure: line(200).default(""),
    media: z.array(z.object({ id })).max(20).default([]),
  })
  .refine((p) => FORMATS[p.platform]?.includes(p.format), "That format doesn’t exist on this platform.");
type Fields = z.output<typeof fields>;

const onPost = { id, version: z.number().int() };
const operation = z.discriminatedUnion("op", [
  z.object({ op: z.literal("post.create"), id, idea: id.optional(), post: fields }),
  z.object({ op: z.literal("post.edit"), ...onPost, post: fields }),
  z.object({ op: z.literal("post.move"), ...onPost, date: day }),
  z.object({ op: z.literal("post.maker"), ...onPost, owner: line(120).min(1) }),
  z.object({ op: z.literal("post.stage"), ...onPost, stage: z.enum(["make", "draft", "review"]) }),
  z.object({ op: z.literal("post.decide"), ...onPost, decision: z.enum(["approved", "changes"]), note: line(4000).default(""), content: z.string().max(60_000) }),
  z.object({ op: z.literal("post.scheduled"), ...onPost }),
  z.object({ op: z.literal("post.unlock"), ...onPost }),
  z.object({ op: z.literal("post.live"), ...onPost, url: httpsUrl }),
  z.object({ op: z.literal("post.outcome"), ...onPost, outcome: line(500).min(1) }),
  z.object({ op: z.literal("post.archive"), ...onPost, archived: z.boolean() }),
  z.object({ op: z.literal("comment.add"), post: id, text: line(4000).min(1) }),
  z.object({ op: z.literal("comment.done"), id, done: z.boolean() }),
  z.object({ op: z.literal("idea.add"), title: line(300).min(1), note: line(4000).default(""), platform: z.string().refine((p) => p in FORMATS) }),
  z.object({ op: z.literal("idea.removed"), id, removed: z.boolean() }),
  z.object({ op: z.literal("task.add"), title: line(300).min(1) }),
  z.object({ op: z.literal("task.done"), id, done: z.boolean() }),
  z.object({ op: z.literal("approver.ask") }),
  z.object({ op: z.literal("approver.set"), staff: id, approved: z.boolean() }),
]);
export type Operation = z.input<typeof operation>;

/** Reading staff can still comment and ask to be an approver. */
const OPEN_TO_READERS = new Set(["comment.add", "comment.done", "approver.ask", "post.decide"]);

const asDate = (d: string) => new Date(`${d}T00:00:00Z`);
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const nice = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

const contentOf = (p: ContentPost) => ({
  platform: p.platform,
  format: p.format,
  date: isoDay(p.date),
  time: p.time,
  caption: p.caption,
  link: p.link,
  brief: p.brief,
  media: p.media as MediaRef[],
  mediaUrls: p.media_urls as string[],
});

/** The post, locked until the transaction ends, so two people can't act on it at once. */
async function lockPost(tx: Tx, postId: string, version?: number) {
  await tx.$queryRaw`SELECT 1 FROM content_posts WHERE id = ${postId} FOR UPDATE`;
  const post = await tx.contentPost.findUnique({ where: { id: postId } });
  if (!post) throw missing("Post");
  if (version !== undefined && post.version !== version) throw conflict(STALE);
  return post;
}

async function write(tx: Tx, actor: Actor, post: ContentPost, data: Prisma.ContentPostUpdateInput, text: string) {
  await tx.contentPost.update({ where: { id: post.id }, data: { ...data, version: { increment: 1 } } });
  await tx.contentEvent.create({ data: { post_id: post.id, actor_id: actor.id, text } });
}

/** Files come from our own records, never from what the browser says about them. */
async function resolveMedia(tx: Tx, wanted: { id: string }[]): Promise<MediaRef[]> {
  if (!wanted.length) return [];
  const rows = await tx.contentMedia.findMany({ where: { id: { in: wanted.map((m) => m.id) }, ready: true } });
  const byId = new Map(rows.map((m) => [m.id, m]));
  return wanted.map((w) => {
    const m = byId.get(w.id);
    if (!m) throw bad("A file on this post is missing. Remove it and add it again.");
    return { id: m.id, type: m.type, name: m.name };
  });
}

const columns = (p: Fields, media: MediaRef[]) => ({
  code: p.code,
  title: p.title,
  platform: p.platform,
  format: p.format,
  date: asDate(p.date),
  time: p.time,
  caption: p.caption,
  brief: p.brief,
  link: p.link,
  audience: p.audience,
  maker: p.owner,
  due: p.due ? asDate(p.due) : null,
  measure: p.measure,
  media,
});

/** Active staff who may approve. Someone who has left no longer counts. */
const approverIds = async (tx: Tx) =>
  (await tx.contentApprover.findMany({ where: { approved: true, staff: { is_active: true } }, select: { staff_id: true } })).map((a) => a.staff_id);

async function approvedNow(tx: Tx, post: ContentPost) {
  const decisions = await tx.contentApproval.findMany({ where: { post_id: post.id, staff_id: { in: await approverIds(tx) } } });
  return isApproved(contentKey(contentOf(post)), decisions);
}

export async function runContentOperation(actor: Actor, raw: unknown, now = new Date()) {
  const o = operation.parse(raw);
  if (!can(actor.role, OPEN_TO_READERS.has(o.op) ? Permission.ContentView : Permission.ContentEdit)) {
    throw new CredentialError("Your role can read the calendar but not change it.", "NOT_ALLOWED");
  }
  await db.$transaction(async (tx) => {
    const unlocked = async (postId: string, version: number) => {
      const p = await lockPost(tx, postId, version);
      if (LOCK.includes(p.stage)) throw conflict("This post is locked. Cancel its schedule first.");
      return p;
    };
    switch (o.op) {
      case "post.create": {
        if (await tx.contentPost.findUnique({ where: { id: o.id }, select: { id: true } })) throw conflict("This post was already saved.");
        await tx.contentPost.create({ data: { id: o.id, ...columns(o.post, await resolveMedia(tx, o.post.media)) } });
        await tx.contentEvent.create({ data: { post_id: o.id, actor_id: actor.id, text: "Created" } });
        if (o.idea) {
          const { count } = await tx.contentIdea.updateMany({ where: { id: o.idea, post_id: null }, data: { post_id: o.id } });
          if (!count) throw conflict("Someone has already planned this idea.");
        }
        return;
      }
      case "post.edit": {
        const p = await unlocked(o.id, o.version);
        const data = columns(o.post, await resolveMedia(tx, o.post.media));
        const changed = contentKey({ ...o.post, mediaUrls: p.media_urls as string[] }) !== contentKey(contentOf(p));
        return write(tx, actor, p, data, changed ? "Edited the content" : "Edited the details");
      }
      case "post.move": {
        const p = await unlocked(o.id, o.version);
        if (o.date < istDay(now)) throw bad("That day has passed.");
        return write(tx, actor, p, { date: asDate(o.date) }, `Moved from ${nice(isoDay(p.date))} to ${nice(o.date)}`);
      }
      case "post.maker":
        return write(tx, actor, await lockPost(tx, o.id, o.version), { maker: o.owner }, `Maker set to ${o.owner}`);
      case "post.stage": {
        const p = await unlocked(o.id, o.version);
        const stop = o.stage === "review" ? reviewBlocker(contentOf(p)) : "";
        if (stop) throw bad(stop);
        return write(tx, actor, p, { stage: o.stage }, o.stage === "review" ? "Sent for approval" : `Moved to ${o.stage === "make" ? "to make" : "draft"}`);
      }
      case "post.decide": {
        const p = await lockPost(tx, o.id, o.version);
        if (!(await approverIds(tx)).includes(actor.id)) throw new CredentialError("Only an approver can decide this.", "NOT_ALLOWED");
        const content = contentKey(contentOf(p));
        // The approver signs what was on their screen, not whatever is stored now.
        if (content !== o.content) throw conflict(STALE);
        if (p.archived || p.stage === "published") throw conflict("This post can’t be decided on any more.");
        if (o.decision === "changes" && !o.note) throw bad("Say what should change.");
        if (o.decision === "approved" && p.stage !== "review") throw conflict("This post hasn’t been sent for approval.");
        if (o.decision === "approved" && tooLong(p)) throw bad(`The caption is too long for ${p.platform}. Ask for changes instead.`);
        const decision = { decision: o.decision, note: o.note, content, at: now };
        await tx.contentApproval.upsert({
          where: { post_id_staff_id: { post_id: p.id, staff_id: actor.id } },
          create: { post_id: p.id, staff_id: actor.id, ...decision },
          update: decision,
        });
        return write(tx, actor, p, {}, o.decision === "approved" ? "Approved" : `Requested changes: ${o.note}`);
      }
      case "post.scheduled": {
        const p = await unlocked(o.id, o.version);
        if (p.archived || p.stage !== "review" || !(await approvedNow(tx, p))) throw conflict("This version is no longer approved.");
        return write(tx, actor, p, { stage: "scheduled" }, `Marked as scheduled in ${p.platform}`);
      }
      case "post.unlock": {
        const p = await lockPost(tx, o.id, o.version);
        if (p.stage !== "scheduled") throw conflict("This post isn’t scheduled.");
        if (p.scheduled_id) throw conflict("Buffer holds this post. Cancel it in Buffer first.");
        return write(tx, actor, p, { stage: "review" }, "Schedule cancelled, unlocked");
      }
      case "post.live": {
        const p = await lockPost(tx, o.id, o.version);
        const ok = await approvedNow(tx, p);
        if (p.archived || !(p.stage === "scheduled" || (p.stage === "review" && ok))) throw conflict("Check approval first.");
        return write(tx, actor, p, { stage: "published", publish_url: o.url }, ok ? "Published" : "Published WITHOUT an approval on record");
      }
      case "post.outcome": {
        const p = await lockPost(tx, o.id, o.version);
        if (p.stage !== "published") throw conflict("This post isn’t live yet.");
        return write(tx, actor, p, { outcome: o.outcome }, `Result recorded: ${o.outcome}`);
      }
      case "post.archive": {
        const p = o.archived ? await unlocked(o.id, o.version) : await lockPost(tx, o.id, o.version);
        return write(tx, actor, p, { archived: o.archived }, o.archived ? "Archived" : "Restored from the archive");
      }
      case "comment.add":
        await lockPost(tx, o.post);
        await tx.contentComment.create({ data: { post_id: o.post, actor_id: actor.id, text: o.text } });
        return;
      case "comment.done":
        if (!(await tx.contentComment.updateMany({ where: { id: o.id }, data: { done: o.done } })).count) throw missing("Comment");
        return;
      case "idea.add":
        await tx.contentIdea.create({ data: { title: o.title, note: o.note, platform: o.platform, actor_id: actor.id } });
        return;
      case "idea.removed":
        if (!(await tx.contentIdea.updateMany({ where: { id: o.id }, data: { removed: o.removed } })).count) throw missing("Idea");
        return;
      case "task.add":
        await tx.contentTask.create({ data: { title: o.title, actor_id: actor.id } });
        return;
      case "task.done": {
        const data = { done: o.done, done_at: o.done ? now : null, done_by_id: o.done ? actor.id : null };
        if (!(await tx.contentTask.updateMany({ where: { id: o.id }, data })).count) throw missing("Task");
        return;
      }
      case "approver.ask":
        await tx.contentApprover.upsert({ where: { staff_id: actor.id }, create: { staff_id: actor.id }, update: {} });
        return;
      case "approver.set": {
        if (!can(actor.role, Permission.StaffManage)) throw new CredentialError("Only an admin can choose approvers.", "NOT_ALLOWED");
        const staff = await tx.staffUser.findUnique({ where: { id: o.staff }, select: { is_active: true, role: true } });
        if (!staff) throw missing("Staff member");
        if (o.approved && (!staff.is_active || !can(staff.role, Permission.ContentView))) throw bad("Choose an active staff member who can open the calendar.");
        await tx.contentApprover.upsert({ where: { staff_id: o.staff }, create: { staff_id: o.staff, approved: o.approved }, update: { approved: o.approved } });
        await tx.auditLog.create({
          data: { actor_id: actor.id, action: o.approved ? "content.approver_added" : "content.approver_removed", entity_type: "content_approver", entity_id: o.staff },
        });
        return;
      }
    }
  });
}

const HISTORY = 40;

/** Everything the calendar draws, in the shape its screens expect. */
export async function contentState(actor: Actor & Pick<StaffUser, "name">) {
  const [posts, events, approvals, approvers, comments, ideas, tasks] = await Promise.all([
    db.contentPost.findMany({ orderBy: [{ date: "asc" }, { time: "asc" }] }),
    db.contentEvent.findMany({ orderBy: [{ at: "asc" }, { id: "asc" }] }),
    db.contentApproval.findMany(),
    db.contentApprover.findMany({ include: { staff: { select: { is_active: true } } } }),
    db.contentComment.findMany({ orderBy: { at: "asc" } }),
    db.contentIdea.findMany({ where: { removed: false } }),
    db.contentTask.findMany(),
  ]);
  const history = new Map<string, { by: string; at: number; text: string }[]>();
  for (const e of events) {
    const list = history.get(e.post_id) ?? [];
    list.push({ by: e.actor_id ?? "", at: e.at.getTime(), text: e.text });
    history.set(e.post_id, list);
  }
  const active = approvers.filter((a) => a.staff.is_active);
  const ids = new Set(
    [...events.map((e) => e.actor_id), ...approvals.map((a) => a.staff_id), ...active.map((a) => a.staff_id), ...comments.map((c) => c.actor_id), ...ideas.map((i) => i.actor_id)].filter(
      (x): x is string => !!x,
    ),
  );
  const names = await db.staffUser.findMany({ where: { id: { in: [...ids] } }, select: { id: true, name: true } });
  return {
    me: { id: actor.id, isOwner: can(actor.role, Permission.StaffManage), canEdit: can(actor.role, Permission.ContentEdit) },
    names: Object.fromEntries(names.map((n) => [n.id, n.name])),
    team: { approvers: active.filter((a) => a.approved).map((a) => a.staff_id) },
    people: active.filter((a) => !a.approved).map((a) => ({ id: a.staff_id })),
    posts: posts.map((p) => ({
      id: p.id,
      code: p.code,
      title: p.title,
      ...contentOf(p),
      audience: p.audience,
      owner: p.maker,
      due: p.due ? isoDay(p.due) : "",
      measure: p.measure,
      stage: p.stage,
      archived: p.archived,
      publishUrl: p.publish_url ?? "",
      outcome: p.outcome,
      scheduledId: p.scheduled_id ?? "",
      queueProblem: p.queue_problem,
      bufferFiles: p.buffer_files,
      version: p.version,
      log: (history.get(p.id) ?? []).slice(-HISTORY),
    })),
    approvals: approvals.map((a) => ({ post: a.post_id, by: a.staff_id, decision: a.decision, note: a.note, content: a.content, at: a.at.getTime() })),
    comments: comments.map((c) => ({ id: c.id, post: c.post_id, by: c.actor_id, text: c.text, done: c.done, at: c.at.getTime() })),
    ideas: ideas.map((i) => ({ id: i.id, title: i.title, note: i.note, platform: i.platform, by: i.actor_id ?? "", post: i.post_id, at: i.at.getTime() })),
    tasks: tasks.map((t) => ({ id: t.id, title: t.title, detail: t.detail, order: t.sort_order, done: t.done, at: t.at.getTime() })),
  };
}
export type ContentState = Awaited<ReturnType<typeof contentState>>;

/** Posts sent for approval that no approver has decided on in their current version. */
/** False until the calendar migration has been applied, so the rest of the admin works without it. */
export async function calendarReady() {
  const [row] = await db.$queryRaw<{ ready: boolean }[]>`SELECT to_regclass('content_posts') IS NOT NULL AS ready`;
  return row.ready;
}

export async function awaitingApproval() {
  if (!(await calendarReady())) return 0;
  const [posts, approvers] = await Promise.all([
    db.contentPost.findMany({ where: { stage: "review", archived: false }, include: { approvals: true } }),
    approverIds(db),
  ]);
  return posts.filter((p) => {
    const key = contentKey(contentOf(p));
    return !p.approvals.some((a) => a.content === key && approvers.includes(a.staff_id));
  }).length;
}
