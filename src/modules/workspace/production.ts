import "server-only";
import { z } from "zod";
import { db } from "@/src/lib/db";
import type { ContentPost } from "@/src/generated/prisma/client";
import { can, Permission } from "@/src/lib/permissions";
import { CredentialError } from "@/src/modules/credentials/errors";
import { accessOf, type Access } from "@/src/modules/content/access";
import { sweep } from "@/src/modules/content/automations";
import { finalBlocker, isVideo, slotMs, stepOf } from "@/src/modules/content/plan-rules";
import { startResumable } from "@/src/modules/content/media";
import { contentKey, LOCK, type MediaRef } from "@/src/modules/content/rules";
import { approverIds, asDate, bad, conflict, contentOf, factsOf, finalVerdict, isoDay, lockPost, missing, resolveMedia, write, type Tx } from "@/src/modules/content/store";
import { istDay } from "@/src/modules/hub/work";
import { tell } from "./notices";
import type { Actor } from "./people";

/**
 * What speakers and editors do to a video. Who may act comes from the video
 * itself (its speaker, its editor), so a founder can speak and approve without
 * holding two roles. Writing goes through the content store, which keeps one
 * history and one version count for calendar, planning and this.
 *
 * A file someone managed to upload is never dropped: when it can no longer
 * count, it is held for the owner to decide on.
 */
