import Link from "next/link";
import { getStaff } from "@/src/lib/auth";
import { can, Permission } from "@/src/lib/permissions";
import { HUB_MODULES, modulesFor, moduleForArea } from "@/src/modules/hub/modules";
import { attentionSignals } from "@/src/modules/hub/signals";
import { inboxFiltersSchema, istDay, listWork, workCounts } from "@/src/modules/hub/work";
import { figures } from "@/src/modules/workspace/overview";
import { HubIcon, ICONS } from "../hub-icon";
import { formatDay } from "../work/format";

export const dynamic = "force-dynamic";

export default async function BusinessPage() {
  // Layouts aren't a reliable boundary in the App Router, so the page gates itself.
  const me = await getStaff();
  if (!me) return null;
  const [counts, signals, next] = await Promise.all([
    workCounts(me),
    attentionSignals(me),
    listWork(me, inboxFiltersSchema.parse({ view: "open" })),
  ]);
  const numbers = await figures(me);
  const today = istDay();
  const pulse = [
    { label: "Overdue", view: "overdue", n: counts.overdue, dot: "#B42318" },
    { label: "Due today", view: "today", n: counts.today, dot: "#B45309" },
    { label: "Upcoming", view: "upcoming", n: counts.upcoming, dot: "#00589E" },
    { label: "Unassigned", view: "unassigned", n: counts.unassigned, dot: "#5A6B7B" },
  ];

  return (
    <div className="space-y-9">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-semibold text-brand-navy">Business</h1>
          <p className="mt-1 text-sm text-muted">{formatDay(today)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/work" className="inline-flex min-h-10 items-center rounded-pill border border-brand-navy/15 px-5 text-sm font-semibold text-brand-navy transition hover:border-brand-blue">Work inbox</Link>
          {can(me.role, Permission.WorkEdit) && (
            <Link href="/admin/work?new=1" className="inline-flex min-h-10 items-center rounded-pill bg-brand-blue px-5 text-sm font-semibold text-white transition hover:bg-emerald-dark">Add follow-up</Link>
          )}
        </div>
      </div>

      <section aria-label="The business this week" className="grid grid-cols-2 gap-px overflow-hidden rounded-msc-md border border-brand-navy/10 bg-brand-navy/10 lg:grid-cols-3">
        {numbers.map((f) => (
          <Link key={f.label} href={f.href} className="bg-surface px-4 py-4 transition hover:bg-canvas">
            <span className="block text-sm font-medium text-muted">{f.label}</span>
            <span className={`mt-1 block text-2xl font-semibold ${f.warn ? "text-warning" : "text-brand-navy"}`}>{f.value}</span>
            <span className="mt-0.5 block text-xs text-muted">{f.hint}</span>
          </Link>
        ))}
      </section>

      <section aria-label="Follow-up deadlines" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {pulse.map((p) => (
          <Link key={p.view} href={`/admin/work?view=${p.view}`} className="flex items-center justify-between rounded-msc-md border border-brand-navy/10 px-4 py-4 transition hover:border-brand-blue">
            <span>
              <span className="flex items-center gap-2 text-sm font-medium text-muted">
                <span className="h-2.5 w-2.5 rounded-[4px]" style={{ background: p.dot }} />
                {p.label}
              </span>
              <span className="mt-1 block text-3xl font-semibold text-brand-navy">{p.n}</span>
            </span>
            <HubIcon path={ICONS.arrow} className="hidden h-4 w-4 text-muted sm:block" />
          </Link>
        ))}
      </section>

      <section aria-label="Areas" className="grid gap-px overflow-hidden rounded-msc-md border border-brand-navy/10 bg-brand-navy/10 sm:grid-cols-2 xl:grid-cols-4">
        {modulesFor(me.role).map((m) => {
          const cls = "flex items-center gap-3 bg-surface px-4 py-5 transition hover:bg-canvas";
          const body = (
            <>
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-msc" style={{ background: m.tone.bg, color: m.tone.fg }}><HubIcon path={m.icon} /></span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-ink">{m.name}{m.external && " ↗"}</span>
                <span className="block text-xs text-muted">{m.hint}</span>
              </span>
            </>
          );
          if (m.external) return <a key={m.name} href={m.href} target="_blank" rel="noopener noreferrer" className={cls}>{body}</a>;
          if (m.href === "/admin-legacy") return <a key={m.name} href={m.href} className={cls}>{body}</a>;
          return <Link key={m.name} href={m.href} className={cls}>{body}</Link>;
        })}
      </section>

      <div className="grid gap-10 xl:grid-cols-2">
        <section>
          <h2 className="text-lg font-semibold text-brand-navy">Needs attention</h2>
          <ul className="mt-3 border-t border-brand-navy/10">
            {signals.map((s) => {
              const m = HUB_MODULES.find((x) => x.name === s.module)!;
              const cls = "flex items-center gap-3 border-b border-brand-navy/10 px-1 py-3.5 transition hover:bg-canvas";
              const body = (
                <>
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-msc" style={{ background: m.tone.bg, color: m.tone.fg }}><HubIcon path={m.icon} /></span>
                  <span className="min-w-0 flex-1 text-sm font-medium text-ink">{s.label}</span>
                  <span className="text-lg font-semibold text-brand-navy">{s.count}</span>
                </>
              );
              return <li key={s.label}>{s.href === "/admin-legacy" ? <a href={s.href} className={cls}>{body}</a> : <Link href={s.href} className={cls}>{body}</Link>}</li>;
            })}
            {signals.length === 0 && <li className="py-5 text-sm text-muted">Nothing is waiting in the areas you can open.</li>}
          </ul>
        </section>
        <section>
          <h2 className="text-lg font-semibold text-brand-navy">Next follow-ups</h2>
          <ul className="mt-3 border-t border-brand-navy/10">
            {next.items.slice(0, 6).map((w) => {
              const due = w.due_on.toISOString().slice(0, 10);
              return (
                <li key={w.id}>
                  <Link href={`/admin/work?item=${w.id}`} className="flex items-center gap-3 border-b border-brand-navy/10 px-1 py-3.5 transition hover:bg-canvas">
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-sm font-semibold text-ink">{w.title}</span>
                      <span className="block break-words text-xs text-muted">{moduleForArea(w.area).name} · {w.next_step} · {w.owner?.name ?? "Unassigned"}</span>
                    </span>
                    <span className={`shrink-0 text-sm ${due < today ? "font-semibold text-danger" : "text-muted"}`}>{due < today ? "Overdue" : due === today ? "Today" : formatDay(due)}</span>
                  </Link>
                </li>
              );
            })}
            {next.total === 0 && <li className="py-5 text-sm text-muted">No open follow-ups yet.</li>}
          </ul>
        </section>
      </div>
    </div>
  );
}
