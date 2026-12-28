import "server-only";
import { db } from "@/src/lib/db";
import { accessOf } from "@/src/modules/content/access";
import { isVideo, seconds, slotMs, stepOf } from "@/src/modules/content/plan-rules";
import { approverIds, factsOf, finalVerdict, isoDay } from "@/src/modules/content/store";
import type { Actor } from "./people";

export const RECORDING_STATUS = { script: "Script in progress", ready: "Ready to record", confirm: "Confirm the time", booked: "Booked", again: "Record again", editing: "With the editor", review: "In review", done: "Finished" } as const;
export type RecordingStatus = keyof typeof RECORDING_STATUS;

/** One speaker's videos as they see them. Speakers get their own; people who plan content can look at anyone's. */
export async function recordings(actor: Actor, wanted?: string, now = new Date()) {
  const access = await accessOf(actor);
  const plans = access.rights.has("plan");
  const [speakers, me, approvers] = await Promise.all([db.contentSpeaker.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, staff_id: true } }), db.contentSpeaker.findUnique({ where: { staff_id: actor.id } }), approverIds(db)]);
  const speakerId = plans && wanted ? wanted : (me?.id ?? (plans ? "all" : null));
  const base = { plans, meId: me?.id ?? null, speakers: plans ? speakers : [], speakerId };
  if (!speakerId) return { ...base, items: [] };
  const posts = await db.contentPost.findMany({
    where: { archived: false, idea: "approved", idea_at: { not: null }, speaker_id: speakerId === "all" ? { not: null } : speakerId },
    include: { campaign: { select: { id: true, name: true } }, shoot: true, speaker: true, approvals: true },
    orderBy: [{ date: "asc" }, { time: "asc" }],
  });
  const items = posts.filter(isVideo).map((p) => {
    const step = stepOf(factsOf(p, finalVerdict(p, p.approvals, approvers)));
    const status: RecordingStatus = step === "record" ? (p.retake ? "again" : p.shoot?.confirmed_for?.getTime() === p.shoot?.starts_at.getTime() ? "booked" : "confirm")
      : step === "book_shoot" ? "ready" : ["write_script", "script_review", "revise_script"].includes(step) ? "script" : ["scheduled", "published", "ready"].includes(step) ? "done" : ["final_review", "caption", "send"].includes(step) ? "review" : "editing";
    const days = (slotMs({ date: isoDay(p.date), time: p.time }) - now.getTime()) / 864e5;
    return {
      id: p.id, version: p.version, code: p.code, title: p.title, platform: p.platform, format: p.format, status, seconds: seconds(p.script), hook: p.hook, script: p.script, direction: p.direction, retake: p.retake, scriptAt: p.script_at?.toISOString() ?? "",
      publish: isoDay(p.date), time: p.time, campaign: p.campaign, speaker: { id: p.speaker!.id, name: p.speaker!.name }, priority: (status === "done" ? "normal" : days < 1 ? "urgent" : days < 3 ? "high" : "normal") as "normal" | "high" | "urgent",
      shoot: p.shoot && { id: p.shoot.id, startsAt: p.shoot.starts_at.toISOString(), minutes: p.shoot.minutes, location: p.shoot.location, props: p.shoot.props, notes: p.shoot.notes, confirmed: status !== "confirm" },
    };
  });
  return { ...base, items };
}
export type Recording = Awaited<ReturnType<typeof recordings>>["items"][number];
