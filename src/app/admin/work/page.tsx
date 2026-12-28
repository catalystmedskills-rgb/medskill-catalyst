import Link from "next/link";
import { getStaff } from "@/src/lib/auth";
import { can, Permission } from "@/src/lib/permissions";
import { areasFor, moduleForArea } from "@/src/modules/hub/modules";
import { assignableStaff, getWork, INBOX_VIEWS, inboxFiltersSchema, istDay, listWork, type InboxView } from "@/src/modules/hub/work";
import { HubIcon } from "../hub-icon";
import { formatDate } from "../ui";
import { setDoneAction } from "./actions";
import { formatDay } from "./format";
import { WorkForm } from "./work-form";

export const dynamic = "force-dynamic";

const VIEW_LABELS: Record<InboxView, string> = {
  open: "Open",
  today: "Today",
  overdue: "Overdue",
  upcoming: "Upcoming",
  unassigned: "Unassigned",
  mine: "Mine",
  completed: "Completed",
  all: "All",
};

const control = "min-h-10 rounded-msc border border-brand-navy/15 bg-surface px-3 text-sm outline-none focus:border-brand-blue";

export default async function WorkInboxPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const me = await getStaff();
  if (!me) return null;
  const raw = await searchParams;
  const one = (k: string) => (typeof raw[k] === "string" && raw[k] ? (raw[k] as string) : undefined);
  const filters = inboxFiltersSchema.parse({ view: one("view"), area: one("area"), owner: one("owner"), q: one("q"), page: one("page") ?? 1 });

  const areas = areasFor(me.role);
  const canEdit = can(me.role, Permission.WorkEdit);
  const [{ items, total, page, pages }, owners] = await Promise.all([listWork(me, filters), assignableStaff()]);
  const selectedId = one("item");
  const selected = selectedId ? await getWork(me, selectedId) : null;
  const creating = canEdit && one("new") !== undefined;
  const panel = creating || !!selectedId;
  const today = istDay();

  const url = (over: Record<string, string | number | undefined> = {}, base = "/admin/work") => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...filters, page, ...over })) {
      if (v !== undefined && v !== "" && !(k === "page" && v === 1) && !(k === "view" && v === "open")) p.set(k, String(v));
    }
    const s = p.toString();
    return s ? `${base}?${s}` : base;
  };
  const areaOptions = areas.map((a) => ({ value: a, label: moduleForArea(a).name }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-semibold text-brand-navy">Work inbox</h1>
          <p className="mt-1 text-sm text-muted">Follow-ups across every area you can open. Today is {formatDay(today)} in India.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {can(me.role, Permission.WorkExport) && total > 0 && (
            <a href={url({ page: undefined }, "/api/admin/work/export")} className={`${control} inline-flex items-center font-medium hover:border-brand-blue`}>Export CSV</a>
          )}
          {canEdit && (
            <Link href={url({ new: 1 })} className="inline-flex min-h-10 items-center rounded-pill bg-brand-blue px-5 text-sm font-semibold text-white transition hover:bg-emerald-dark">
              Add follow-up
            </Link>
          )}
        </div>
      </div>

      {one("error") && <p role="alert" className="rounded-msc border border-danger/30 bg-red-50 px-4 py-3 text-sm text-danger">{one("error")}</p>}

      <form method="GET" className="flex flex-wrap gap-2">
        {filters.view !== "open" && <input type="hidden" name="view" value={filters.view} />}
        <input type="search" name="q" defaultValue={filters.q ?? ""} placeholder="Search name, next step or owner" aria-label="Search follow-ups" className={`${control} min-w-0 flex-[2_1_220px]`} />
        <select name="area" defaultValue={filters.area ?? ""} aria-label="Area" className={`${control} flex-[1_1_130px]`}>
          <option value="">All areas</option>
          {areaOptions.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
        </select>
        <select name="owner" defaultValue={filters.owner ?? ""} aria-label="Owner" className={`${control} flex-[1_1_130px]`}>
          <option value="">All owners</option>
          {owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
        <button className={`${control} font-semibold text-brand-blue`}>Filter</button>
        {(filters.q || filters.area || filters.owner) && (
          <Link href={url({ q: undefined, area: undefined, owner: undefined, page: 1 })} className="inline-flex min-h-10 items-center px-2 text-sm text-muted hover:underline">Clear</Link>
        )}
      </form>

      <nav aria-label="Show" className="flex flex-wrap gap-2">
        {INBOX_VIEWS.map((v) => (
          <Link
            key={v}
            href={url({ view: v, page: 1 })}
            aria-current={v === filters.view ? "true" : undefined}
            className={`rounded-pill border px-3.5 py-1.5 text-sm font-medium ${v === filters.view ? "border-brand-blue/30 bg-brand-pale text-brand-blue" : "border-brand-navy/15 text-ink/80 hover:border-brand-blue"}`}
          >
            {VIEW_LABELS[v]}
          </Link>
        ))}
      </nav>

      <div className={panel ? "grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_400px]" : ""}>
        <div className={`min-w-0 ${panel ? "order-2 xl:order-1" : ""}`}>
          <p className="pb-2 text-xs text-muted">
            {total} {total === 1 ? "follow-up" : "follow-ups"}{total > 1 && (filters.view === "completed" ? ", most recently completed first" : ", earliest deadline first")}
          </p>
          <ul className="border-t border-brand-navy/10">
            {items.map((w) => {
              const m = moduleForArea(w.area);
              const due = w.due_on.toISOString().slice(0, 10);
              const late = !w.completed_at && due < today;
              return (
                <li key={w.id}>
                  <Link
                    href={url({ item: w.id })}
                    aria-current={w.id === selectedId ? "true" : undefined}
                    className={`grid grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-b border-brand-navy/10 px-1 py-3.5 transition hover:bg-canvas sm:grid-cols-[32px_minmax(0,1fr)_130px_130px] ${w.id === selectedId ? "bg-brand-pale/60" : ""}`}
                  >
                    <span className="grid h-8 w-8 place-items-center rounded-msc" style={{ background: m.tone.bg, color: m.tone.fg }}><HubIcon path={m.icon} /></span>
                    <span className="min-w-0">
                      <span className="block break-words text-sm font-semibold text-ink">{w.title}</span>
                      <span className="block break-words text-xs text-muted">{m.name} · {w.next_step}</span>
                    </span>
                    <span className="hidden text-sm text-muted sm:block">{w.owner?.name ?? "Unassigned"}</span>
                    <span className={`text-right text-sm ${late ? "font-semibold text-danger" : "text-muted"}`}>
                      {w.completed_at ? "Done" : late ? "Overdue" : due === today ? "Today" : formatDay(due)}
                      {late && <span className="block text-xs font-normal">{formatDay(due)}</span>}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          {items.length === 0 && (
            <div className="py-12 text-center">
              <p className="font-semibold text-brand-navy">Nothing here</p>
              <p className="mt-1 text-sm text-muted">
                {filters.q || filters.area || filters.owner || filters.view !== "open"
                  ? "No follow-ups match. Try another view or clear the filters."
                  : canEdit
                    ? "Add a follow-up with an owner, a next step and a due date, and it will show here until it is done."
                    : "Open follow-ups will show here."}
              </p>
            </div>
          )}
          {pages > 1 && (
            <div className="flex items-center justify-between pt-4 text-sm text-muted">
              <span>Page {page} of {pages}</span>
              <span className="flex gap-4">
                {page > 1 && <Link href={url({ page: page - 1 })} className="font-medium text-brand-blue">Previous</Link>}
                {page < pages && <Link href={url({ page: page + 1 })} className="font-medium text-brand-blue">Next</Link>}
              </span>
            </div>
          )}
        </div>

        {panel && (
          <section aria-label={creating ? "New follow-up" : "Follow-up details"} className="order-1 rounded-msc-md border border-brand-navy/10 p-5 xl:sticky xl:top-6 xl:order-2">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-brand-navy">{creating ? "New follow-up" : "Follow-up"}</h2>
              <Link href={url()} className="text-sm font-medium text-muted hover:underline">Close</Link>
            </div>
            {creating ? (
              <WorkForm
                key="new"
                areas={areaOptions}
                owners={owners}
                back={url()}
                initial={{ area: filters.area && areas.includes(filters.area) ? filters.area : areas[0], title: "", nextStep: "", dueOn: today, ownerId: "", notes: "" }}
              />
            ) : selected ? (
              <>
                {selected.content_post_id && (
                  <p className="mb-3 text-sm"><Link href={`/admin/content/plan?item=${selected.content_post_id}`} className="font-semibold text-brand-blue hover:underline">Open the content</Link></p>
                )}
                {selected.lead_id !== null && (
                  <p className="mb-3 text-sm"><Link href={`/admin/leads/${selected.lead_id}`} className="font-semibold text-brand-blue hover:underline">Open the lead</Link></p>
                )}
                <WorkForm
                  key={`${selected.id}-${selected.version}`}
                  id={selected.id}
                  version={selected.version}
                  areas={selected.lead_id !== null ? [{ value: "LEADS", label: "Leads" }] : areaOptions}
                  owners={owners}
                  currentOwner={selected.owner}
                  back={url()}
                  readOnly={!canEdit}
                  initial={{
                    area: selected.area,
                    title: selected.title,
                    nextStep: selected.next_step,
                    dueOn: selected.due_on.toISOString().slice(0, 10),
                    ownerId: selected.owner?.id ?? "",
                    notes: selected.notes ?? "",
                  }}
                />
                {canEdit && (
                  <form action={setDoneAction} className="mt-3">
                    <input type="hidden" name="id" value={selected.id} />
                    <input type="hidden" name="done" value={selected.completed_at ? "false" : "true"} />
                    <input type="hidden" name="back" value={url()} />
                    <button className="min-h-10 rounded-pill border border-brand-navy/15 px-5 text-sm font-semibold text-brand-navy transition hover:border-brand-blue">
                      {selected.completed_at ? "Reopen" : "Mark done"}
                    </button>
                  </form>
                )}
                <p className="mt-4 text-xs text-muted">
                  Added by {selected.created_by.name}, {formatDate(selected.created_at)}
                  {selected.completed_at && <><br />Completed{selected.completed_by ? ` by ${selected.completed_by.name}` : ""}, {formatDate(selected.completed_at)}</>}
                </p>
              </>
            ) : (
              <p className="text-sm text-muted">This follow-up doesn’t exist, or your role can’t open it.</p>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
