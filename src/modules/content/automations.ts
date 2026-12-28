import "server-only";
import { db } from "@/src/lib/db";
import type { Prisma } from "@/src/generated/prisma/client";
import { istDay } from "@/src/modules/hub/work";
import { finalBlocker, isPlanned, isVideo, RULES, slotMs, stepLabel, STEPS, stepOf, type Step } from "./plan-rules";
import { approverIds, asDate, factsOf, finalVerdict, isoDay } from "./store";

/**
 * Automations look at where each item is now, not at what just happened, so a
 * missed run is caught by the next one. Each rule gives a reason ("this script,
 * approved at this moment"); the database lets one reason fire once.
 *
 * The only action is a follow-up in the work inbox. Nothing leaves the admin.
 */
const DAY = 864e5;
const MAX_TRIES = 3;
type Post = Prisma.ContentPostGetPayload<{ include: { approvals: true; shoot: true; speaker: true; decisions: true; versions: true } }>;
type Todo = { reason: string; next: string; due: string; owner: string | null };
type Look = { p: Post; step: Step; now: Date; today: string; version: number; changedApproval: boolean };

const at = (d: Date | null) => String(d?.getTime() ?? 0);
const lastDecision = (p: Post, decision: string) => p.decisions.find((d) => d.decision === decision);
const by = (p: Post, days = 1, today: string) => {
  const date = p.due && isoDay(p.due) >= today ? isoDay(p.due) : new Date(Date.parse(`${today}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
  return date;
};

const CHECKS: Record<string, (l: Look) => Todo | null> = {
  idea_approved: ({ p, step, today }) =>
    STEPS[step][2] >= 2 && STEPS[step][2] <= 5 && p.idea_at ? { reason: at(p.idea_at), next: `Idea approved. Next: ${stepLabel(step).toLowerCase()}`, due: by(p, 1, today), owner: p.owner_id } : null,
  script_approved: ({ p, step, today }) =>
    step === "assign_speaker" || step === "book_shoot" ? { reason: at(p.script_at), next: "Script approved. Choose a speaker and book the shoot", due: by(p, 1, today), owner: p.owner_id } : null,
  shoot_reminder: ({ p, step, now }) =>
    step === "record" && p.shoot && p.shoot.starts_at.getTime() - now.getTime() < DAY
      ? { reason: `${p.shoot.id}:${at(p.shoot.starts_at)}`, next: `Record with ${p.speaker?.name ?? "the speaker"}${p.shoot.location ? ` at ${p.shoot.location}` : ""}`, due: istDay(p.shoot.starts_at), owner: p.speaker?.staff_id ?? p.owner_id } : null,
  edit_task: ({ p, step, today }) => (step === "edit" && isVideo(p) && p.recorded_at ? { reason: at(p.recorded_at), next: "Edit the recording and upload the final cut", due: by(p, 1, today), owner: p.editor_id ?? p.owner_id } : null),
  final_review: ({ p, step, version, changedApproval, today }) => (step === "final_review" && !changedApproval ? { reason: `v${version}`, next: "Check the final version and approve it or ask for changes", due: today, owner: p.reviewer_id } : null),
  changes_requested: ({ p, step, today }) => {
    const d = lastDecision(p, "changes");
    return d && ["revise_idea", "revise_script", "revise_final"].includes(step)
      ? { reason: d.id, next: `Changes requested: ${d.note}`, due: by(p, 1, today), owner: (step === "revise_final" ? p.editor_id : null) ?? p.owner_id } : null;
  },
  ready: ({ step, p, version }) => (step === "ready" ? { reason: `v${version}`, next: "Approved. Schedule it, or post it by hand", due: isoDay(p.date), owner: p.owner_id } : null),
  readiness: ({ p, step, now }) => {
    const left = slotMs({ date: isoDay(p.date), time: p.time }) - now.getTime();
    if (step === "scheduled" || step === "published" || left > DAY || left < 0) return null;
    return { reason: `${isoDay(p.date)}T${p.time}`, next: `Goes out at ${p.time} on ${isoDay(p.date)} and is still at “${stepLabel(step)}”. ${finalBlocker(factsOf(p))}`.trim(), due: istDay(now), owner: p.owner_id };
  },
  publish_failed: ({ p, now }) => (p.queue_problem ? { reason: p.queue_problem.slice(0, 80), next: `URGENT: publishing failed. ${p.queue_problem}`, due: istDay(now), owner: p.owner_id } : null),
  published: ({ p, step, now }) => (step === "published" ? { reason: "live", next: "Add the first results", due: istDay(new Date(now.getTime() + DAY)), owner: p.owner_id } : null),
  deadline_missed: ({ p, step, today }) =>
    p.due && isoDay(p.due) < today && STEPS[step][2] >= 1 && STEPS[step][2] < 7 ? { reason: isoDay(p.due), next: `Missed its review deadline of ${isoDay(p.due)}. Still at “${stepLabel(step)}”`, due: today, owner: p.owner_id } : null,
  approval_lost: ({ step, p, version, changedApproval, today }) => (step === "final_review" && changedApproval ? { reason: `v${version}`, next: "This changed after it was approved. Approve the new version", due: today, owner: p.reviewer_id } : null),
};

/** Bring follow-ups in line with where items are. Safe to run at any time, by several people at once. */
export async function sweep(actorId: string, now = new Date(), ids?: string[]) {
  const [posts, switches, approvers, staff] = await Promise.all([
    db.contentPost.findMany({
      where: { ...(ids ? { id: { in: ids } } : {}) },
      include: { approvals: true, shoot: true, speaker: true, decisions: { orderBy: { at: "desc" }, take: 10 }, versions: { orderBy: { number: "desc" }, take: 1 } },
    }),
    db.contentRule.findMany(),
    approverIds(db),
    db.staffUser.findMany({ where: { is_active: true }, select: { id: true } }),
  ]);
  const off = new Set(switches.filter((s) => !s.enabled).map((s) => s.key));
  const active = new Set(staff.map((s) => s.id));
  const done = new Map((await db.contentRuleRun.findMany({ where: { post_id: { in: posts.map((p) => p.id) } }, select: { dedupe: true, ok: true, attempts: true } })).map((r) => [r.dedupe, r]));
  const result = { created: 0, failed: 0, closed: 0 };

  for (const p of posts) {
    const facts = factsOf(p, finalVerdict(p, p.approvals, approvers));
    const step = stepOf(facts);
    const quiet = p.archived || p.idea === "backlog" || p.idea === "rejected";
    if (p.step !== step) await db.contentPost.updateMany({ where: { id: p.id, step: p.step }, data: { step, step_at: now } });
    result.closed += (
      await db.workItem.updateMany({
        where: { content_post_id: p.id, completed_at: null, ...(quiet ? {} : { content_step: { not: step } }) },
        data: { completed_at: now, version: { increment: 1 }, updated_at: now },
      })
    ).count;
    // Older posts brought over from the earlier calendar were never planned here; leave them alone.
    if (quiet || (p.idea === "approved" && !isPlanned(facts))) continue;

    const look: Look = { p, step, now, today: istDay(now), version: p.versions[0]?.number ?? 0, changedApproval: p.approvals.some((a) => a.decision === "approved") };
    for (const { key } of RULES) {
      if (off.has(key)) continue;
      const dedupeOf = (t: Todo) => `${key}:${p.id}:${t.reason}`;
      let todo: Todo | null = null;
      try {
        todo = CHECKS[key](look);
        if (!todo) continue;
        const seen = done.get(dedupeOf(todo));
        if (seen && (seen.ok || seen.attempts >= MAX_TRIES)) continue;
        const { reason: _reason, next, due, owner } = todo;
        const dedupe = dedupeOf(todo);
        await db.$transaction(async (tx) => {
          if (seen) {
            // Only one of two simultaneous retries may win.
            const { count } = await tx.contentRuleRun.updateMany({ where: { dedupe, ok: false }, data: { ok: true, attempts: { increment: 1 }, detail: next, at: now } });
            if (!count) return;
          } else await tx.contentRuleRun.create({ data: { rule: key, post_id: p.id, dedupe, ok: true, detail: next, at: now } });
          await tx.workItem.create({
            data: { area: "CONTENT", title: `${p.code} ${p.title}`.trim().slice(0, 120), next_step: next.slice(0, 200), due_on: asDate(due), owner_id: owner && active.has(owner) ? owner : null, created_by_id: actorId, content_post_id: p.id, content_step: step },
          });
        });
        result.created++;
      } catch (e) {
        // Someone else's run got there first: exactly what the unique key is for.
        if ((e as { code?: string }).code === "P2002") continue;
        result.failed++;
        console.error(`[content automations] ${key} failed for ${p.id}`, e);
        if (!todo) continue;
        const dedupe = dedupeOf(todo);
        await db.contentRuleRun
          .upsert({ where: { dedupe }, create: { rule: key, post_id: p.id, dedupe, ok: false, detail: "Could not create the follow-up", at: now }, update: { ok: false, attempts: { increment: 1 }, at: now } })
          .catch(() => {});
      }
    }
  }
  return result;
}
