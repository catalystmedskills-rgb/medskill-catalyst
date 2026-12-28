import "server-only";
import { Prisma, type ContentPost, type StaffUser } from "@/src/generated/prisma/client";
import { CredentialError } from "@/src/modules/credentials/errors";
import type { Access } from "./access";
import { contentKey, isApproved, type MediaRef } from "./rules";
import type { Caption, StepFacts } from "./plan-rules";

/** Reading and writing one content item. Shared by the calendar and the planning workspace, so both keep the same history. */
export type Actor = Pick<StaffUser, "id" | "role">;
export type Tx = Prisma.TransactionClient;

export const bad = (message: string) => new CredentialError(message, "VALIDATION");
export const conflict = (message: string) => new CredentialError(message, "CONFLICT");
export const missing = (what: string) => new CredentialError(`${what} not found.`, "NOT_FOUND");
export const STALE = "Someone else changed this post. Read it again first.";

export const asDate = (d: string) => new Date(`${d}T00:00:00Z`);
export const isoDay = (d: Date) => d.toISOString().slice(0, 10);

export const contentOf = (p: ContentPost) => ({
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
export async function lockPost(tx: Tx, postId: string, version?: number, access?: Access) {
  await tx.$queryRaw`SELECT 1 FROM content_posts WHERE id = ${postId} FOR UPDATE`;
  const post = await tx.contentPost.findUnique({ where: { id: postId } });
  if (!post || (access && access.speakerId !== null && post.speaker_id !== access.speakerId)) throw missing("Post");
  if (version !== undefined && post.version !== version) throw conflict(STALE);
  return post;
}

/** Files come from our own records, never from what the browser says about them. */
export async function resolveMedia(tx: Tx, wanted: { id: string }[]): Promise<MediaRef[]> {
  if (!wanted.length) return [];
  const rows = await tx.contentMedia.findMany({ where: { id: { in: wanted.map((m) => m.id) }, ready: true } });
  const byId = new Map(rows.map((m) => [m.id, m]));
  return wanted.map((w) => {
    const m = byId.get(w.id);
    if (!m) throw bad("A file on this post is missing. Remove it and add it again.");
    return { id: m.id, type: m.type, name: m.name };
  });
}

/** Active staff who may approve. Someone who has left no longer counts. */
export const approverIds = async (tx: Tx) =>
  (await tx.contentApprover.findMany({ where: { approved: true, staff: { is_active: true } }, select: { staff_id: true } })).map((a) => a.staff_id);

type Decided = { staff_id: string; decision: string; content: string };
export function finalVerdict(post: ContentPost, approvals: Decided[], approvers: string[]): StepFacts["final"] {
  const key = contentKey(contentOf(post));
  const now = approvals.filter((a) => approvers.includes(a.staff_id) && a.content === key);
  return isApproved(key, now) ? "approved" : now.length ? "changes" : "none";
}

export const factsOf = (p: ContentPost, final: StepFacts["final"] = "none"): StepFacts => ({
  ...contentOf(p),
  idea: p.idea,
  ideaAt: p.idea_at?.toISOString() ?? null,
  stage: p.stage,
  archived: p.archived,
  final,
  script: p.script,
  scriptState: p.script_state,
  speakerId: p.speaker_id,
  shootId: p.shoot_id,
  recordedAt: p.recorded_at?.toISOString() ?? null,
  captions: p.captions as Caption[],
  pick: p.caption_pick,
});

// ── Versions ───────────────────────────────────────────────────────
const snapshotOf = (p: ContentPost) => ({
  title: p.title,
  ...contentOf(p),
  hook: p.hook,
  cta: p.cta,
  script: p.script,
  direction: p.direction,
  captions: p.captions as Caption[],
  pick: p.caption_pick,
  rawMedia: p.raw_media as MediaRef[],
  rawLink: p.raw_link,
  recordedAt: p.recorded_at?.toISOString() ?? null,
});
export type Snapshot = ReturnType<typeof snapshotOf>;

/** jsonb does not keep key order, so compare with keys sorted. */
const canonical = (v: unknown): string =>
  Array.isArray(v) ? `[${v.map(canonical)}]` : v && typeof v === "object" ? `{${Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => `${k}:${canonical(x)}`)}}` : JSON.stringify(v ?? null);

/** Keeps a copy when something that matters changed. Returns the current version number. Call with the post's row locked. */
export async function saveVersion(tx: Tx, actorId: string | null, postId: string) {
  const [post, last] = await Promise.all([
    tx.contentPost.findUniqueOrThrow({ where: { id: postId } }),
    tx.contentVersion.findFirst({ where: { post_id: postId }, orderBy: { number: "desc" } }),
  ]);
  const snapshot = snapshotOf(post);
  if (last && canonical(last.snapshot) === canonical(snapshot)) return last.number;
  const number = (last?.number ?? 0) + 1;
  await tx.contentVersion.create({ data: { post_id: postId, number, snapshot, actor_id: actorId } });
  return number;
}

/** One change to a post: the row, its history line, and a version when the content changed. */
export async function write(tx: Tx, actor: Actor, post: ContentPost, data: Prisma.ContentPostUncheckedUpdateInput, text: string) {
  // The calendar edits the caption directly; keep the chosen option in step with it.
  if (typeof data.caption === "string" && data.captions === undefined && post.caption_pick) {
    data.captions = (post.captions as Caption[]).map((c) => (c.id === post.caption_pick ? { ...c, text: data.caption as string } : c));
  }
  await tx.contentPost.update({ where: { id: post.id }, data: { ...data, version: { increment: 1 } } });
  await tx.contentEvent.create({ data: { post_id: post.id, actor_id: actor.id, text } });
  return saveVersion(tx, actor.id, post.id);
}

export async function decide(tx: Tx, actor: Actor, postId: string, gate: "idea" | "script" | "final", decision: string, note: string, number: number) {
  await tx.contentDecision.create({ data: { post_id: postId, gate, decision, note, number, staff_id: actor.id } });
}
