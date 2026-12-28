import Link from "next/link";
import { getStaff } from "@/src/lib/auth";
import { can, Permission } from "@/src/lib/permissions";
import { accessOf } from "@/src/modules/content/access";
import { istDay } from "@/src/modules/hub/work";
import { listNotices } from "@/src/modules/workspace/notices";
import { freshWork } from "@/src/modules/workspace/session";
import { addDays, at, Card, Empty, Group, longDay, quiet, Tabs, TaskRow } from "./_work/ui";

export const dynamic = "force-dynamic";

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Where everyone lands: what to do now, what they wait for, and what is coming. Only sections with something in them show. */
export default async function MyWorkPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await getStaff();
  if (!me) return null;
  const sp = await searchParams;
  const work = await freshWork(me);
  const [notices, access] = await Promise.all([listNotices(me.id, 5), accessOf(me)]);
  const today = istDay();
  const doing = [...work.overdue, ...work.today, ...work.upcoming, ...work.undated];
  const next = [...work.overdue, ...work.today][0] ?? work.approvals[0] ?? doing[0];
  const show = sp.show === "waiting" || sp.show === "done" ? sp.show : "todo";
  const day = /^\d{4}-\d{2}-\d{2}$/.test(sp.day ?? "") ? sp.day! : today;
  const agenda = [...work.approvals, ...doing, ...work.waiting].filter((t) => t.due === day).sort((a, b) => (a.time ?? "99").localeCompare(b.time ?? "99"));
  const hour = Number(new Date(Date.now() + 330 * 60_000).toISOString().slice(11, 13));
  const summary = [work.overdue.length && `${work.overdue.length} late`, work.today.length && `${work.today.length} due today`, work.approvals.length && `${count(work.approvals.length, "decision")} waiting for you`].filter(Boolean).join(", ");
  const link = (over: Record<string, string>) => `/admin?${new URLSearchParams({ ...(show !== "todo" ? { show } : {}), ...(day !== today ? { day } : {}), ...over })}`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[1.75rem] font-semibold leading-tight text-brand-navy">Good {hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening"}, {me.name.split(" ")[0]}</h1>
          <p className="mt-1 text-sm text-muted">{longDay(today)}. {summary ? `${summary}.` : "Nothing is late or due today."}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {access.rights.has("plan") && <Link href="/admin/content/plan" className={quiet}>Plan content</Link>}
          {can(me.role, Permission.WorkEdit) && <Link href="/admin/work?new=1" className={quiet}>Give someone a task</Link>}
        </div>
      </div>

      {next && (
        <section aria-label="Do this next" className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-msc-md bg-brand-navy px-5 py-4 text-white">
          <div className="min-w-0 flex-[1_1_260px]">
            <p className="text-sm text-brand-pale">Next: {next.next}</p>
            <p className="mt-0.5 break-words text-lg font-semibold">{next.title}</p>
          </div>
          <Link href={next.href} className="inline-flex min-h-11 items-center rounded-pill bg-white px-6 text-sm font-semibold text-brand-navy transition hover:bg-brand-pale">{next.action}</Link>
        </section>
      )}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-5">
          {work.approvals.length > 0 && (
            <Card title={<>Needs my approval <span className="font-normal text-muted">{work.approvals.length}</span></>}>
              <ul className="mt-1">{work.approvals.map((t) => <TaskRow key={t.key} task={t} today={today} />)}</ul>
            </Card>
          )}
          <Card title="My work">
            <Tabs label="My work" items={[
              { name: "To do", href: link({ show: "todo" }), on: show === "todo", n: doing.length },
              { name: "Waiting on others", href: link({ show: "waiting" }), on: show === "waiting", n: work.waiting.length },
              { name: "Done", href: link({ show: "done" }), on: show === "done", n: work.done.length },
            ]} />
            {show === "todo" && (
              <>
                <Group title="Overdue" n={work.overdue.length} tone="text-danger">{work.overdue.map((t) => <TaskRow key={t.key} task={t} today={today} />)}</Group>
                <Group title="Today" n={work.today.length}>{work.today.map((t) => <TaskRow key={t.key} task={t} today={today} />)}</Group>
                <Group title="Next" n={work.upcoming.length}>{work.upcoming.map((t) => <TaskRow key={t.key} task={t} today={today} />)}</Group>
                <Group title="No date" n={work.undated.length}>{work.undated.map((t) => <TaskRow key={t.key} task={t} today={today} />)}</Group>
                {!doing.length && <Empty title="You’re clear">New work shows here as soon as it reaches you.</Empty>}
              </>
            )}
            {show === "waiting" && (work.waiting.length ? <ul>{work.waiting.map((t) => <TaskRow key={t.key} task={t} today={today} on={t.on} />)}</ul> : <Empty title="You’re not waiting for anyone" />)}
            {show === "done" && (work.done.length ? (
              <ul>
                {work.done.map((d) => (
                  <li key={d.key} className="relative flex items-center justify-between gap-4 border-t border-brand-navy/10 px-4 py-3 first:border-t-0 hover:bg-canvas">
                    <span className="min-w-0"><Link href={d.href} className="block break-words text-sm font-semibold text-ink after:absolute after:inset-0">{d.title}</Link><span className="block text-sm text-muted">{d.what}</span></span>
                    <span className="shrink-0 text-sm text-muted">{at(d.at)}</span>
                  </li>
                ))}
              </ul>
            ) : <Empty title="Nothing finished in the last seven days" />)}
          </Card>
        </div>

        <div className="space-y-5">
          <Card title="Agenda" action={<span className="text-sm text-muted">{longDay(day)}</span>}>
            <div className="grid grid-cols-7 gap-1 border-b border-brand-navy/10 px-3 py-2">
              {Array.from({ length: 7 }, (_, i) => addDays(today, i)).map((d) => {
                const n = [...work.approvals, ...doing].filter((t) => t.due === d).length;
                return (
                  <Link key={d} scroll={false} href={link({ day: d })} aria-current={d === day ? "date" : undefined} aria-label={`${longDay(d)}, ${count(n, "item")}`} className={`flex min-h-12 flex-col items-center justify-center rounded-msc text-xs ${d === day ? "bg-brand-pale font-semibold text-brand-blue" : "text-muted hover:bg-canvas"}`}>
                    {longDay(d).slice(0, 3)}
                    <span className="text-sm">{Number(d.slice(8))}</span>
                    <span className={`h-1 w-1 rounded-full ${n ? "bg-brand-blue" : ""}`} />
                  </Link>
                );
              })}
            </div>
            <ul className="space-y-1.5 p-3">
              {agenda.map((t) => (
                <li key={t.key} className="relative grid grid-cols-[44px_minmax(0,1fr)] gap-2 text-sm">
                  <span className="pt-2 text-xs text-muted">{t.time ?? "All day"}</span>
                  <Link href={t.href} className="block rounded-msc border-l-[3px] border-brand-blue bg-brand-pale/70 px-3 py-2 hover:bg-brand-pale">
                    <span className="block break-words font-semibold text-brand-navy">{t.title}</span>
                    <span className="block text-ink/75">{"on" in t ? `${(t as { on: string }).on}: ${t.stage}` : t.stage || t.next}</span>
                  </Link>
                </li>
              ))}
              {!agenda.length && <li className="px-1 py-4 text-sm text-muted">Nothing on this day.</li>}
            </ul>
          </Card>
          <Card title="Updates" action={<Link href="/admin/notifications" className="text-sm font-medium text-brand-blue hover:underline">See all</Link>}>
            <ul className="mt-1">
              {notices.map((n) => (
                <li key={n.id} className="relative border-t border-brand-navy/10 px-4 py-3 text-sm first:border-t-0 hover:bg-canvas">
                  <Link href={n.href} className={`block break-words after:absolute after:inset-0 ${n.read_at ? "text-ink/75" : "font-semibold text-ink"}`}>{n.title}</Link>
                  <span className="block break-words text-muted">{n.body}</span>
                </li>
              ))}
              {!notices.length && <li className="px-4 py-4 text-sm text-muted">Nothing new.</li>}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}
