import "server-only";
import { db } from "@/src/lib/db";
import { StaffRole, type WorkArea } from "@/src/generated/prisma/enums";
import { can, Permission } from "@/src/lib/permissions";
import { isPlanned, slotMs, STEPS, stepLabel, stepOf, type Step } from "@/src/modules/content/plan-rules";
import { approverIds, factsOf, finalVerdict, isoDay } from "@/src/modules/content/store";
import { areasFor } from "@/src/modules/hub/modules";
import { istDay } from "@/src/modules/hub/work";
import { moneyFor } from "@/src/modules/leads/queries";
import { leadWhere } from "@/src/modules/leads/scope";
import { isAdmin, workScope, type Actor } from "./people";

/**
 * One list of who has to do what next.
 *
 * Nothing here is stored. A video, a lead and a payment already know what
 * state they are in, so the task is worked out from the record each time. That
 * is why a task can't be lost, doubled or left behind when a record moves on.
 * Only work with no record behind it lives in work_items.
 */
export type Task = {
  /** Changes when the reason for the task changes, so a second round notifies again. */
  key: string;
  kind: string;
  recordId: string;
  area: WorkArea;
  title: string;
  /** Where it belongs: a campaign, or the lead's code. */
  context: string;
  platform?: string;
  format?: string;
  stage: string;
  next: string;
  /** India calendar day, or null when nothing sets a deadline. */
  due: string | null;
  /** Clock time on that day, when there is one. */
  time?: string;
  priority: "low" | "normal" | "high" | "urgent";
  state: string;
  blocked: string;
  href: string;
  action: string;
  approval: boolean;
  /** Who has to act. Empty means nobody does yet, which managers see. */
  who: string[];
  /** Who is waiting for it. */
  watchers: string[];
  version?: number;
};

const DAY = 864e5;
const RANK = { urgent: 0, high: 1, normal: 2, low: 3 };
export const byUrgency = (a: Task, b: Task) =>
  (a.due ?? "9999").localeCompare(b.due ?? "9999") || (a.time ?? "24").localeCompare(b.time ?? "24") || RANK[a.priority] - RANK[b.priority] || a.title.localeCompare(b.title);
const unique = (ids: (string | null | undefined)[]) => [...new Set(ids.filter((x): x is string => !!x))];
const istTime = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(11, 16);

type Doing = { kind: string; next: string; action: string };
const DOING: Partial<Record<Step, Doing>> = {
  proposed: { kind: "idea", next: "Decide on the idea", action: "Decide" },
  revise_idea: { kind: "plan", next: "Revise the idea and propose it again", action: "Revise" },
  write_script: { kind: "script", next: "Write the script and send it for approval", action: "Write" },
  script_review: { kind: "review", next: "Read the script and approve it or ask for changes", action: "Review" },
  revise_script: { kind: "script", next: "Change the script and send it again", action: "Revise" },
  assign_speaker: { kind: "plan", next: "Choose who records it", action: "Assign" },
  book_shoot: { kind: "plan", next: "Book the shoot", action: "Book" },
  record: { kind: "record", next: "Record it and upload the footage", action: "Open" },
  edit: { kind: "edit", next: "Edit the footage and upload the final cut", action: "Edit" },
  design: { kind: "design", next: "Design it and upload the artwork", action: "Design" },
  caption: { kind: "plan", next: "Write or choose the caption", action: "Choose" },
  send: { kind: "plan", next: "Check it and send it for final review", action: "Send" },
  final_review: { kind: "review", next: "Watch the final version and approve it or ask for changes", action: "Review" },
  revise_final: { kind: "edit", next: "Make the changes and upload a new version", action: "Revise" },
  ready: { kind: "publish", next: "Schedule it, or post it by hand", action: "Schedule" },
};
/** Steps where the person works in their own production page. The rest open in content planning. */
const PRODUCTION = new Set<Step>(["script_review", "record", "edit", "design", "revise_final", "final_review"]);

