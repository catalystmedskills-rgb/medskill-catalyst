import "server-only";
import { db } from "@/src/lib/db";
import type { Tx } from "@/src/modules/content/store";
import { istDay } from "@/src/modules/hub/work";
import type { Actor } from "./people";
import { escalations, myWork, type Task } from "./tasks";

/**
 * In-app notices only; nothing here sends email or messages.
 *
 * Notices about work are a reading of the task list: a task that appears makes
 * one notice, and a task that goes away takes its unread notice with it. That
 * happens when the person opens the admin, which is the only place they show.
 */
export const NOTICE_KINDS = { assigned: "New work for me", approval: "Something needs my approval", overdue: "My work is overdue", escalation: "My team’s work is late", update: "Changes to work I asked for or handed over" } as const;
export type NoticeKind = keyof typeof NOTICE_KINDS;
type Notice = { dedupe: string; kind: NoticeKind; title: string; body: string; href: string };

const fromTask = (t: Task): Notice => ({ dedupe: t.key, kind: t.approval ? "approval" : "assigned", title: t.title, body: t.next, href: t.href });

export async function syncNotices(actor: Actor, now = new Date()) {
  const [work, late] = await Promise.all([myWork(actor, now), escalations(actor, now)]);
  const today = istDay(now);
  const mine = [...work.approvals, ...work.overdue, ...work.today, ...work.upcoming, ...work.undated];
  const wanted: Notice[] = [
    ...mine.map(fromTask),
    ...mine.filter((t) => t.due && t.due < today).map((t) => ({ ...fromTask(t), dedupe: `overdue:${t.key}:${t.due}`, kind: "overdue" as const })),
    ...late.map((t) => ({ ...fromTask(t), dedupe: `late:${t.key}:${t.due}`, kind: "escalation" as const, body: `${t.on} is late with this. ${t.next}` })),
  ];
  const keys = wanted.map((n) => n.dedupe);
  await db.notification.createMany({ data: wanted.map((n) => ({ ...n, staff_id: actor.id, at: now })), skipDuplicates: true });
  await Promise.all([
    db.notification.updateMany({ where: { staff_id: actor.id, kind: { not: "update" }, cancelled_at: null, dedupe: { notIn: keys } }, data: { cancelled_at: now } }),
    db.notification.updateMany({ where: { staff_id: actor.id, cancelled_at: { not: null }, dedupe: { in: keys } }, data: { cancelled_at: null } }),
  ]);
  return work;
}

/** Something that already happened, told once. */
export async function tell(tx: Tx, staffIds: string[], n: Omit<Notice, "kind">) {
  await tx.notification.createMany({ data: [...new Set(staffIds)].map((staff_id) => ({ ...n, staff_id, kind: "update" })), skipDuplicates: true });
}

const showing = async (staffId: string) => ({ staff_id: staffId, cancelled_at: null, kind: { notIn: (await db.staffProfile.findUnique({ where: { staff_id: staffId } }))?.muted ?? [] } });
export const listNotices = async (staffId: string, take = 60) => db.notification.findMany({ where: await showing(staffId), orderBy: [{ at: "desc" }, { id: "asc" }], take });
export const unreadCount = async (staffId: string) => db.notification.count({ where: { ...(await showing(staffId)), read_at: null } });

export async function markRead(staffId: string, id: string | null) {
  await db.notification.updateMany({ where: { staff_id: staffId, read_at: null, ...(id ? { id } : {}) }, data: { read_at: new Date() } });
}
export async function setMuted(staffId: string, kinds: string[]) {
  const muted = kinds.filter((k) => k in NOTICE_KINDS);
  await db.staffProfile.upsert({ where: { staff_id: staffId }, create: { staff_id: staffId, muted }, update: { muted } });
}
