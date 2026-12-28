"use client";

import { useEffect, useRef, useState } from "react";
import { HubIcon, ICONS } from "../../hub-icon";
import type { SessionItem } from "./session";

const load = (k: string, d: number) => { try { return Number(localStorage.getItem(k)) || d; } catch { return d; } };
const keep = (k: string, v: number) => { try { localStorage.setItem(k, String(v)); } catch { /* no storage */ } };
const round = "grid h-12 w-12 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20 disabled:opacity-30";

/** Script on a black screen that scrolls by itself. Tap the words to stop and start. */
export function Teleprompter({ items, index, onIndex, onClose, recorded, onRecorded }: { items: SessionItem[]; index: number; onIndex: (n: number) => void; onClose: () => void; recorded: string[]; onRecorded: (id: string, on: boolean) => void }) {
  const item = items[index];
  const box = useRef<HTMLDivElement>(null);
  const shell = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [panel, setPanel] = useState(false);
  const [size, setSize] = useState(34);
  /** Words a minute, so changing the text size doesn't change the pace. */
  const [pace, setPace] = useState(150);

  useEffect(() => {
    setSize(load("msc-prompter-size", 34));
    setPace(load("msc-prompter-pace", 150));
    const before = document.activeElement as HTMLElement | null;
    shell.current?.focus();
    document.body.style.overflow = "hidden";
    let lock: WakeLockSentinel | undefined;
    navigator.wakeLock?.request("screen").then((l) => (lock = l), () => {});
    return () => { document.body.style.overflow = ""; lock?.release().catch(() => {}); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); before?.focus(); };
  }, []);
  useEffect(() => { setPlaying(false); box.current?.scrollTo({ top: 0 }); }, [index]);

  useEffect(() => {
    const el = box.current;
    if (!playing || !el) return;
    const text = el.firstElementChild as HTMLElement;
    const count = Math.max(1, item.script.trim().split(/\s+/).length);
    let last = performance.now(), top = el.scrollTop, frame = 0;
    const step = (now: number) => {
      const perSecond = (text.offsetHeight / count) * (pace / 60);
      // Someone may drag the text while it runs: go on from where they left it.
      if (Math.abs(el.scrollTop - top) > 4) top = el.scrollTop;
      top += perSecond * Math.min(0.1, (now - last) / 1000);
      last = now;
      el.scrollTop = top;
      if (top >= el.scrollHeight - el.clientHeight - 1) setPlaying(false);
      else frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [playing, pace, size, item.script]);

  const go = (n: number) => n >= 0 && n < items.length && onIndex(n);
  return (
    <div
      ref={shell} role="dialog" aria-modal="true" aria-label={`Teleprompter: ${item.title}`} tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
        else if (e.key === "ArrowRight") go(index + 1);
        else if (e.key === "ArrowLeft") go(index - 1);
        else if (e.key === " " && e.target === shell.current) { e.preventDefault(); setPlaying((p) => !p); }
      }}
      className="fixed inset-0 z-50 flex flex-col bg-black text-white outline-none"
    >
      <div className="flex items-center gap-3 px-4 pb-2 pt-[max(12px,env(safe-area-inset-top))]">
        <button type="button" onClick={onClose} className="min-h-11 rounded-pill px-3 text-sm font-semibold text-white/80 hover:text-white">Close</button>
        <p className="min-w-0 flex-1 truncate text-center text-sm text-white/70">{index + 1} of {items.length}: {item.title}</p>
        <button type="button" onClick={() => setPanel(!panel)} aria-expanded={panel} className="min-h-11 rounded-pill px-3 text-sm font-semibold text-white/80 hover:text-white">Settings</button>
      </div>
      {panel && (
        <div className="mx-4 space-y-4 rounded-msc-md bg-white/10 p-4 text-sm sm:mx-auto sm:w-96">
          <label className="block">Speed<span className="float-right tabular-nums text-white/70">{pace} words a minute</span><input type="range" min={60} max={260} step={5} value={pace} onChange={(e) => { setPace(+e.target.value); keep("msc-prompter-pace", +e.target.value); }} className="mt-2 h-8 w-full accent-white" /></label>
          <label className="block">Text size<span className="float-right tabular-nums text-white/70">{size}</span><input type="range" min={20} max={80} step={2} value={size} onChange={(e) => { setSize(+e.target.value); keep("msc-prompter-size", +e.target.value); }} className="mt-2 h-8 w-full accent-white" /></label>
          {typeof document !== "undefined" && document.fullscreenEnabled && <button type="button" className="min-h-11 font-semibold underline underline-offset-4" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : shell.current?.requestFullscreen())?.catch(() => {})}>Full screen on or off</button>}
        </div>
      )}
      <div ref={box} onClick={() => setPlaying((p) => !p)} className="min-h-0 flex-1 cursor-pointer overflow-y-auto overscroll-contain px-6 sm:px-10">
        <p className="mx-auto max-w-4xl whitespace-pre-wrap pb-[60vh] pt-[18vh] font-semibold leading-[1.45]" style={{ fontSize: size }}>{item.script || "This video has no script."}</p>
      </div>
      <div className="flex items-center justify-center gap-5 px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3">
        <button type="button" aria-label="Previous video" disabled={index === 0} onClick={() => go(index - 1)} className={round}><HubIcon path={ICONS.arrow} className="h-6 w-6 rotate-180" /></button>
        <button type="button" aria-label="Back to the top" onClick={() => { setPlaying(false); box.current?.scrollTo({ top: 0, behavior: "smooth" }); }} className={`${round} text-xs font-semibold`}>Top</button>
        <button type="button" aria-label={playing ? "Pause" : "Start"} onClick={() => setPlaying((p) => !p)} className="grid h-16 w-16 place-items-center rounded-full bg-white text-black"><HubIcon path={playing ? "M8 5v14M16 5v14" : ICONS.play} className="h-7 w-7" /></button>
        <button type="button" aria-pressed={recorded.includes(item.id)} aria-label="I’ve recorded this one" onClick={() => onRecorded(item.id, !recorded.includes(item.id))} className={`${round} ${recorded.includes(item.id) ? "!bg-green-600" : ""}`}><HubIcon path={ICONS.check} className="h-6 w-6" /></button>
        <button type="button" aria-label="Next video" disabled={index === items.length - 1} onClick={() => go(index + 1)} className={round}><HubIcon path={ICONS.arrow} className="h-6 w-6" /></button>
      </div>
    </div>
  );
}