async function contentTasks(now: Date, active: Set<string>): Promise<Task[]> {
  const [posts, approverList, campaigns] = await Promise.all([
    db.contentPost.findMany({
      where: { archived: false, idea: { notIn: ["backlog", "rejected"] }, stage: { not: "published" } },
      include: { approvals: true, shoot: true, speaker: true, takes: { where: { state: "held" } }, decisions: { orderBy: { at: "desc" }, take: 1 } },
    }),
    approverIds(db),
    db.contentCampaign.findMany({ select: { id: true, name: true } }),
  ]);
  const approvers = approverList.filter((id) => active.has(id));
  const campaignName = new Map(campaigns.map((c) => [c.id, c.name]));
  const tasks: Task[] = [];
  const ideas = new Map<string, number>();

  for (const p of posts) {
    const facts = factsOf(p, finalVerdict(p, p.approvals, approverList));
    const step = stepOf(facts);
    const context = campaignName.get(p.campaign_id ?? "") ?? "No campaign";
    const people = unique([p.owner_id, p.speaker?.staff_id, p.editor_id, p.reviewer_id]);
    const day = isoDay(p.date);
    const left = slotMs({ date: day, time: p.time }) - now.getTime();
    const base = {
      recordId: p.id, area: "CONTENT" as const, title: p.title, context: p.code ? `${p.code} ${context}` : context, platform: p.platform, format: p.format, state: "assigned", blocked: "",
      priority: (left < DAY ? "urgent" : left < 3 * DAY ? "high" : "normal") as Task["priority"], due: p.due ? isoDay(p.due) : day, approval: false,
    };
    const owner = p.owner_id && active.has(p.owner_id) ? [p.owner_id] : [];

    for (const t of p.takes) {
      tasks.push({ ...base, key: `held:${t.id}`, kind: "held", stage: "Footage on hold", next: "A file arrived after this video changed. Use it or turn it down", action: "Decide", href: `/admin/production/${p.id}`, who: owner, watchers: [t.actor_id] });
    }
    if (p.queue_problem) {
      tasks.push({ ...base, key: `failed:${p.id}:${p.queue_problem.slice(0, 80)}`, kind: "publish", priority: "urgent", due: istDay(now), stage: "Publishing failed", next: p.queue_problem, action: "Fix", href: `/admin/content/plan?item=${p.id}`, who: owner, watchers: [] });
    }
    // Dozens of proposals are one decision session, not dozens of tasks.
    if (step === "proposed") {
      ideas.set(p.campaign_id ?? "", (ideas.get(p.campaign_id ?? "") ?? 0) + 1);
      continue;
    }
    const doing = DOING[step];
    // Posts made straight in the calendar never went through production here; only their review and scheduling are tracked.
    if (!doing || (!isPlanned(facts) && !["final_review", "revise_final", "ready"].includes(step) && p.idea === "approved")) continue;

    const speaker = p.speaker?.staff_id && active.has(p.speaker.staff_id) ? [p.speaker.staff_id] : [];
    const editor = p.editor_id && active.has(p.editor_id) ? [p.editor_id] : [];
    const waitsOn = STEPS[step][1];
    const reviewer = p.reviewer_id && approvers.includes(p.reviewer_id) ? [p.reviewer_id] : approvers;
    const who = waitsOn === "Founders" ? (step === "final_review" ? reviewer : approvers) : waitsOn === "Speaker" ? speaker : waitsOn === "Editor" || waitsOn === "Designer" ? editor : owner;
    let next = doing.next;
    const said = p.decisions[0];
    if (step.startsWith("revise") && said?.decision === "changes") next = `Changes requested: ${said.note}`;
    if (step === "record") {
      if (p.retake) next = `Record it again: ${p.retake}`;
      else if (p.shoot && p.shoot.confirmed_for?.getTime() !== p.shoot.starts_at.getTime()) next = "Confirm the shoot time, then record it";
    }
    const shoot = step === "record" && p.shoot && !p.retake ? { due: istDay(p.shoot.starts_at), time: istTime(p.shoot.starts_at) } : {};
    tasks.push({
      ...base, ...(step === "ready" ? { due: day, time: p.time } : {}), ...shoot,
      key: `content:${p.id}:${step}:${step === "record" ? `${p.speaker_id}:${p.shoot?.starts_at.getTime() ?? 0}:${p.retake ? "again" : ""}` : (p.step === step ? p.step_at?.getTime() : 0) ?? 0}`,
      kind: doing.kind, stage: stepLabel(step), next, action: doing.action, approval: waitsOn === "Founders",
      href: PRODUCTION.has(step) ? `/admin/production/${p.id}` : `/admin/content/plan?item=${p.id}`,
      who, watchers: people.filter((x) => !who.includes(x)),
    });
  }
  for (const [campaign, n] of ideas) {
    tasks.push({
      key: `ideas:${campaign}`, kind: "idea", recordId: campaign, area: "CONTENT", title: `${n} ${n === 1 ? "idea" : "ideas"} to decide on`, context: campaignName.get(campaign) ?? "No campaign", stage: "Proposed", next: "Approve, change or reject each idea",
      due: null, priority: "normal", state: "assigned", blocked: "", href: "/admin/content/plan", action: "Decide", approval: true, who: approvers, watchers: [],
    });
  }
  return tasks;
}

