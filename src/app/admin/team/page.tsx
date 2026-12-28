import Link from "next/link";
import { getStaff } from "@/src/lib/auth";
import { istDay } from "@/src/modules/hub/work";
import { WORK_SCOPES } from "@/src/modules/workspace/people";
import { byUrgency, teamWork } from "@/src/modules/workspace/tasks";
import { Card, Due, Empty, TaskRow } from "../_work/ui";

export const dynamic = "force-dynamic";

/** Who is doing what, what nobody is doing, and where work piles up. */
export default async function TeamPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await getStaff();
  if (!me) return null;
  const sp = await searchParams;
  const { level, people, unassigned, stages } = await teamWork(me);
  if (level === "own") return <Empty title="You see your own work only">An admin can let you see your team’s work in Team access.</Empty>;
  const today = istDay();
  const departments = [...new Set(people.map((p) => p.department))].sort();
  const shown = people.filter((p) => !sp.department || p.department === sp.department).sort((a, b) => b.overdue - a.overdue || b.blocked - a.blocked || b.open - a.open || a.name.localeCompare(b.name));
  const all = [...new Map(shown.flatMap((p) => p.tasks).map((t) => [t.key, t])).values()].sort(byUrgency);
  const late = all.filter((t) => t.due && t.due < today), blocked = all.filter((t) => t.blocked);
  const most = Math.max(1, ...stages.map((s) => s.n));
  const names = (ids: string[]) => ids.map((id) => people.find((p) => p.id === id)?.name).filter(Boolean).join(", ");

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[1.75rem] font-semibold leading-tight text-brand-navy">{level === "org" ? "Everyone’s work" : level === "department" ? "My department" : "My team"}</h1>
          <p className="mt-1 text-sm text-muted">{all.length} open, {late.length} late, {blocked.length} blocked{unassigned.length > 0 && `, ${unassigned.length} with nobody on it`}. You see: {WORK_SCOPES[level].toLowerCase()}.</p>
        </div>
        {departments.length > 1 && (
          <nav aria-label="Department" className="flex flex-wrap gap-2">
            {["", ...departments].map((d) => <Link key={d} href={d ? `/admin/team?department=${encodeURIComponent(d)}` : "/admin/team"} aria-current={(sp.department ?? "") === d ? "true" : undefined} className={`inline-flex min-h-10 items-center rounded-pill border px-4 text-sm font-medium ${(sp.department ?? "") === d ? "border-brand-blue/30 bg-brand-pale text-brand-blue" : "border-brand-navy/15 hover:border-brand-blue"}`}>{d || "All"}</Link>)}
          </nav>
        )}
      </div>

      {unassigned.length > 0 && <Card title={<span className="text-warning">Nobody is on this <span className="font-normal text-muted">{unassigned.length}</span></span>}><ul className="mt-1">{unassigned.map((t) => <TaskRow key={t.key} task={t} today={today} />)}</ul></Card>}
      {blocked.length > 0 && <Card title={<span className="text-danger">Blocked <span className="font-normal text-muted">{blocked.length}</span></span>}><ul className="mt-1">{blocked.map((t) => <TaskRow key={t.key} task={t} today={today} on={names(t.who)} />)}</ul></Card>}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_280px]">
        <Card title="People">
          <div className="mt-1 hidden grid-cols-[minmax(0,1.2fr)_repeat(5,56px)_minmax(0,2fr)] gap-3 border-t border-brand-navy/10 px-4 py-2 text-xs text-muted md:grid">
            <span>Person</span><span className="text-right">Open</span><span className="text-right">Late</span><span className="text-right">Today</span><span className="text-right">Blocked</span><span className="text-right">Done, 7 d</span><span>Next deadline</span>
          </div>
          {shown.map((p) => (
            <details key={p.id} className="border-t border-brand-navy/10">
              <summary className="cursor-pointer list-none px-4 py-3 text-sm hover:bg-canvas [&::-webkit-details-marker]:hidden md:grid md:grid-cols-[minmax(0,1.2fr)_repeat(5,56px)_minmax(0,2fr)] md:items-center md:gap-3">
                <span className="block min-w-0"><span className="block font-semibold text-ink">{p.name}</span><span className="block text-xs text-muted">{p.designation || p.department}</span></span>
                {([["Open", p.open, ""], ["Late", p.overdue, "text-danger font-semibold"], ["Today", p.today, "text-warning font-semibold"], ["Blocked", p.blocked, "text-danger font-semibold"], ["Done", p.done, ""]] as const).map(([l, n, tone]) => (
                  <span key={l} className={`mr-3 inline-block tabular-nums md:mr-0 md:text-right ${n ? tone : "text-muted"}`}><span className="font-normal text-muted md:hidden">{l} </span>{n}</span>
                ))}
                <span className="mt-1 line-clamp-2 min-w-0 text-muted md:mt-0">{p.next ? <><Due task={p.next} today={today} /> {p.next.title}</> : "None"}</span>
              </summary>
              {p.tasks.length ? <ul className="border-t border-brand-navy/10 bg-canvas/50">{p.tasks.map((t) => <TaskRow key={t.key} task={t} today={today} />)}</ul> : <p className="px-4 pb-4 text-sm text-muted">Nothing open.</p>}
            </details>
          ))}
        </Card>
        <Card title="Where content is">
          <ul className="space-y-3 px-4 pb-4 pt-2 text-sm">
            {stages.map((s) => (
              <li key={s.stage}>
                <div className="flex justify-between gap-2"><span>{s.stage}</span><span className="tabular-nums text-muted">{s.late > 0 && <span className="mr-2 font-semibold text-danger">{s.late} late</span>}{s.n}</span></div>
                <div className="mt-1 h-2 overflow-hidden rounded-[3px] bg-brand-navy/5"><div className="h-full bg-brand-blue" style={{ width: `${(s.n / most) * 100}%` }} /></div>
              </li>
            ))}
            {!stages.length && <li className="text-muted">No content in production.</li>}
          </ul>
        </Card>
      </div>
    </div>
  );
}
