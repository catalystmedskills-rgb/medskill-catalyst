"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { VIEWS, type View } from "../content-nav";
import { Teleprompter } from "./dialogs";
import { exportCsv, exportPage } from "./export";
import { FilterBar, Popover, Select } from "./filters";
import { ItemDialog } from "./item-dialog";
import { activeFilters, dateText, GROUPS, load, matches, niceDay, NO_FILTERS, perform, PlanContext, waitsOnMe, type Ctx, type Filters, type Group, type State } from "./lib";
import { BulkBar, Planning, Present, type Layout } from "./planning";
import { Automations, inView, Production, Results, Setup, Shoots } from "./sections";

type Prefs = { filters: Filters; layout: Layout; group: Group; mine: boolean };
const PREFS: Prefs = { filters: NO_FILTERS, layout: "board", group: "week", mine: false };
const KEY = "msc-content-plan";
const LAYOUTS: Record<Layout, string> = { board: "Board", gallery: "Gallery", list: "List", month: "Month" };

export function Workspace({ initial }: { initial: State }) {
  const params = useSearchParams();
  const asked = params?.get("view") ?? "plan";
  const view: View = asked in VIEWS ? (asked as View) : "plan";
  const linked = params?.get("item") ?? null;

  const [s, setState] = useState(initial);
  const [prefs, setPrefs] = useState<Prefs>(PREFS);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ text: string; bad: boolean } | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [shown, setShown] = useState<{ id: string | null; day?: string } | null>(null);
  const [prompter, setPrompter] = useState<string | null>(null);
  const [presenting, setPresenting] = useState(false);
  const running = useRef(false);

  // Filters stay as they were between views and visits, on this device only.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "null");
      if (saved) setPrefs({ ...PREFS, ...saved, filters: { ...NO_FILTERS, ...saved.filters } });
    } catch { /* storage blocked or damaged: start fresh */ }
  }, []);
  const setPref = (p: Partial<Prefs>) => {
    const next = { ...prefs, ...p };
    setPrefs(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* still works for this visit */ }
  };
  useEffect(() => { if (linked) setShown({ id: linked }); }, [linked]);
  useEffect(() => {
    if (!toast || toast.bad) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  // Pick up other people's changes when someone comes back to the tab, and every minute while it is visible.
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible" && !running.current) load().then((n) => { if (!running.current) setState(n); }, () => {}); };
    const timer = setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, []);

  const say = useCallback((text: string, bad = false) => setToast(text ? { text, bad } : null), []);
  const act: Ctx["act"] = async (op, done) => {
    if (running.current) return null;
    running.current = true;
    setBusy(true);
    try {
      const next = await perform(op);
      setState(next);
      say(done ?? "");
      return next;
    } catch (e) {
      say((e as Error).message, true);
      load().then(setState, () => {});
      return null;
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  const ctx: Ctx = { s, busy, act, say, can: (...any) => any.some((r) => s.me.rights.includes(r)), open: (id) => setShown({ id }), prompt: setPrompter };

  const { filters: f, layout, group, mine } = prefs;
  const waiting = useMemo(() => s.items.filter((p) => inView(view, p) && waitsOnMe(p, s)).length, [s, view]);
  // Parked and rejected ideas stay out of the way until someone looks for them.
  const pool = useMemo(() => s.items.filter((p) => inView(view, p) && (f.step || f.q || !["backlog", "rejected"].includes(p.step))), [s, view, f.step, f.q]);
  const items = useMemo(() => pool.filter((p) => matches(p, f) && (!mine || waitsOnMe(p, s))), [pool, f, mine, s]);
  const chosen = items.filter((p) => picked.has(p.id));
  const parked = view === "plan" ? s.items.length - pool.length : 0;
  const campaign = s.campaigns.find((c) => c.id === f.campaign) ?? s.campaigns[0];
  const scope = activeFilters(f) || mine ? `Filtered: ${[mine && "needs me", dateText(f) !== "Any date" && dateText(f), f.platform, f.format, f.speaker && (s.speakers.find((x) => x.id === f.speaker)?.name ?? "no speaker"), f.q && `“${f.q}”`].filter(Boolean).join(", ") || "some items"}` : "Everything in the plan";

  const at = shown?.id ? items.findIndex((p) => p.id === shown.id) : -1;
  const known = !shown?.id || s.items.some((p) => p.id === shown.id);
  const reading = prompter ? s.items.find((p) => p.id === prompter) : null;
  const listView = view === "plan" || view === "shoots" || view === "production" || view === "results";

  return (
    <PlanContext.Provider value={ctx}>
      <div className="head">
        <h1>{VIEWS[view]}</h1>
        {view === "plan" && campaign && <small>{campaign.name}{campaign.event_starts && `, workshop ${niceDay(campaign.event_starts, { day: "numeric" })}–${niceDay(campaign.event_ends ?? campaign.event_starts)}`}</small>}
        {listView && (
          <div className="push row">
            {view === "plan" && <button type="button" disabled={!items.length} onClick={() => setPresenting(true)}>Present</button>}
            <Popover title="Export" label="Export">
              {(close) => (
                <div className="menu">
                  <button type="button" onClick={() => { exportPage(items, s, campaign?.name ?? "Content plan", scope); close(); }}>Page to share, {items.length} items</button>
                  <button type="button" onClick={() => { exportCsv(items, s); close(); }}>Spreadsheet, {items.length} items</button>
                </div>
              )}
            </Popover>
            {view === "plan" && ctx.can("plan") && <button type="button" className="cta" onClick={() => setShown({ id: null })}>New idea</button>}
          </div>
        )}
      </div>
      {listView && (
        <FilterBar f={f} set={(filters) => setPref({ filters })} count={items.length} total={pool.length}>
          <button type="button" className={mine ? "on" : ""} aria-pressed={mine} onClick={() => setPref({ mine: !mine })}>Needs me{waiting ? ` (${waiting})` : ""}</button>
          {view === "plan" && (
            <>
              {(layout === "board" || layout === "list") && <Select label="Group by" value={group} onChange={(v) => setPref({ group: v as Group })} options={Object.entries(GROUPS).map(([k, t]) => [k, `By ${t.toLowerCase()}`])} />}
              <div className="seg" role="group" aria-label="Layout">{(Object.keys(LAYOUTS) as Layout[]).map((k) => <button key={k} type="button" aria-pressed={layout === k} onClick={() => setPref({ layout: k })}>{LAYOUTS[k]}</button>)}</div>
            </>
          )}
        </FilterBar>
      )}
      {view === "plan" && <Planning items={items} layout={layout} group={group} onNew={(day) => setShown({ id: null, day })} pick={{ picked, toggle: (ids, on) => { const n = new Set(picked); ids.forEach((id) => (on ? n.add(id) : n.delete(id))); setPicked(n); } }} />}
      {view === "plan" && parked > 0 && <p className="mut parked">{parked} parked or rejected. Find them with the step filter.</p>}
      {view === "shoots" && <Shoots items={items} />}
      {view === "production" && <Production items={items} />}
      {view === "automations" && <Automations />}
      {view === "results" && <Results items={items} />}
      {view === "setup" && <Setup />}

      {view === "plan" && chosen.length > 0 && <BulkBar items={chosen} clear={() => setPicked(new Set())} />}
      {shown && known && (
        <ItemDialog
          key={shown.id ?? "new"} id={shown.id} day={shown.day} onClose={() => setShown(null)}
          step={at >= 0 ? { at: `${at + 1} of ${items.length}`, back: at > 0 ? () => setShown({ id: items[at - 1].id }) : undefined, next: at < items.length - 1 ? () => setShown({ id: items[at + 1].id }) : undefined } : undefined}
        />
      )}
      {presenting && items.length > 0 && <Present items={items} onClose={() => setPresenting(false)} />}
      {reading && <Teleprompter item={reading} onClose={() => setPrompter(null)} />}
      {toast && <Toast key={toast.text} {...toast} onClose={() => setToast(null)} />}
    </PlanContext.Provider>
  );
}

/** An open dialog makes everything outside it unreachable, so the message moves into the top one. */
function Toast({ text, bad, onClose }: { text: string; bad: boolean; onClose: () => void }) {
  const [host, setHost] = useState<Element | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const page = document.querySelector(".ops")!;
    const find = () => setHost([...page.querySelectorAll("dialog[open]")].at(-1) ?? page);
    find();
    const watch = new MutationObserver(find);
    watch.observe(page, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, []);
  useEffect(() => { if (host) box.current?.showPopover?.(); }, [host]);
  return host && createPortal(<div ref={box} popover="manual" className={`toast ${bad ? "err" : ""}`} role={bad ? "alert" : "status"}>{text}<button type="button" aria-label="Dismiss" onClick={onClose}>✕</button></div>, host);
}
