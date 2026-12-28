import "server-only";
import { z } from "zod";
import { db } from "@/src/lib/db";
import { Prisma, type ContentPost, type StaffUser } from "@/src/generated/prisma/client";
import { can, Permission } from "@/src/lib/permissions";
import { CredentialError } from "@/src/modules/credentials/errors";
import { accessOf, need, type Access } from "./access";
import { sweep } from "./automations";
import { finalBlocker, isPlanned, isVideo, MEMBER_ROLES, METRICS, RULES, slotMs, stepOf, type Caption } from "./plan-rules";
import { FORMATS, LOCK, needsMedia, type MediaRef } from "./rules";
import { approverIds, asDate, bad, conflict, decide, factsOf, finalVerdict, isoDay, lockPost, missing, resolveMedia, write, type Actor, type Tx } from "./store";

/**
 * Planning and production. An item starts as a proposal, needs a founder's yes
 * to enter the calendar, and moves through script, shoot and edit before the
 * final review. Every rule is checked here, with the item's row locked.
 *
 * Nothing here publishes anything.
 */
const day = z.string().refine((v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && isoDay(new Date(v)) === v, "Choose a valid date");
const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const line = (max: number) => z.string().trim().max(max);
const person = id.nullable();
const link = z.union([z.literal(""), z.string().trim().max(2000).refine((v) => v.startsWith("https://") && URL.canParse(v), "Use a full https link.")]);
const files = z.array(z.object({ id })).max(20);

const changes = z
  .object({
    title: line(300).min(1, "Add a title first."),
    platform: z.string(),
    format: z.string(),
    date: day,
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a time"),
    hook: line(500),
    audience: line(200),
    pain_point: line(1000),
    objective: line(500),
    pillar: line(120),
    cta: line(500),
    brief: z.string().max(20_000),
    script: z.string().max(20_000),
    direction: z.string().max(20_000),
    captions: z.array(z.object({ id: z.string().regex(/^[A-Z]$/), text: z.string().max(10_000) })).max(6),
    caption_pick: z.string().regex(/^[A-Z]?$/),
    link,
    maker: line(120),
    measure: line(200),
    due: z.union([z.literal(""), day]),
    campaign_id: id.nullable(),
    owner_id: person,
    editor_id: person,
    reviewer_id: person,
    speaker_id: person,
    media: files,
  })
  .partial()
  .strict();
export type Changes = z.output<typeof changes>;

const SCRIPT_FIELDS = new Set(["script", "direction", "hook", "captions", "caption_pick"]);
const MEDIA_FIELDS = new Set(["media"]);

const on = { id, version: z.number().int() };
const many = z.array(z.object(on)).min(1).max(100);
const operation = z.discriminatedUnion("op", [
  z.object({ op: z.literal("item.create"), id, changes }),
  z.object({ op: z.literal("item.save"), ...on, changes }),
  z.object({ op: z.literal("item.assign"), items: many, who: changes.pick({ owner_id: true, editor_id: true, reviewer_id: true, speaker_id: true, due: true }) }),
  z.object({ op: z.literal("idea.decide"), items: many, decision: z.enum(["approved", "changes", "rejected"]), note: line(4000).default("") }),
  z.object({ op: z.literal("idea.park"), items: many }),
  z.object({ op: z.literal("idea.propose"), ...on }),
  z.object({ op: z.literal("script.submit"), ...on }),
  z.object({ op: z.literal("script.decide"), ...on, decision: z.enum(["approved", "changes"]), note: line(4000).default("") }),
  z.object({ op: z.literal("script.reopen"), ...on }),
  z.object({ op: z.literal("record.done"), ...on, media: files, link }),
  z.object({ op: z.literal("record.retake"), ...on, note: line(2000).min(1, "Say what to record again.") }),
  z.object({ op: z.literal("final.send"), ...on }),
  z.object({
    op: z.literal("shoot.save"), id: id.optional(), version: z.number().int().optional(), speaker_id: id,
    starts_at: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Choose a shoot date and time"), minutes: z.number().int().min(10).max(720),
    location: line(300).default(""), props: line(2000).default(""), notes: line(4000).default(""), items: z.array(id).max(50),
  }),
  z.object({ op: z.literal("shoot.cancel"), ...on }),
  z.object({ op: z.literal("speaker.save"), id: id.optional(), name: line(120).min(1, "Enter the speaker’s name."), staff_id: person, active: z.boolean() }),
  z.object({
    op: z.literal("campaign.save"), id, name: line(120).min(1, "Name the campaign."), event_name: line(200).default(""), starts_on: day, ends_on: day,
    event_starts: day.nullable(), event_ends: day.nullable(), utm_campaign: line(100).default(""), goal: line(500).default(""), archived: z.boolean().default(false),
  }),
  z.object({ op: z.literal("rule.set"), key: z.string().refine((k) => RULES.some((r) => r.key === k)), enabled: z.boolean() }),
  z.object({ op: z.literal("rule.retry"), id }),
  z.object({ op: z.literal("member.set"), staff_id: id, role: z.string().refine((r) => r === "" || r in MEMBER_ROLES) }),
  z.object({ op: z.literal("metric.add"), id, metric: z.string().refine((m) => m in METRICS), value: z.number().int().min(0).max(2_000_000_000), on: day }),
]);
export type PlanOperation = z.input<typeof operation>;

const readableMs = (local: string) => Date.parse(`${local}:00+05:30`);
const uniqueViolation = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

const LETTER: Record<string, string> = { Reel: "R", Carousel: "C", Story: "S", Text: "L", Video: "V", Short: "V", Image: "I", Document: "D", Poll: "P", Link: "K" };
async function nextCode(tx: Tx, campaignId: string | null | undefined, format: string) {
  const letter = LETTER[format] ?? "X";
  const used = await tx.contentPost.findMany({ where: { campaign_id: campaignId ?? null, code: { startsWith: letter } }, select: { code: true } });
  return letter + String(Math.max(0, ...used.map((u) => Number(u.code.slice(1)) || 0)) + 1).padStart(2, "0");
}

async function checkPeople(tx: Tx, c: Changes) {
  const ids = [c.owner_id, c.editor_id, c.reviewer_id].filter((x): x is string => !!x);
  if (ids.length && (await tx.staffUser.count({ where: { id: { in: ids }, is_active: true } })) !== new Set(ids).size) throw bad("Choose people with an active login.");
  if (c.speaker_id && !(await tx.contentSpeaker.findUnique({ where: { id: c.speaker_id } }))?.active) throw bad("Choose an active speaker.");
}

/** Checks a change against what has already happened to the item, and turns it into columns. */
async function columns(tx: Tx, p: ContentPost, c: Changes): Promise<Prisma.ContentPostUncheckedUpdateInput> {
  await checkPeople(tx, c);
  const next = { platform: c.platform ?? p.platform, format: c.format ?? p.format };
  if (!FORMATS[next.platform]?.includes(next.format)) throw bad("That format doesn’t exist on this platform.");
  if (p.idea_at && next.format !== p.format && isVideo(next) !== isVideo(p)) throw conflict("This idea was approved as a different kind of post. Propose a new idea instead.");
  const { due, date, media, captions, caption_pick, ...rest } = c;
  const data: Prisma.ContentPostUncheckedUpdateInput = { ...rest };
  if (due !== undefined) data.due = due ? asDate(due) : null;
  if (date !== undefined) data.date = asDate(date);

  const scriptChanged = (c.script !== undefined && c.script !== p.script) || (c.direction !== undefined && c.direction !== p.direction);
  if (scriptChanged) {
    if (p.script_state === "approved") throw conflict("This script is approved. Reopen it before changing it.");
    if (p.script_state === "review") data.script_state = "draft";
  }
  if (c.speaker_id !== undefined && c.speaker_id !== p.speaker_id && (p.shoot_id || p.recorded_at)) throw conflict("This video is already in a shoot with someone else. Take it out of the shoot first.");
  if ((c.date || c.time) && p.shoot_id) {
    const shoot = await tx.contentShoot.findUniqueOrThrow({ where: { id: p.shoot_id } });
    if (!p.recorded_at && shoot.starts_at.getTime() >= slotMs({ date: c.date ?? isoDay(p.date), time: c.time ?? p.time })) throw conflict("That is before the shoot. Move the shoot first.");
  }
  if (media !== undefined) {
    const refs = await resolveMedia(tx, media);
    if (refs.length && p.idea !== "approved") throw conflict("Approve the idea before adding the final files.");
    if (refs.length && isPlanned({ idea: p.idea, ideaAt: p.idea_at?.toISOString() ?? null }) && isVideo(next)) {
      if (!p.recorded_at) throw conflict("Mark the recording as done before adding the final cut.");
      if (refs.some((m) => !m.type.startsWith("video/"))) throw bad("The final cut has to be an MP4 video.");
    }
    if (next.format === "Carousel" && refs.some((m) => !m.type.startsWith("image/"))) throw bad("Slides have to be images.");
    data.media = refs;
  }
  if (captions !== undefined || caption_pick !== undefined) {
    const list = captions ?? (p.captions as Caption[]);
    if (new Set(list.map((x) => x.id)).size !== list.length) throw bad("Two captions have the same letter.");
    const pick = caption_pick ?? (list.some((x) => x.id === p.caption_pick) ? p.caption_pick : "");
    const chosen = list.find((x) => x.id === pick);
    if (pick && !chosen) throw bad("Choose one of the captions.");
    data.captions = list;
    data.caption_pick = pick;
    data.caption = (chosen ?? list[0])?.text ?? "";
  }
  return data;
}

const NAMES: Record<string, string> = {
  title: "title", platform: "platform", format: "format", date: "post date", time: "post time", brief: "brief", script: "script", direction: "shot direction", captions: "captions",
  caption_pick: "chosen caption", link: "link", media: "files", speaker_id: "speaker", owner_id: "owner", editor_id: "editor", reviewer_id: "reviewer", due: "review deadline", cta: "call to action", hook: "hook",
};
const described = (c: object) => {
  const named = Object.keys(c).map((k) => NAMES[k] ?? k.replace(/_/g, " "));
  return `Changed the ${named.slice(0, 4).join(", ")}${named.length > 4 ? ` and ${named.length - 4} more` : ""}`;
};

export async function runPlanOperation(actor: Actor, raw: unknown, now = new Date()) {
  const o = operation.parse(raw);
  const access = await accessOf(actor);
  let touched: string[] = [];
  try {
    touched = await db.$transaction((tx) => apply(tx, actor, access, o, now), { timeout: 20_000 });
  } catch (e) {
    if (uniqueViolation(e)) throw conflict("That already exists. Refresh and try again.");
    throw e;
  }
  // Follow-ups come after the change is saved: a failing rule must never undo someone's work.
  if (touched.length || o.op === "rule.set") await sweep(actor.id, now, touched.length ? touched : undefined);
}

async function apply(tx: Tx, actor: Actor, access: Access, o: z.output<typeof operation>, now: Date): Promise<string[]> {
  const open = async (postId: string, version: number) => {
    const p = await lockPost(tx, postId, version, access);
    if (p.archived) throw conflict("This post is archived.");
    if (LOCK.includes(p.stage)) throw conflict("This post is already scheduled or published. Cancel its schedule first.");
    return p;
  };
  const approver = async () => {
    if (!(await approverIds(tx)).includes(actor.id)) throw new CredentialError("Only an approver can decide this.", "NOT_ALLOWED");
  };
  /** Same order every time, so two people deciding on overlapping lists can't block each other. */
  const each = async (items: { id: string; version: number }[], fn: (p: ContentPost) => Promise<unknown>) => {
    const sorted = [...new Map(items.map((i) => [i.id, i])).values()].sort((a, b) => (a.id < b.id ? -1 : 1));
    for (const i of sorted) await fn(await open(i.id, i.version));
    return sorted.map((i) => i.id);
  };
  const video = async (postId: string, version: number) => {
    const p = await open(postId, version);
    if (!isVideo(p)) throw bad("Only videos have a script and a shoot.");
    if (!p.idea_at || p.idea !== "approved") throw conflict("Approve the idea first.");
    return p;
  };

  switch (o.op) {
    case "item.create": {
      need(access, "plan");
      const c = o.changes;
      if (!c.title || !c.platform || !c.format || !c.date || !c.time) throw bad("Add a title, platform, format and post date.");
      if (await tx.contentPost.findUnique({ where: { id: o.id }, select: { id: true } })) throw conflict("This idea was already saved.");
      if (c.media?.length) throw bad("Approve the idea before adding the final files.");
      const p = await tx.contentPost.create({
        data: { id: o.id, code: await nextCode(tx, c.campaign_id, c.format), title: c.title, platform: c.platform, format: c.format, date: asDate(c.date), time: c.time, campaign_id: c.campaign_id ?? null, idea: "proposed", stage: "draft" },
      });
      await write(tx, actor, p, await columns(tx, p, c), "Proposed");
      return [o.id];
    }
    case "item.save": {
      const keys = Object.keys(o.changes);
      if (!access.rights.has("plan")) {
        for (const k of keys) need(access, ...(SCRIPT_FIELDS.has(k) ? (["script"] as const) : MEDIA_FIELDS.has(k) ? (["media"] as const) : (["plan"] as const)));
      }
      const p = await open(o.id, o.version);
      if (p.idea === "rejected" || p.idea === "backlog") throw conflict("Bring this idea back to the plan before editing it.");
      if (!keys.length) return [];
      const data = await columns(tx, p, o.changes);
      await write(tx, actor, p, data, described(o.changes));
      // Taking away something the review needs sends the item back to production.
      const after = await tx.contentPost.findUniqueOrThrow({ where: { id: p.id } });
      if (after.stage === "review" && finalBlocker(factsOf(after))) await tx.contentPost.update({ where: { id: p.id }, data: { stage: "draft" } });
      return [p.id];
    }
    case "item.assign": {
      need(access, "plan");
      return each(o.items, async (p) => {
        const { speaker_id, ...who } = o.who;
        const c: Changes = isVideo(p) && speaker_id !== undefined ? { ...who, speaker_id } : who;
        if (Object.keys(c).length) await write(tx, actor, p, await columns(tx, p, c), described(c));
      });
    }

    // ── Approval 1: the idea ──
    case "idea.decide": {
      await approver();
      if (o.decision !== "approved" && !o.note) throw bad(o.decision === "changes" ? "Say what should change." : "Say why, so the idea isn’t proposed again.");
      return each(o.items, async (p) => {
        if (p.idea === "approved") throw conflict(`“${p.title}” is already in the calendar.`);
        if (p.idea !== "proposed") throw conflict(`“${p.title}” hasn’t been proposed for approval.`);
        const ok = o.decision === "approved";
        const number = await write(tx, actor, p, ok ? { idea: "approved", idea_at: now, stage: needsMedia(p) && p.format !== "Story" ? "make" : "draft" } : { idea: o.decision },
          ok ? "Idea approved: now a draft in the calendar" : o.decision === "changes" ? `Asked for changes to the idea: ${o.note}` : `Rejected the idea: ${o.note}`);
        await decide(tx, actor, p.id, "idea", o.decision, o.note, number);
      });
    }
    case "idea.park": {
      if (!access.rights.has("plan")) await approver();
      return each(o.items, async (p) => {
        if (p.idea === "approved") throw conflict(`“${p.title}” is already in the calendar. Archive it there instead.`);
        await write(tx, actor, p, { idea: "backlog" }, "Moved to the backlog");
      });
    }
    case "idea.propose": {
      need(access, "plan");
      const p = await open(o.id, o.version);
      if (p.idea === "approved" || p.idea === "proposed") throw conflict("This idea is already proposed.");
      await write(tx, actor, p, { idea: "proposed" }, p.idea === "changes" ? "Sent the revised idea for approval" : "Brought back to the plan");
      return [p.id];
    }

    // ── Approval 2: the script ──
    case "script.submit": {
      need(access, "script");
      const p = await video(o.id, o.version);
      if (p.script_state === "approved" || p.script_state === "review") throw conflict("This script has already been sent.");
      if (!p.script.trim()) throw bad("Write the script first.");
      await write(tx, actor, p, { script_state: "review" }, "Sent the script for approval");
      return [p.id];
    }
    case "script.decide": {
      await approver();
      const p = await video(o.id, o.version);
      if (p.script_state !== "review") throw conflict("This script isn’t waiting for approval.");
      if (o.decision === "changes" && !o.note) throw bad("Say what should change.");
      const number = await write(tx, actor, p, o.decision === "approved" ? { script_state: "approved", script_at: now } : { script_state: "changes" },
        o.decision === "approved" ? "Script approved" : `Asked for changes to the script: ${o.note}`);
      await decide(tx, actor, p.id, "script", o.decision, o.note, number);
      return [p.id];
    }
    case "script.reopen": {
      need(access, "script");
      const p = await video(o.id, o.version);
      if (p.script_state !== "approved") throw conflict("This script is already open.");
      // A new script needs a new recording and a new cut. The old ones stay in the version history.
      await write(tx, actor, p, { script_state: "draft", script_at: null, shoot_id: null, recorded_at: null, raw_media: [], raw_link: "", media: [], retake: "", stage: "make" }, "Reopened the script; recording and cut were detached");
      return [p.id];
    }

    // ── Recording ──
    case "record.done": {
      need(access, "raw");
      const p = await video(o.id, o.version);
      if (p.script_state !== "approved") throw conflict("The script hasn’t been approved, so this can’t be recorded yet.");
      if (!p.speaker_id || !p.shoot_id) throw conflict("Choose a speaker and book the shoot first.");
      const refs = await resolveMedia(tx, o.media);
      if (!refs.length && !o.link) throw bad("Add the recording, or a link to where it is stored.");
      if (refs.some((m) => !m.type.startsWith("video/"))) throw bad("Recordings have to be MP4 videos.");
      await write(tx, actor, p, { raw_media: [...(p.raw_media as MediaRef[]).filter((m) => !refs.some((r) => r.id === m.id)), ...refs], raw_link: o.link || p.raw_link, recorded_at: now, retake: "" }, "Recording done");
      return [p.id];
    }
    case "record.retake": {
      if (!access.rights.has("media")) await approver();
      const p = await video(o.id, o.version);
      if (!p.recorded_at) throw conflict("This hasn’t been recorded yet.");
      await write(tx, actor, p, { recorded_at: null, media: [], retake: o.note, stage: "make" }, `Asked for a retake: ${o.note}`);
      return [p.id];
    }

    // ── Approval 3 starts here; the decision itself is post.decide in service.ts ──
    case "final.send": {
      need(access, "plan", "media");
      const p = await open(o.id, o.version);
      if (p.stage === "review") throw conflict("This is already in final review.");
      const stop = finalBlocker(factsOf(p));
      if (stop) throw bad(stop);
      await write(tx, actor, p, { stage: "review" }, "Sent for final review");
      return [p.id];
    }

    // ── Shoots ──
    case "shoot.save": {
      need(access, "shoot");
      const start = readableMs(o.starts_at);
      const speaker = await tx.contentSpeaker.findUnique({ where: { id: o.speaker_id } });
      if (!speaker?.active) throw bad("Choose an active speaker.");
      const before = o.id ? await tx.contentShoot.findUnique({ where: { id: o.id }, include: { posts: { select: { id: true } } } }) : null;
      if (o.id && !before) throw missing("Shoot");
      if (before && (before.version !== o.version || before.cancelled)) throw conflict("Someone else changed this shoot. Refresh and try again.");
      const data = { speaker_id: o.speaker_id, starts_at: new Date(start), minutes: o.minutes, location: o.location, props: o.props, notes: o.notes };
      const shoot = before ? await tx.contentShoot.update({ where: { id: before.id }, data: { ...data, version: { increment: 1 } } }) : await tx.contentShoot.create({ data });
      const old = new Set(before?.posts.map((p) => p.id));
      const wanted = new Set(o.items);
      const label = new Date(start).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
      for (const postId of [...new Set([...old, ...wanted])].sort()) {
        const p = await lockPost(tx, postId);
        if (!wanted.has(postId)) {
          if (p.recorded_at) throw conflict(`“${p.title}” was already recorded in this shoot.`);
          await write(tx, actor, p, { shoot_id: null }, "Taken out of the shoot");
          continue;
        }
        if (p.recorded_at) {
          if (p.shoot_id === shoot.id && p.speaker_id === shoot.speaker_id) continue;
          throw conflict(`“${p.title}” has already been recorded.`);
        }
        if (p.archived || LOCK.includes(p.stage) || !isVideo(p) || !p.idea_at) throw bad(`“${p.title}” can’t be added to a shoot.`);
        if (p.script_state !== "approved") throw conflict(`The script for “${p.title}” hasn’t been approved yet.`);
        if (p.speaker_id && p.speaker_id !== o.speaker_id && p.shoot_id !== shoot.id) throw conflict(`“${p.title}” is assigned to another speaker.`);
        if (p.shoot_id && p.shoot_id !== shoot.id) throw conflict(`“${p.title}” is already in another shoot.`);
        if (start >= slotMs({ date: isoDay(p.date), time: p.time })) throw conflict(`“${p.title}” goes out before this shoot.`);
        const changed = p.shoot_id !== shoot.id || p.speaker_id !== o.speaker_id || before?.starts_at.getTime() !== start;
        if (changed) await write(tx, actor, p, { shoot_id: shoot.id, speaker_id: o.speaker_id }, `Shoot booked with ${speaker.name}, ${label}`);
      }
      return [...new Set([...old, ...wanted])];
    }
    case "shoot.cancel": {
      need(access, "shoot");
      const shoot = await tx.contentShoot.findUnique({ where: { id: o.id }, include: { posts: true } });
      if (!shoot) throw missing("Shoot");
      if (shoot.version !== o.version || shoot.cancelled) throw conflict("Someone else changed this shoot. Refresh and try again.");
      if (shoot.posts.some((p) => p.recorded_at)) throw conflict("Some of these were already recorded. Take the others out instead.");
      await tx.contentShoot.update({ where: { id: shoot.id }, data: { cancelled: true, version: { increment: 1 } } });
      for (const p of shoot.posts.sort((a, b) => (a.id < b.id ? -1 : 1))) await write(tx, actor, await lockPost(tx, p.id), { shoot_id: null }, "Shoot cancelled");
      return shoot.posts.map((p) => p.id);
    }

    // ── Set-up ──
    case "speaker.save": {
      need(access, "manage");
      if (o.staff_id && !(await tx.staffUser.findUnique({ where: { id: o.staff_id } }))?.is_active) throw bad("Choose an active login.");
      const data = { name: o.name, staff_id: o.staff_id, active: o.active };
      if (o.id) await tx.contentSpeaker.update({ where: { id: o.id }, data });
      else await tx.contentSpeaker.create({ data });
      return [];
    }
    case "campaign.save": {
      need(access, "manage");
      if (o.starts_on > o.ends_on || (o.event_starts && o.event_ends && o.event_starts > o.event_ends)) throw bad("The end date is before the start date.");
      const { op: _op, id: campaignId, starts_on, ends_on, event_starts, event_ends, ...rest } = o;
      const data = { ...rest, starts_on: asDate(starts_on), ends_on: asDate(ends_on), event_starts: event_starts ? asDate(event_starts) : null, event_ends: event_ends ? asDate(event_ends) : null };
      await tx.contentCampaign.upsert({ where: { id: campaignId }, create: { id: campaignId, ...data }, update: data });
      return [];
    }
    case "rule.set": {
      need(access, "manage");
      await tx.contentRule.upsert({ where: { key: o.key }, create: { key: o.key, enabled: o.enabled }, update: { enabled: o.enabled } });
      await tx.auditLog.create({ data: { actor_id: actor.id, action: o.enabled ? "content.rule_on" : "content.rule_off", entity_type: "content_rule", entity_id: o.key } });
      return [];
    }
    case "rule.retry": {
      need(access, "manage");
      const run = await tx.contentRuleRun.findUnique({ where: { id: o.id } });
      if (!run) throw missing("Run");
      if (run.ok) throw conflict("This already worked.");
      await tx.contentRuleRun.update({ where: { id: run.id }, data: { attempts: 0 } });
      return [run.post_id];
    }
    case "member.set": {
      if (!can(actor.role, Permission.StaffManage)) throw new CredentialError("Only an admin can set content roles.", "NOT_ALLOWED");
      if (!(await tx.staffUser.findUnique({ where: { id: o.staff_id } }))) throw missing("Staff member");
      if (o.role) await tx.contentMember.upsert({ where: { staff_id: o.staff_id }, create: { staff_id: o.staff_id, role: o.role }, update: { role: o.role } });
      else await tx.contentMember.deleteMany({ where: { staff_id: o.staff_id } });
      await tx.auditLog.create({ data: { actor_id: actor.id, action: "content.member_role", entity_type: "content_member", entity_id: o.staff_id, after: { role: o.role || null } } });
      return [];
    }
    case "metric.add": {
      need(access, "analytics");
      const p = await lockPost(tx, o.id, undefined, access);
      if (p.stage !== "published") throw conflict("Results can be added once the post is live.");
      const key = { post_id: p.id, metric: o.metric, measured_on: asDate(o.on) };
      await tx.contentMetric.upsert({ where: { post_id_metric_measured_on: key }, create: { ...key, value: o.value, source: "manual", actor_id: actor.id }, update: { value: o.value, actor_id: actor.id } });
      return [];
    }
  }
}

// ── Reading ────────────────────────────────────────────────────────
type Booking = { content: string; bookings: number; paid: number; attended: number };
/** Workshop bookings by the utm_content they arrived with. Counts only: no one's details leave this function. */
async function bookingsByContent(campaigns: string[]): Promise<Booking[]> {
  if (!campaigns.length) return [];
  return db.$queryRaw<Booking[]>`
    SELECT lower(attribution->>'utm_campaign') || '/' || lower(coalesce(attribution->>'utm_content', '')) AS content,
           count(*)::int AS bookings,
           (count(*) FILTER (WHERE paid IS NOT NULL AND refunded IS NULL))::int AS paid,
           (count(*) FILTER (WHERE attended1 OR attended2))::int AS attended
    FROM workshop_bookings WHERE lower(attribution->>'utm_campaign') = ANY(${campaigns.map((c) => c.toLowerCase())}) GROUP BY 1`;
}

export async function planState(actor: Pick<StaffUser, "id" | "role" | "name">) {
  const access = await accessOf(actor);
  const where = { archived: false, ...(access.speakerId === null ? {} : { speaker_id: access.speakerId }) };
  const manages = access.rights.has("manage");
  const [posts, campaigns, speakers, shoots, staff, approvers, rules, runs, members] = await Promise.all([
    db.contentPost.findMany({
      where,
      orderBy: [{ date: "asc" }, { time: "asc" }, { code: "asc" }],
      include: { approvals: true, decisions: { orderBy: { at: "desc" } }, comments: { orderBy: { at: "asc" } }, versions: { orderBy: { number: "desc" }, select: { number: true, at: true, actor_id: true } }, metrics: { orderBy: { measured_on: "desc" } }, events: { orderBy: { at: "desc" }, take: 30 } },
    }),
    db.contentCampaign.findMany({ where: { archived: false }, orderBy: { starts_on: "desc" } }),
    db.contentSpeaker.findMany({ where: access.speakerId === null ? {} : { id: access.speakerId }, orderBy: { name: "asc" } }),
    db.contentShoot.findMany({ where: { cancelled: false, ...(access.speakerId === null ? {} : { speaker_id: access.speakerId }) }, orderBy: { starts_at: "asc" } }),
    db.staffUser.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, is_active: true } }),
    approverIds(db),
    db.contentRule.findMany(),
    manages ? db.contentRuleRun.findMany({ orderBy: { at: "desc" }, take: 60, include: { post: { select: { code: true, title: true } } } }) : [],
    manages ? db.contentMember.findMany() : [],
  ]);
  const bookings = access.rights.has("analytics") ? await bookingsByContent(campaigns.map((c) => c.utm_campaign).filter(Boolean)) : [];
  const shootAt = new Map(shoots.map((s) => [s.id, s.starts_at.toISOString()]));
  const iso = (d: Date | null) => d?.toISOString() ?? null;
  return {
    me: { id: actor.id, name: actor.name, rights: [...access.rights], approver: approvers.includes(actor.id), admin: can(actor.role, Permission.StaffManage), speaker: access.speakerId },
    campaigns: campaigns.map((c) => ({ ...c, starts_on: isoDay(c.starts_on), ends_on: isoDay(c.ends_on), event_starts: c.event_starts ? isoDay(c.event_starts) : null, event_ends: c.event_ends ? isoDay(c.event_ends) : null, created_at: undefined })),
    speakers,
    shoots: shoots.map((s) => ({ ...s, starts_at: s.starts_at.toISOString() })),
    staff: staff.map((s) => ({ id: s.id, name: s.name, active: s.is_active })),
    approvers,
    rules: RULES.map((r) => ({ ...r, enabled: rules.find((x) => x.key === r.key)?.enabled ?? true })),
    runs: runs.map((r) => ({ id: r.id, rule: r.rule, item: r.post_id, code: r.post.code, title: r.post.title, ok: r.ok, attempts: r.attempts, detail: r.detail, at: r.at.toISOString() })),
    members: members.map((m) => ({ staff_id: m.staff_id, role: m.role })),
    items: posts.map((p) => {
      const facts = factsOf(p, finalVerdict(p, p.approvals, approvers));
      const link = p.link && URL.canParse(p.link) ? new URL(p.link).searchParams : null;
      const booked = link?.get("utm_content") ? bookings.find((b) => b.content === `${link.get("utm_campaign") ?? ""}/${link.get("utm_content")}`.toLowerCase()) : undefined;
      return {
        ...facts,
        id: p.id, code: p.code, title: p.title, version: p.version, step: stepOf(facts), stepAt: iso(p.step_at), createdAt: p.created_at.toISOString(),
        campaignId: p.campaign_id, audience: p.audience, maker: p.maker, measure: p.measure, due: p.due ? isoDay(p.due) : "", publishUrl: p.publish_url ?? "", problem: p.queue_problem,
        hook: p.hook, painPoint: p.pain_point, objective: p.objective, pillar: p.pillar, cta: p.cta, direction: p.direction,
        ownerId: p.owner_id, editorId: p.editor_id, reviewerId: p.reviewer_id, shootAt: p.shoot_id ? (shootAt.get(p.shoot_id) ?? null) : null,
        rawMedia: p.raw_media as MediaRef[], rawLink: p.raw_link, retake: p.retake,
        versions: p.versions.map((v) => ({ number: v.number, at: v.at.toISOString(), by: v.actor_id })),
        decisions: p.decisions.map((d) => ({ gate: d.gate, decision: d.decision, note: d.note, number: d.number, by: d.staff_id, at: d.at.toISOString() })),
        comments: p.comments.map((c) => ({ id: c.id, text: c.text, done: c.done, by: c.actor_id, seconds: c.at_seconds, at: c.at.toISOString() })),
        events: p.events.map((e) => ({ text: e.text, by: e.actor_id, at: e.at.toISOString() })),
        metrics: p.metrics.map((m) => ({ metric: m.metric, value: m.value, on: isoDay(m.measured_on), source: m.source })),
        bookings: booked ? { bookings: booked.bookings, paid: booked.paid, attended: booked.attended } : null,
      };
    }),
  };
}
export type PlanState = Awaited<ReturnType<typeof planState>>;
export type PlanItem = PlanState["items"][number];

export async function versionSnapshot(actor: Actor, postId: string, number: number) {
  const access = await accessOf(actor);
  const v = await db.contentVersion.findFirst({ where: { post_id: postId, number, ...(access.speakerId === null ? {} : { post: { speaker_id: access.speakerId } }) } });
  if (!v) throw missing("Version");
  return { number: v.number, at: v.at.toISOString(), by: v.actor_id, snapshot: v.snapshot };
}
