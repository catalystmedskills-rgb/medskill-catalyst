import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/src/lib/db";
import { getStaff } from "@/src/lib/auth";
import { can, Permission } from "@/src/lib/permissions";
import { moduleForArea } from "@/src/modules/hub/modules";
import { istDay } from "@/src/modules/hub/work";
import { isoDay } from "@/src/modules/content/store";
import { findWork, STATES, type WorkState } from "@/src/modules/workspace/work";
import { OpForm } from "../../_work/op-form";
import { at, Card, Due, Priority, quiet } from "../../_work/ui";

export const dynamic = "force-dynamic";

export default async function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await getStaff();
  if (!me) return null;
  const w = await findWork(me, (await params).id);
  if (!w) notFound();
  const [staff, others, log] = await Promise.all([
    db.staffUser.findMany({ select: { id: true, name: true, is_active: true }, orderBy: { name: "asc" } }),
    db.workItem.findMany({ where: { completed_at: null, id: { not: w.id }, content_step: null, OR: [{ owner_id: me.id }, { created_by_id: me.id }] }, select: { id: true, title: true }, orderBy: { due_on: "asc" }, take: 50 }),
    db.auditLog.findMany({ where: { entity_type: "work_item", entity_id: w.id }, orderBy: { created_at: "desc" }, take: 20 }),
  ]);
  const canAct = [w.owner_id, w.created_by_id, ...w.collaborator_ids].includes(me.id) || can(me.role, Permission.WorkEdit);
  const open = !w.completed_at;
  const waitsFor = w.depends_on && !w.depends_on.completed_at ? w.depends_on : null;
  const state = open ? (waitsFor ? "waiting" : (w.state as WorkState)) : w.state === "cancelled" ? "cancelled" : "completed";
  const on = { id: w.id, version: w.version };
  const to = (s: WorkState) => ({ op: "work.move", ...on, to: s });
  const helpers = staff.filter((s) => w.collaborator_ids.includes(s.id));
  const related = w.content_post_id ? { href: `/admin/production/${w.content_post_id}`, name: "Open the content" } : w.lead_id !== null ? { href: `/admin/leads/${w.lead_id}`, name: "Open the lead" } : null;

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <Link href="/admin" className="text-sm text-muted hover:underline">My work</Link>
        <div className="mt-1.5 flex flex-wrap items-start justify-between gap-3">
          <h1 className="min-w-0 break-words text-xl font-semibold text-brand-navy sm:text-2xl">{w.title}</h1>
          <span className="flex flex-wrap gap-2">{related && <Link href={related.href} className={quiet}>{related.name}</Link>}{can(me.role, Permission.WorkEdit) && <Link href={`/admin/work?view=all&item=${w.id}`} className={quiet}>Edit or reassign</Link>}</span>
        </div>
      </div>

      {waitsFor && <p className="rounded-msc bg-amber-50 px-4 py-3 text-sm">Waiting for <Link href={`/admin/tasks/${waitsFor.id}`} className="font-semibold text-brand-blue">{waitsFor.title}</Link> to be finished first.</p>}
      {open && w.blocked_reason && <p className={`rounded-msc px-4 py-3 text-sm ${w.state === "blocked" ? "bg-red-50 text-danger" : "bg-amber-50"}`}><strong>{STATES[w.state as WorkState]}:</strong> {w.blocked_reason}</p>}

      <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_280px]">
        <div className="space-y-5">
          <section className="rounded-msc-md border border-brand-navy/10 p-5">
            <p className="text-sm text-muted">Next step</p>
            <p className="mt-0.5 break-words text-base font-semibold text-ink">{w.next_step}</p>
            {w.notes && <p className="mt-3 whitespace-pre-wrap break-words text-sm text-ink/80">{w.notes}</p>}
            {canAct && (
              <div className="mt-5 flex flex-wrap items-start gap-2">
                {open ? (
                  <>
                    {w.state === "in_review" ? (
                      me.id === w.created_by_id || can(me.role, Permission.WorkEdit) ? <><OpForm tone="primary" label="Accept and finish" body={to("completed")} /><OpForm label="Send back" body={to("in_progress")} fields={[{ name: "reason", label: "What is missing?", type: "textarea", required: true }]} /></> : <p className="text-sm text-muted">{w.created_by.name} is checking this.</p>
                    ) : (
                      <>
                        {w.state === "in_progress" || w.owner_id !== me.id ? <OpForm tone="primary" label="Finish" body={to("completed")} /> : <OpForm tone="primary" label={w.state === "assigned" ? "Start" : "Carry on"} body={to("in_progress")} />}
                        {w.owner_id === me.id && w.state !== "in_progress" && <OpForm label="Finish" body={to("completed")} />}
                        {w.created_by_id !== me.id && <OpForm label="Send for checking" body={to("in_review")} />}
                        {w.state !== "blocked" && <OpForm label="I’m blocked" submit="Tell them" body={to("blocked")} fields={[{ name: "reason", label: "What is stopping you?", type: "textarea", required: true }]} />}
                        {w.state !== "waiting" && <OpForm label="Waiting on someone" submit="Save" body={to("waiting")} fields={[{ name: "reason", label: "What are you waiting for?", required: true }]} />}
                      </>
                    )}
                    {(w.created_by_id === me.id || can(me.role, Permission.WorkEdit)) && <OpForm label="Cancel task" tone="danger" submit="Cancel task" body={to("cancelled")} fields={[{ name: "reason", label: "Why (optional)" }]} />}
                  </>
                ) : <OpForm label="Reopen" body={to("assigned")} />}
              </div>
            )}
          </section>
          <Card title="Comments">
            <ul>
              {w.comments.map((c) => (
                <li key={c.id} className="border-t border-brand-navy/10 px-4 py-3 text-sm first:border-t-0">
                  <span className="font-semibold">{c.staff.name}</span> <span className="text-xs text-muted">{at(c.at)}</span>
                  <p className="mt-0.5 whitespace-pre-wrap break-words">{c.text}</p>
                  {c.link && <a href={c.link} target="_blank" rel="noopener noreferrer" className="break-all font-medium text-brand-blue hover:underline">{c.link}</a>}
                </li>
              ))}
              {!w.comments.length && <li className="px-4 py-3 text-sm text-muted">No comments yet.</li>}
            </ul>
            <div className="border-t border-brand-navy/10 p-3"><OpForm label="Add a comment or a link to your work" submit="Post" body={{ op: "work.comment", id: w.id }} fields={[{ name: "text", label: "Comment", type: "textarea", required: true }, { name: "link", label: "Link to a file or result (optional)", hint: "https:// only" }]} /></div>
          </Card>
        </div>
        <div className="space-y-5">
          <section className="rounded-msc-md border border-brand-navy/10 p-4">
            <dl className="space-y-3 text-sm">
              {([["Status", STATES[state]], ["Due", <Due key="d" task={{ due: isoDay(w.due_on) }} today={istDay()} />], ["Owner", w.owner?.name ?? "Nobody yet"], ["Asked by", w.created_by.name], ["Helping", helpers.map((h) => h.name).join(", ") || "Nobody"], ["Area", moduleForArea(w.area).name], ["Priority", <span key="p" className="inline-flex items-center gap-1.5 capitalize">{w.priority}<Priority level={w.priority as "normal"} /></span>]] as [string, React.ReactNode][]).map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-muted">{k}</dt><dd className="text-right font-medium">{v}</dd></div>)}
            </dl>
            {open && ([w.owner_id, w.created_by_id].includes(me.id) || can(me.role, Permission.WorkEdit)) && (
              <div className="mt-4"><OpForm label="Priority and helpers" submit="Save" body={{ op: "work.details", ...on }} fields={[
                { name: "priority", label: "Priority", type: "select", required: true, value: w.priority, options: ["low", "normal", "high", "urgent"].map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1) })) },
                { name: "helpers", label: "Helping", type: "many", value: w.collaborator_ids, options: staff.filter((s) => s.is_active && s.id !== w.owner_id).map((s) => ({ value: s.id, label: s.name })) },
                { name: "dependsOn", label: "Has to wait for", type: "select", value: w.depends_on_id ?? "", options: [...(w.depends_on ? [{ value: w.depends_on.id, label: w.depends_on.title }] : []), ...others.filter((o) => o.id !== w.depends_on_id).map((o) => ({ value: o.id, label: o.title }))] },
              ]} /></div>
            )}
          </section>
          <section className="rounded-msc-md border border-brand-navy/10 p-4 text-sm">
            <h2 className="text-base font-semibold text-brand-navy">History</h2>
            <ul className="mt-2 space-y-2">
              {log.map((l) => <li key={String(l.id)}><span className="block">{{ create: "Created", update: "Changed", details: "Priority or helpers changed", complete: "Finished", reopen: "Reopened" }[l.action.slice(5)] ?? STATES[l.action.slice(5) as WorkState] ?? l.action}</span><span className="text-xs text-muted">{staff.find((s) => s.id === l.actor_id)?.name ?? "Automatic"}, {at(l.created_at)}</span></li>)}
              {!log.length && <li className="text-muted">{w.created_by.name} asked for this, {at(w.created_at)}</li>}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