async function itemTasks(active: Set<string>): Promise<Task[]> {
  const items = await db.workItem.findMany({
    // Follow-ups the content automations made repeat what the post already says.
    where: { completed_at: null, content_step: null },
    include: { lead: { select: { full_name: true, assigned_to_id: true } }, depends_on: { select: { title: true, completed_at: true } } },
  });
  return items.map((w) => {
    const held = w.depends_on && !w.depends_on.completed_at ? `Waiting for “${w.depends_on.title}” to be finished first` : "";
    const who = w.owner_id && active.has(w.owner_id) ? [w.owner_id] : [];
    return {
      key: `work:${w.id}`, kind: w.kind === "task" ? "task" : "request", recordId: w.id, area: w.area, title: w.title, context: w.lead?.full_name ?? "", stage: "", next: w.next_step, due: isoDay(w.due_on),
      priority: w.priority as Task["priority"], state: held ? "waiting" : w.state, blocked: held || (w.state === "blocked" ? w.blocked_reason : ""), href: `/admin/tasks/${w.id}`, action: "Open", approval: w.state === "in_review",
      who: w.state === "in_review" ? [w.created_by_id] : who, watchers: unique([w.created_by_id, ...w.collaborator_ids, ...(w.state === "in_review" ? who : [])]).filter((x) => !(w.state === "in_review" ? [w.created_by_id] : who).includes(x)), version: w.version,
    };
  });
}

async function leadTasks(active: Set<string>): Promise<Task[]> {
  const leads = await db.lead.findMany({
    where: { status: { notIn: ["CONVERTED", "LOST"] }, OR: [{ assigned_to_id: { not: null } }, { status: "NEW" }] },
    select: { id: true, full_name: true, email: true, mobile: true, status: true, assigned_to_id: true, _count: { select: { work_items: { where: { completed_at: null } } } } },
  });
  const paid = await moneyFor(leads.filter((l) => l.assigned_to_id));
  const tasks: Task[] = [];
  let waiting = 0;
  for (const l of leads) {
    if (!l.assigned_to_id || !active.has(l.assigned_to_id)) { waiting++; continue; }
    const settled = paid.get(l.id)?.some((m) => m.paid);
    if (!settled && l._count.work_items) continue;
    const next = settled ? "Payment verified. Finish the enrolment" : l.status === "NEW" ? "Make the first call" : "Set the next follow-up";
    tasks.push({
      key: `lead:${l.id}:${settled ? "paid" : l.status}:${l.assigned_to_id}`, kind: "lead", recordId: String(l.id), area: "LEADS", title: l.full_name, context: `MSC-${String(l.id).padStart(5, "0")}`, stage: settled ? "Paid" : l.status === "NEW" ? "New lead" : "No next step", next,
      due: null, priority: settled ? "high" : "normal", state: "assigned", blocked: "", href: `/admin/leads/${l.id}`, action: "Open", approval: false, who: [l.assigned_to_id], watchers: [],
    });
  }
  if (waiting) {
    tasks.push({ key: "leads:unassigned", kind: "triage", recordId: "", area: "LEADS", title: `${waiting} ${waiting === 1 ? "lead has" : "leads have"} no owner`, context: "Leads", stage: "Unassigned", next: "Give each one to someone in sales", due: null, priority: "high", state: "assigned", blocked: "", href: "/admin/leads?owner=none", action: "Assign", approval: false, who: [], watchers: [] });
  }
  return tasks;
}

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN")}`;
async function paymentTasks(staff: { id: string; role: StaffRole }[]): Promise<Task[]> {
  const cases = await db.paymentCase.findMany({ where: { state: { in: ["open", "refund_requested"] } } });
  const team = (role: StaffRole) => staff.filter((s) => s.role === role).map((s) => s.id);
  return cases.map((c) => {
    const refund = c.state === "refund_requested";
    return {
      key: `payment:${c.id}:${c.state}`, kind: refund ? "refund" : "payment", recordId: c.id, area: "INVOICES", title: `${rupees(c.amount_paise)} ${refund ? "refund requested" : "received with no matching order"}`, context: c.provider_payment_id, stage: refund ? "Refund" : "Unmatched payment",
      next: refund ? `Refund it in Razorpay, then record the reference. ${c.note}` : "Find what it was for and match it", due: null, priority: "high", state: "assigned", blocked: "", href: `/admin/finance?case=${c.id}`, action: refund ? "Decide" : "Match",
      approval: refund, who: refund ? team("ADMIN") : c.owner_id && staff.some((s) => s.id === c.owner_id) ? [c.owner_id] : team("ACCOUNTS"), watchers: refund ? unique([c.owner_id]) : [],
    };
  });
}

