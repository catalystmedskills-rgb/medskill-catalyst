"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { seconds } from "@/src/modules/content/plan-rules";
import { Brand, clock, localInput, niceDay, paragraphs, speakerOf, stamp, usePlan, type Item } from "./lib";

/** A native dialog: focus stays inside, Escape closes, and closing can be refused. */
export function Modal({ label, onClose, className = "", children }: { label: string; onClose: () => void; className?: string; children: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = box.current!;
    if (!el.open) el.showModal();
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; };
  }, []);
  return (
    <dialog ref={box} aria-label={label} className={className} onCancel={(e) => { e.preventDefault(); onClose(); }} onMouseDown={(e) => e.target === box.current && onClose()}>
      {children}
    </dialog>
  );
}

/** Reading view for the person on camera. Large text, steady scroll, nothing else on screen. */
export function Teleprompter({ item, onClose }: { item: Item; onClose: () => void }) {
  const { s } = usePlan();
  const [size, setSize] = useState(40);
  const [speed, setSpeed] = useState(1);
  const [running, setRunning] = useState(false);
  const text = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!running) return;
    const el = text.current!;
    // Scroll so the script passes in its spoken time at normal speed.
    const perMs = ((el.scrollHeight - el.clientHeight) / Math.max(5, seconds(item.script)) / 1000) * speed;
    let last = performance.now(), y = el.scrollTop, frame = 0;
    const step = (t: number) => {
      y += (t - last) * perMs;
      last = t;
      el.scrollTop = y;
      if (y >= el.scrollHeight - el.clientHeight) return setRunning(false);
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [running, speed, item.script]);
  return (
    <Modal label={`Teleprompter: ${item.title}`} onClose={onClose} className="prompter">
      <header>
        <b>{item.code}</b><span>{speakerOf(s, item.speakerId)}</span><span>about {seconds(item.script)} s</span>
        <button type="button" className="push" onClick={onClose}>Close</button>
      </header>
      <div className="words" ref={text} style={{ fontSize: size }}>{paragraphs(item.script).map((p, i) => <p key={i}>{p}</p>)}</div>
      <footer>
        <button type="button" className="cta" onClick={() => { const el = text.current!; if (!running && el.scrollTop >= el.scrollHeight - el.clientHeight - 2) el.scrollTop = 0; setRunning(!running); }}>{running ? "Pause" : "Start"}</button>
        <button type="button" onClick={() => { setRunning(false); text.current!.scrollTop = 0; }}>From the top</button>
        <label>Speed<input type="range" min={0.5} max={2} step={0.1} value={speed} onChange={(e) => setSpeed(+e.target.value)} /></label>
        <label>Text size<input type="range" min={24} max={84} step={2} value={size} onChange={(e) => setSize(+e.target.value)} /></label>
      </footer>
    </Modal>
  );
}

/** Ask for a reason before sending something back. */
export function Reason({ title, action, onSend, onClose }: { title: string; action: string; onSend: (note: string) => Promise<unknown>; onClose: () => void }) {
  const [note, setNote] = useState("");
  const { busy } = usePlan();
  return (
    <Modal label={title} onClose={onClose} className="small">
      <form onSubmit={async (e) => { e.preventDefault(); if (await onSend(note)) onClose(); }}>
        <h2>{title}</h2>
        <textarea autoFocus required rows={4} aria-label="Reason" placeholder="What should be different?" value={note} onChange={(e) => setNote(e.target.value)} />
        <div className="row end"><button type="button" onClick={onClose}>Cancel</button><button className="cta" disabled={busy || !note.trim()}>{action}</button></div>
      </form>
    </Modal>
  );
}

