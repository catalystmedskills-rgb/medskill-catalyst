"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { DATE_BASES, datePresets, STEPS, stepLabel, type DateBasis, type Step } from "@/src/modules/content/plan-rules";
import { activeFilters, APPROVALS, dateText, niceDay, NO_FILTERS, today, usePlan, type Filters } from "./lib";

/** A button that opens a small panel under it; closes on Escape or a click elsewhere. */
export function Popover({ label, on, children, title }: { label: ReactNode; on?: boolean; children: (close: () => void) => ReactNode; title: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("keydown", key);
    document.addEventListener("mousedown", away);
    return () => { window.removeEventListener("keydown", key); document.removeEventListener("mousedown", away); };
  }, [open]);
  return (
    <div className="pop" ref={box}>
      <button type="button" className={on ? "on" : ""} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)}>{label} <span aria-hidden>▾</span></button>
      {open && <div className="panel" role="dialog" aria-label={title}>{children(() => setOpen(false))}</div>}
    </div>
  );
}

export function Select({ label, value, onChange, options, all, disabled }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][]; all?: string; disabled?: boolean }) {
  return (
    <select aria-label={label} className={value && all ? "on" : ""} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
      {all !== undefined && <option value="">{all}</option>}
      {options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
    </select>
  );
}

export function FilterBar({ f, set, count, total, children }: { f: Filters; set: (f: Filters) => void; count: number; total: number; children?: ReactNode }) {
  const { s } = usePlan();
  const put = (k: keyof Filters) => (v: string) => set({ ...f, [k]: v });
  const used = <K extends "platform" | "format">(k: K) => [...new Set(s.items.map((p) => p[k]))].sort().map((x): [string, string] => [x, x]);
  const people = (ids: (string | null)[]): [string, string][] => [["none", "Unassigned"], ...s.staff.filter((x) => ids.includes(x.id)).map((x): [string, string] => [x.id, x.name])];
  const steps = (Object.keys(STEPS) as Step[]).filter((k) => k === f.step || s.items.some((p) => p.step === k)).map((k): [string, string] => [k, stepLabel(k)]);
  const more = (["platform", "campaign", "owner", "editor", "approval"] as const).filter((k) => f[k]).length;
  const [unfolded, unfold] = useState(false);
  const events = s.campaigns.filter((c) => c.event_starts);
  const backwards = !!f.from && !!f.to && f.from > f.to;
  return (
    <div className="filters">
      <input type="search" aria-label="Search content" placeholder="Search" value={f.q} onChange={(e) => put("q")(e.target.value)} />
      <button type="button" className={`foldbtn ${activeFilters(f) ? "on" : ""}`} aria-expanded={unfolded} onClick={() => unfold(!unfolded)}>Filters{activeFilters(f) ? ` (${activeFilters(f)})` : ""}</button>
      <div className={`fold ${unfolded ? "open" : ""}`}>
      <Popover title="Filter by date" label={dateText(f)} on={!!(f.from || f.to) || f.basis !== "post"}>
        {(close) => (
          <div className="dates">
            <div className="presets">
              {datePresets(today()).map(([name, from, to]) => <button key={name} type="button" className={f.from === from && f.to === to ? "on" : ""} onClick={() => { set({ ...f, from, to }); close(); }}>{name}</button>)}
              {s.campaigns.map((c) => <button key={c.id} type="button" onClick={() => { set({ ...f, from: c.starts_on, to: c.ends_on }); close(); }}>{c.name} campaign</button>)}
              {events.map((c) => (
                <button key={`${c.id}-event`} type="button" onClick={() => { set({ ...f, basis: "post", from: c.event_starts!, to: c.event_ends ?? c.event_starts! }); close(); }}>
                  Workshop, {niceDay(c.event_starts!, { day: "numeric" })}–{niceDay(c.event_ends ?? c.event_starts!)}
                </button>
              ))}
            </div>
            <div className="range">
              <label>Filter by<Select label="Which date" value={f.basis} onChange={(v) => set({ ...f, basis: v as DateBasis })} options={Object.entries(DATE_BASES)} /></label>
              <label>From<input type="date" value={f.from} onChange={(e) => put("from")(e.target.value)} /></label>
              <label>To<input type="date" value={f.to} onChange={(e) => put("to")(e.target.value)} /></label>
              {backwards && <p role="alert" className="bad">The end date is before the start date.</p>}
              <div className="row"><button type="button" onClick={() => set({ ...f, basis: "post", from: "", to: "" })}>Clear dates</button><button type="button" className="cta" onClick={close}>Done</button></div>
            </div>
          </div>
        )}
      </Popover>
      <Select label="Format" value={f.format} onChange={put("format")} options={used("format")} all="All formats" />
      <Select label="Speaker" value={f.speaker} onChange={put("speaker")} options={[["none", "No speaker"], ...s.speakers.map((x): [string, string] => [x.id, x.name])]} all="All speakers" />
      <Select label="Step" value={f.step} onChange={put("step")} options={steps} all="All steps" />
      <Popover title="More filters" label={more ? `More (${more})` : "More"} on={more > 0}>
        {(close) => (
          <div className="range">
            <label>Approval<Select label="Approval" value={f.approval} onChange={put("approval")} options={Object.entries(APPROVALS)} all="Any" /></label>
            <label>Platform<Select label="Platform" value={f.platform} onChange={put("platform")} options={used("platform")} all="Any" /></label>
            <label>Campaign<Select label="Campaign" value={f.campaign} onChange={put("campaign")} options={[...s.campaigns.map((c): [string, string] => [c.id, c.name]), ["none", "No campaign"]]} all="Any" /></label>
            <label>Owner<Select label="Owner" value={f.owner} onChange={put("owner")} options={people(s.items.map((p) => p.ownerId))} all="Anyone" /></label>
            <label>Editor<Select label="Editor" value={f.editor} onChange={put("editor")} options={people(s.items.map((p) => p.editorId))} all="Anyone" /></label>
            <button type="button" className="cta" onClick={close}>Done</button>
          </div>
        )}
      </Popover>
      </div>
      <span className="count" role="status">{count === total ? `${total} ${total === 1 ? "item" : "items"}` : `${count} of ${total}`}</span>
      {activeFilters(f) > 0 && <button type="button" className="link" onClick={() => set(NO_FILTERS)}>Clear all</button>}
      {children && <div className="push">{children}</div>}
    </div>
  );
}