/** Every open task in the business. Callers must narrow it with one of the functions below. */
async function allTasks(now: Date) {
  const staff = await db.staffUser.findMany({ where: { is_active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, role: true, profile: true } });
  const active = new Set(staff.map((s) => s.id));
  const lists = await Promise.all([contentTasks(now, active), itemTasks(active), leadTasks(active), paymentTasks(staff)]);
  return { staff, tasks: lists.flat().sort(byUrgency) };
}

type Done = { key: string; title: string; what: string; at: Date; href: string };
/** What people finished in the last seven days, newest first, by person. */
async function recentlyDone(ids: string[], now: Date): Promise<Map<string, Done[]>> {
  const at = { gte: new Date(now.getTime() - 7 * DAY) }, who = { in: ids };
  const post = { select: { id: true, title: true } };
  const [items, takes, decisions] = await Promise.all([
    // An automation's follow-up closes with the hand-over or decision below, so counting it would count the work twice.
    db.workItem.findMany({ where: { completed_by_id: who, completed_at: at, state: { not: "cancelled" }, content_step: null } }),
    db.contentTake.findMany({ where: { actor_id: who, at, state: "used" }, include: { post } }),
    db.contentDecision.findMany({ where: { staff_id: who, at }, include: { post } }),
  ]);
  const all: (Done & { by: string })[] = [
    ...items.map((w) => ({ by: w.completed_by_id!, key: w.id, title: w.title, what: w.next_step, at: w.completed_at!, href: `/admin/tasks/${w.id}` })),
    ...takes.map((t) => ({ by: t.actor_id, key: t.id, title: t.post.title, what: t.kind === "raw" ? "Recording handed over" : "Final version sent", at: t.at, href: `/admin/production/${t.post.id}` })),
    ...decisions.map((d) => ({ by: d.staff_id, key: d.id, title: d.post.title, what: d.decision === "approved" ? `Approved the ${d.gate === "final" ? "final version" : d.gate}` : `Asked for changes to the ${d.gate === "final" ? "final version" : d.gate}`, at: d.at, href: `/admin/production/${d.post.id}` })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());
  return new Map(ids.map((id) => [id, all.filter((d) => d.by === id)]));
}

export async function myWork(actor: Actor, now = new Date()) {
  const today = istDay(now);
  const [{ staff, tasks }, done] = await Promise.all([allTasks(now), recentlyDone([actor.id], now)]);
  const mine = tasks.filter((t) => t.who.includes(actor.id));
  const doing = mine.filter((t) => !t.approval);
  const names = new Map(staff.map((s) => [s.id, s.name]));
  return {
    approvals: mine.filter((t) => t.approval),
    overdue: doing.filter((t) => t.due && t.due < today),
    today: doing.filter((t) => t.due === today),
    upcoming: doing.filter((t) => t.due && t.due > today),
    undated: doing.filter((t) => !t.due),
    waiting: tasks.filter((t) => t.watchers.includes(actor.id)).map((t) => ({ ...t, on: t.who.map((id) => names.get(id)!).join(", ") || "Nobody yet" })),
    done: done.get(actor.id) ?? [],
  };
}
export type MyWork = Awaited<ReturnType<typeof myWork>>;

/** What this person may see of other people's work: the areas their role opens, and only leads in their scope. */
async function visible(actor: Actor, tasks: Task[]) {
  const areas = new Set(areasFor(actor.role));
  const leads = new Set((await db.lead.findMany({ where: await leadWhere(actor), select: { id: true } })).map((l) => String(l.id)));
  const linked = new Map((await db.workItem.findMany({ where: { completed_at: null, lead_id: { not: null } }, select: { id: true, lead_id: true } })).map((w) => [w.id, String(w.lead_id)]));
  return tasks.filter((t) => {
    if (t.kind === "payment" || t.kind === "refund") return can(actor.role, Permission.PaymentsManage);
    if (!areas.has(t.area)) return false;
    const lead = t.kind === "lead" ? t.recordId : linked.get(t.recordId);
    return !lead || leads.has(lead);
  });
}

export async function teamWork(actor: Actor, now = new Date()) {
  const today = istDay(now);
  const [{ staff, tasks }, scope] = await Promise.all([allTasks(now), workScope(actor)]);
  const seen = await visible(actor, tasks);
  const inScope = (id: string) => scope.ids === null || scope.ids.includes(id);
  const members = staff.filter((s) => inScope(s.id));
  const done = await recentlyDone(members.map((s) => s.id), now);
  const people = members.map((s) => {
    const own = seen.filter((t) => t.who.includes(s.id));
    return {
      id: s.id, name: s.name, department: s.profile?.department || "No department", designation: s.profile?.designation ?? "", managerId: s.profile?.manager_id ?? null,
      tasks: own, open: own.length, overdue: own.filter((t) => t.due && t.due < today).length, today: own.filter((t) => t.due === today).length, blocked: own.filter((t) => t.blocked).length, approvals: own.filter((t) => t.approval).length,
      done: done.get(s.id)!.length, next: own.find((t) => t.due && t.due >= today) ?? null,
    };
  });
  const stages = new Map<string, { stage: string; n: number; late: number }>();
  for (const t of seen.filter((t) => t.area === "CONTENT" && t.stage && (scope.ids === null || t.who.some(inScope)))) {
    const s = stages.get(t.stage) ?? { stage: t.stage, n: 0, late: 0 };
    s.n++;
    if (t.due && t.due < today) s.late++;
    stages.set(t.stage, s);
  }
  return { level: scope.level, people, unassigned: scope.level === "own" ? [] : seen.filter((t) => !t.who.length), stages: [...stages.values()].sort((a, b) => b.late - a.late || b.n - a.n) };
}
export type TeamWork = Awaited<ReturnType<typeof teamWork>>;

/** Late by this many days, and the person's manager hears about it. */
const ESCALATE_AFTER = 2;
/** Overdue work this person answers for: their direct reports', or, for admins, anyone's without a manager. */
export async function escalations(actor: Actor, now = new Date()) {
  const limit = istDay(new Date(now.getTime() - ESCALATE_AFTER * DAY));
  const { staff, tasks } = await allTasks(now);
  const managers = new Map(staff.map((s) => [s.id, s.profile?.manager_id ?? null]));
  const answersFor = (id: string) => id !== actor.id && (managers.get(id) === actor.id || (!managers.get(id) && isAdmin(actor)));
  const late = (await visible(actor, tasks)).filter((t) => t.due && t.due <= limit && t.who.some(answersFor));
  return late.map((t) => ({ ...t, on: t.who.map((id) => staff.find((s) => s.id === id)!.name).join(", ") }));
}