export type ShootDraft = { id?: string; items: string[]; speaker?: string };
export function ShootDialog({ draft, onClose }: { draft: ShootDraft; onClose: () => void }) {
  const { s, act, busy } = usePlan();
  const was = s.shoots.find((x) => x.id === draft.id);
  const [v, set] = useState({
    speaker_id: was?.speaker_id ?? draft.speaker ?? "", starts_at: was ? localInput(was.starts_at) : "", minutes: String(was?.minutes ?? 60),
    location: was?.location ?? "", props: was?.props ?? "", notes: was?.notes ?? "",
  });
  const [items, setItems] = useState(new Set(was ? s.items.filter((p) => p.shootId === was.id).map((p) => p.id) : draft.items));
  const pool = s.items.filter((p) => p.shootId === (was?.id ?? "-") || (!p.shootId && ["assign_speaker", "book_shoot"].includes(p.step) && (!p.speakerId || !v.speaker_id || p.speakerId === v.speaker_id)));
  const chosen = pool.filter((p) => items.has(p.id));
  const total = chosen.reduce((n, p) => n + seconds(p.script), 0);
  const field = (k: keyof typeof v) => ({ value: v[k], onChange: (e: { target: { value: string } }) => set({ ...v, [k]: e.target.value }) });
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (await act({ op: "shoot.save", ...(was ? { id: was.id, version: was.version } : {}), ...v, minutes: Number(v.minutes), items: chosen.map((p) => p.id) }, was ? "Shoot updated" : "Shoot booked")) onClose();
  };
  return (
    <Modal label={was ? "Edit shoot" : "Book a shoot"} onClose={onClose} className="mid">
      <form onSubmit={save}>
        <h2>{was ? "Edit shoot" : "Book a shoot"}</h2>
        <div className="grid3">
          <label>Speaker<select required {...field("speaker_id")} disabled={!!was}><option value="">Choose</option>{s.speakers.filter((x) => x.active || x.id === v.speaker_id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          <label>Date and time, IST<input required type="datetime-local" {...field("starts_at")} /></label>
          <label>Minutes<input required type="number" min={10} max={720} {...field("minutes")} /></label>
        </div>
        <label>Location<input {...field("location")} /></label>
        <fieldset>
          <legend>Videos to record{chosen.length ? ` (${chosen.length}, about ${clock(total)} of speaking)` : ""}</legend>
          {pool.map((p) => (
            <label key={p.id} className="check">
              <input type="checkbox" checked={items.has(p.id)} disabled={!!p.recordedAt} onChange={() => { const n = new Set(items); if (!n.delete(p.id)) n.add(p.id); setItems(n); }} />
              <span><b>{p.code} {p.title}</b><small>Goes out {niceDay(p.date)} at {p.time}{p.recordedAt ? ", already recorded" : ""}</small></span>
            </label>
          ))}
          {!pool.length && <p className="mut">No videos have an approved script and still need a shoot.</p>}
        </fieldset>
        <label>Props and outfits<textarea rows={2} {...field("props")} /></label>
        <label>Checklist and notes<textarea rows={3} {...field("notes")} /></label>
        <div className="row end">
          {was && !chosen.some((p) => p.recordedAt) && <button type="button" className="danger" disabled={busy} onClick={async () => { if (confirm("Cancel this shoot? Its videos go back to waiting for a shoot.") && (await act({ op: "shoot.cancel", id: was.id, version: was.version }, "Shoot cancelled"))) onClose(); }}>Cancel shoot</button>}
          <button type="button" className="push" onClick={onClose}>Close</button>
          <button className="cta" disabled={busy || !chosen.length}>{was ? "Save shoot" : "Book shoot"}</button>
        </div>
      </form>
    </Modal>
  );
}

/** What the audience will see, near enough to judge copy and media together. */
export function Preview({ item, children }: { item: Pick<Item, "platform" | "format" | "date" | "time" | "caption">; children?: ReactNode }) {
  return (
    <div className="preview">
      <header><Brand name={item.platform} /><span><b>MedSkills Catalyst</b><small>{niceDay(item.date, { weekday: "short", day: "numeric", month: "short" })} at {item.time} IST</small></span></header>
      {children}
      {item.format !== "Story" && <p>{item.caption || "No caption yet"}</p>}
    </div>
  );
}