const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const note = z.string().trim().max(2000);
const files = z.array(z.object({ id })).max(20);
const operation = z.discriminatedUnion("op", [
  z.object({ op: z.literal("footage.submit"), id, media: files, link: z.union([z.literal(""), z.string().trim().max(2000).refine((v) => v.startsWith("https://") && URL.canParse(v), "Use a full https link.")]).default(""), scriptAt: z.string().max(40), note: note.default("") }),
  z.object({ op: z.literal("final.submit"), id, media: files.min(1, "Add the file first."), note: note.default("") }),
  z.object({ op: z.literal("retake"), id, note: note.min(1, "Say what to record again.") }),
  z.object({ op: z.literal("take.decide"), id, use: z.boolean() }),
  z.object({ op: z.literal("shoot.confirm"), id }),
  z.object({ op: z.literal("shoot.book"), items: z.array(id).min(1, "Choose at least one video.").max(30), starts_at: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Choose a date and time"), minutes: z.number().int().min(10).max(720), location: z.string().trim().max(300).default("") }),
  z.object({ op: z.literal("request"), id, kind: z.enum(["script_change", "reschedule"]), note: note.min(1, "Say what you need.") }),
  z.object({ op: z.literal("speaker.reassign"), items: z.array(z.object({ id, version: z.number().int() })).min(1).max(50), speaker_id: id, keepTime: z.boolean() }),
]);
export type ProductionOperation = z.input<typeof operation>;
type Result = { held?: boolean; sent?: boolean; message: string };

const at = (d: Date) => d.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
const page = (postId: string) => `/admin/production/${postId}`;
const manages = (a: Access) => a.rights.has("plan");
const speakerOf = async (tx: Tx, staffId: string) => tx.contentSpeaker.findUnique({ where: { staff_id: staffId } });

function open(p: ContentPost) {
  if (p.archived) throw conflict("This post is archived.");
  if (LOCK.includes(p.stage)) throw conflict("This post is already scheduled or published.");
}

/** They were allowed to record this earlier: they were told it moved, or they had started an upload for it. */
async function wasTheirs(tx: Tx, actor: Actor, postId: string) {
  const [told, started] = await Promise.all([
    tx.notification.count({ where: { staff_id: actor.id, dedupe: { startsWith: `moved:${postId}:` } } }),
    tx.auditLog.count({ where: { actor_id: actor.id, action: "content.upload_started", entity_id: postId } }),
  ]);
  return told + started > 0;
}

/** Puts footage on the video and finishes the recording. The editing task follows from recorded_at, once. */
async function useFootage(tx: Tx, actor: Actor, p: ContentPost, refs: MediaRef[], link: string, now: Date) {
  let shootId = p.shoot_id;
  if (!shootId) {
    // Recorded on their own time. The flow needs a shoot, so keep an honest one.
    shootId = (await tx.contentShoot.create({ data: { speaker_id: p.speaker_id!, starts_at: now, confirmed_for: now, minutes: 10, notes: "Recorded without a booked shoot" } })).id;
  }
  const had = p.raw_media as MediaRef[];
  return write(tx, actor, p, { shoot_id: shootId, raw_media: [...had, ...refs.filter((r) => !had.some((h) => h.id === r.id))], raw_link: link || p.raw_link, recorded_at: p.recorded_at ?? now, retake: "" },
    p.recorded_at ? "Added another take" : "Recording handed over");
}

export async function runProduction(actor: Actor, raw: unknown, now = new Date()): Promise<Result> {
  const o = operation.parse(raw);
  const access = await accessOf(actor);
  const { touched, ...result } = await db.$transaction((tx) => apply(tx, actor, access, o, now), { timeout: 20_000 });
  if (touched.length) await sweep(actor.id, now, touched);
  return result;
}

async function apply(tx: Tx, actor: Actor, access: Access, o: z.output<typeof operation>, now: Date): Promise<Result & { touched: string[] }> {
  switch (o.op) {
    case "footage.submit": {
      const p = await lockPost(tx, o.id);
      const me = await speakerOf(tx, actor.id);
      const current = (!!me && p.speaker_id === me.id) || manages(access);
      if (!current && !(await wasTheirs(tx, actor, p.id))) throw missing("Post");
      if (!isVideo(p)) throw bad("Only videos are recorded.");
      const refs = await resolveMedia(tx, o.media);
      if (!refs.length && !o.link) throw bad("Add the recording, or a link to where it is stored.");
      if (refs.some((m) => !m.type.startsWith("video/"))) throw bad("Recordings have to be video files.");
      const seen = await tx.contentTake.findMany({ where: { post_id: p.id, kind: "raw", media_id: { in: refs.map((r) => r.id) } } });
      const fresh = refs.filter((r) => !seen.some((s) => s.media_id === r.id));
      // The same hand-over sent twice (a double tap, or a retry after a lost answer) is one hand-over.
      if (!fresh.length && (!o.link || (o.link === p.raw_link && p.recorded_at))) {
        const held = seen.some((s) => s.state === "held");
        return { touched: [], held, message: held ? "We have your file. The owner is deciding whether to use it." : "Already handed over to editing." };
      }
      const why = !current ? "This video was given to someone else while you were uploading."
        : p.script_state !== "approved" || p.script_at?.toISOString() !== o.scriptAt ? "The script changed after you opened it."
        : p.archived || LOCK.includes(p.stage) ? "This post is no longer in production." : "";
      const last = await tx.contentVersion.findFirst({ where: { post_id: p.id }, orderBy: { number: "desc" }, select: { number: true } });
      if (why) {
        if (!fresh.length) throw conflict(`${why} Send the link to the owner instead.`);
        await tx.contentTake.createMany({ data: fresh.map((r) => ({ post_id: p.id, media_id: r.id, kind: "raw", state: "held", version: last?.number ?? 0, note: o.note || why, actor_id: actor.id, at: now })) });
        await tx.contentEvent.create({ data: { post_id: p.id, actor_id: actor.id, text: `Footage arrived and is on hold. ${why}` } });
        return { touched: [p.id], held: true, message: `${why} Your file is safe, and the owner will decide whether to use it.` };
      }
      await tx.contentTake.createMany({ data: fresh.map((r) => ({ post_id: p.id, media_id: r.id, kind: "raw", state: "used", version: last?.number ?? 0, note: o.note, actor_id: actor.id, at: now })) });
      await useFootage(tx, actor, p, fresh, o.link, now);
      return { touched: [p.id], message: "Handed over to editing." };
    }

    case "take.decide": {
      const take = await tx.contentTake.findUnique({ where: { id: o.id }, include: { media: true } });
      if (!take) throw missing("File");
      const p = await lockPost(tx, take.post_id, undefined, access);
      if (!manages(access) && p.owner_id !== actor.id) throw new CredentialError("Only the owner or a content manager can decide this.", "NOT_ALLOWED");
      const { count } = await tx.contentTake.updateMany({ where: { id: take.id, state: "held" }, data: { state: o.use ? "used" : "declined" } });
      if (!count) throw conflict("Someone already decided this.");
      if (o.use) {
        open(p);
        if (p.script_state !== "approved") throw conflict("Approve the script before using this footage.");
        if (!p.speaker_id) throw conflict("Choose a speaker first.");
        await useFootage(tx, actor, p, [{ id: take.media.id, type: take.media.type, name: take.media.name }], "", now);
      } else await tx.contentEvent.create({ data: { post_id: p.id, actor_id: actor.id, text: "Turned down the footage on hold" } });
      await tell(tx, [take.actor_id], { dedupe: `take:${take.id}`, title: p.title, body: o.use ? "Your recording is being used after all." : "Your recording was not used this time.", href: page(p.id) });
      return { touched: [p.id], message: o.use ? "Footage sent to editing." : "Footage turned down. The file is kept." };
    }

    case "final.submit": {
      const p = await lockPost(tx, o.id, undefined, access);
      if (!(p.editor_id === actor.id || manages(access) || (!p.editor_id && access.rights.has("media")))) throw missing("Post");
      open(p);
      if (p.idea !== "approved") throw conflict("Approve the idea first.");
      const refs = await resolveMedia(tx, o.media);
      if (isVideo(p)) {
        if (p.idea_at && !p.recorded_at) throw conflict("This hasn’t been recorded yet.");
        if (refs.some((m) => !m.type.startsWith("video/"))) throw bad("The final cut has to be a video.");
      } else if (p.format === "Carousel" && refs.some((m) => !m.type.startsWith("image/"))) throw bad("Slides have to be images.");
      if (JSON.stringify((p.media as MediaRef[]).map((m) => m.id)) === JSON.stringify(refs.map((m) => m.id))) return { touched: [], sent: p.stage === "review", message: "Already uploaded." };
      const ready = !finalBlocker({ ...factsOf(p), media: refs });
      const version = await write(tx, actor, p, { media: refs, ...(ready ? { stage: "review" } : {}) }, ready ? "New final version, sent for review" : "New final version uploaded");
      await tx.contentTake.createMany({ data: refs.map((r) => ({ post_id: p.id, media_id: r.id, kind: "final", state: "used", version, note: o.note, actor_id: actor.id, at: now })), skipDuplicates: true });
      return { touched: [p.id], sent: ready, message: ready ? "Sent for final review." : `Uploaded. Before review: ${finalBlocker({ ...factsOf(p), media: refs })}` };
    }

    case "retake": {
      const p = await lockPost(tx, o.id, undefined, access);
      if (!(p.editor_id === actor.id || manages(access) || (await approverIds(tx)).includes(actor.id))) throw missing("Post");
      open(p);
      if (!p.recorded_at) throw conflict("This hasn’t been recorded yet.");
      await write(tx, actor, p, { recorded_at: null, media: [], retake: o.note, stage: "make" }, `Asked for a retake: ${o.note}`);
      return { touched: [p.id], message: "The speaker has been asked to record it again." };
    }

    case "shoot.confirm": {
      const me = await speakerOf(tx, actor.id);
      const shoot = await tx.contentShoot.findUnique({ where: { id: o.id } });
      if (!shoot || shoot.cancelled || !me || shoot.speaker_id !== me.id) throw missing("Shoot");
      await tx.contentShoot.update({ where: { id: shoot.id }, data: { confirmed_for: shoot.starts_at } });
      return { touched: [], message: `Confirmed for ${at(shoot.starts_at)}.` };
    }

    case "shoot.book": {
      const me = await speakerOf(tx, actor.id);
      if (!me?.active) throw missing("Post");
      const start = new Date(`${o.starts_at}:00+05:30`);
      const posts: ContentPost[] = [];
      for (const postId of [...new Set(o.items)].sort()) {
        const p = await lockPost(tx, postId);
        if (p.speaker_id !== me.id) throw missing("Post");
        open(p);
        if (p.script_state !== "approved") throw conflict(`The script for “${p.title}” hasn’t been approved yet.`);
        if (p.recorded_at || p.shoot_id) throw conflict(`“${p.title}” is already booked or recorded.`);
        if (start.getTime() >= slotMs({ date: isoDay(p.date), time: p.time })) throw conflict(`“${p.title}” goes out before that.`);
        posts.push(p);
      }
      const shoot = await tx.contentShoot.create({ data: { speaker_id: me.id, starts_at: start, minutes: o.minutes, location: o.location, confirmed_for: start } });
      for (const p of posts) await write(tx, actor, p, { shoot_id: shoot.id }, `${me.name} booked the shoot, ${at(start)}`);
      return { touched: posts.map((p) => p.id), message: `Booked for ${at(start)}.` };
    }

    case "request": {
      const p = await lockPost(tx, o.id, undefined, access);
      const me = await speakerOf(tx, actor.id);
      if (!(me && p.speaker_id === me.id) && p.editor_id !== actor.id && !manages(access)) throw missing("Post");
      const what = o.kind === "script_change" ? "Script change" : "New shoot time";
      const same = await tx.workItem.findFirst({ where: { content_post_id: p.id, kind: o.kind, created_by_id: actor.id, completed_at: null } });
      if (same) await tx.workItem.update({ where: { id: same.id }, data: { notes: o.note, version: { increment: 1 } } });
      else {
        const owner = p.owner_id && (await tx.staffUser.findFirst({ where: { id: p.owner_id, is_active: true } })) ? p.owner_id : null;
        const tomorrow = istDay(new Date(now.getTime() + 864e5));
        await tx.workItem.create({ data: { area: "CONTENT", kind: o.kind, title: `${p.code} ${p.title}`.trim().slice(0, 120), next_step: `${what} requested`, notes: o.note, owner_id: owner, due_on: asDate(tomorrow), created_by_id: actor.id, content_post_id: p.id, priority: "high" } });
      }
      await tx.contentEvent.create({ data: { post_id: p.id, actor_id: actor.id, text: `${what} requested: ${o.note}` } });
      return { touched: [], message: "Request sent. You will see the answer in your notifications." };
    }

    case "speaker.reassign": {
      if (!manages(access)) throw new CredentialError("Only a content manager can reassign recordings.", "NOT_ALLOWED");
      const to = await tx.contentSpeaker.findUnique({ where: { id: o.speaker_id } });
      if (!to?.active) throw bad("Choose an active speaker.");
      const moved = new Map<string, string>();
      const touched: string[] = [];
      for (const i of [...o.items].sort((a, b) => (a.id < b.id ? -1 : 1))) {
        const p = await lockPost(tx, i.id, i.version, access);
        open(p);
        if (!isVideo(p)) throw bad(`“${p.title}” isn’t a video.`);
        if (p.recorded_at) throw conflict(`“${p.title}” has already been recorded. Ask for a retake first.`);
        if (p.speaker_id === to.id) continue;
        const from = p.speaker_id ? await tx.contentSpeaker.findUnique({ where: { id: p.speaker_id } }) : null;
        const old = p.shoot_id ? await tx.contentShoot.findUniqueOrThrow({ where: { id: p.shoot_id } }) : null;
        let shootId: string | null = null;
        if (old && o.keepTime && old.starts_at > now) {
          shootId = moved.get(old.id) ?? (await tx.contentShoot.create({ data: { speaker_id: to.id, starts_at: old.starts_at, minutes: old.minutes, location: old.location, props: old.props, notes: old.notes } })).id;
          moved.set(old.id, shootId);
        }
        await write(tx, actor, p, { speaker_id: to.id, shoot_id: shootId }, `Moved from ${from?.name ?? "nobody"} to ${to.name}`);
        if (old && !(await tx.contentPost.count({ where: { shoot_id: old.id } }))) await tx.contentShoot.update({ where: { id: old.id }, data: { cancelled: true, version: { increment: 1 } } });
        if (from?.staff_id) await tell(tx, [from.staff_id], { dedupe: `moved:${p.id}:${p.version}`, title: `“${p.title}” is now with ${to.name}`, body: "You don’t need to record it any more.", href: "/admin/recordings" });
        touched.push(p.id);
      }
      return { touched, message: `${touched.length} ${touched.length === 1 ? "video" : "videos"} moved to ${to.name}.` };
    }
  }
}

const upload = z.object({ post: id, kind: z.enum(["raw", "final"]), file: z.unknown() });

/** Starts an upload for a video this person records or edits. Remembering who started it is what lets a file be saved if the video moves on meanwhile. */
export async function startFootage(actor: Actor, raw: unknown) {
  const o = upload.parse(raw);
  const access = await accessOf(actor);
  const p = await db.contentPost.findUnique({ where: { id: o.post }, include: { speaker: { select: { staff_id: true } } } });
  const mine = p && (manages(access) || (o.kind === "raw" ? p.speaker?.staff_id === actor.id : p.editor_id === actor.id || (!p.editor_id && access.rights.has("media") && access.speakerId === null)));
  if (!p || !mine) throw missing("Post");
  open(p);
  const ticket = await startResumable(actor.id, o.file, o.kind);
  await db.auditLog.create({ data: { actor_id: actor.id, action: "content.upload_started", entity_type: "content_post", entity_id: p.id, after: { media: ticket.id, kind: o.kind } } });
  return ticket;
}

/** Speakers can open files for their own videos, and what they uploaded. Everyone else in content can open all of them. */
export async function canOpenMedia(actor: Actor, mediaId: string) {
  if (!can(actor.role, Permission.ContentView)) return false;
  const access = await accessOf(actor);
  if (access.speakerId === null) return true;
  if (await db.contentMedia.count({ where: { id: mediaId, actor_id: actor.id } })) return true;
  if (!access.speakerId) return false;
  const holds = [{ id: mediaId }];
  return (await db.contentPost.count({ where: { speaker_id: access.speakerId, OR: [{ media: { array_contains: holds } }, { raw_media: { array_contains: holds } }] } })) > 0;
}

/** Everything the production page shows about one video, or null when this person may not open it. */
export async function productionItem(actor: Actor, postId: string) {
  const access = await accessOf(actor);
  const p = await db.contentPost.findFirst({
    where: { id: postId, ...(access.speakerId === null ? {} : { speaker_id: access.speakerId }) },
    include: {
      campaign: true, speaker: true, shoot: true, approvals: true, takes: { orderBy: { at: "desc" }, include: { media: true, actor: { select: { name: true } } } }, comments: { orderBy: { at: "asc" } },
      decisions: { orderBy: { at: "desc" } }, events: { orderBy: { at: "desc" }, take: 30 }, versions: { orderBy: { number: "desc" }, take: 1, select: { number: true } },
    },
  });
  if (!p || !can(actor.role, Permission.ContentView)) return null;
  const approvers = await approverIds(db);
  const final = finalVerdict(p, p.approvals, approvers);
  const people = await db.staffUser.findMany({ select: { id: true, name: true } });
  const requests = await db.workItem.findMany({ where: { content_post_id: p.id, kind: { not: "task" }, completed_at: null }, select: { id: true, kind: true, notes: true, created_by_id: true } });
  return {
    post: p, step: stepOf(factsOf(p, final)), contentKey: contentKey(contentOf(p)), names: Object.fromEntries(people.map((s) => [s.id, s.name])), requests,
    me: { speaker: !!p.speaker?.staff_id && p.speaker.staff_id === actor.id, editor: p.editor_id === actor.id, approver: approvers.includes(actor.id), manager: manages(access), owner: p.owner_id === actor.id },
  };
}
export type ProductionItem = NonNullable<Awaited<ReturnType<typeof productionItem>>>;
