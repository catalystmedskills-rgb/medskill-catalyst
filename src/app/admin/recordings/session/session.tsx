"use client";

import { useEffect, useState } from "react";
import { quiet, primary } from "../../_work/ui-basics";
import { Uploader } from "../../_work/uploader";
import { Teleprompter } from "./teleprompter";

export type SessionItem = { id: string; title: string; format: string; platform: string; script: string; direction: string; seconds: number; scriptAt: string; retake: string; handedOver: boolean };

/** Work through a sitting: read, tick, upload. Ticks are this phone's own checklist; only the upload tells the team it is done. */
export function Session({ items, maxMb }: { items: SessionItem[]; maxMb: number }) {
  const [reading, setReading] = useState<number | null>(null);
  const [ticked, setTicked] = useState<string[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const key = (id: string) => `msc-recorded:${id}:${items.find((i) => i.id === id)?.scriptAt}:${items.find((i) => i.id === id)?.retake}`;
  useEffect(() => { try { setTicked(items.filter((i) => localStorage.getItem(key(i.id))).map((i) => i.id)); } catch { /* no storage */ } }, [items]); // eslint-disable-line react-hooks/exhaustive-deps
  const tick = (id: string, on: boolean) => {
    setTicked((t) => (on ? [...new Set([...t, id])] : t.filter((x) => x !== id)));
    try { if (on) localStorage.setItem(key(id), "1"); else localStorage.removeItem(key(id)); } catch { /* no storage */ }
  };
  const done = items.filter((i) => i.handedOver).length;
  return (
    <>
      <div className="flex items-center gap-3 text-sm text-muted">
        <div className="h-1.5 flex-1 overflow-hidden rounded-pill bg-brand-navy/10"><div className="h-full bg-success" style={{ width: `${(done / items.length) * 100}%` }} /></div>
        {done} of {items.length} handed over
      </div>
      <ol className="space-y-3">
        {items.map((i, n) => (
          <li key={i.id} className="rounded-msc-md border border-brand-navy/10 p-4">
            <div className="flex items-start gap-3">
              <input type="checkbox" aria-label={`Recorded ${i.title}`} disabled={i.handedOver} checked={i.handedOver || ticked.includes(i.id)} onChange={(e) => tick(i.id, e.target.checked)} className="mt-0.5 h-6 w-6 shrink-0 accent-brand-blue" />
              <div className="min-w-0 flex-1">
                <p className="break-words font-semibold text-ink">{i.title}</p>
                <p className="text-sm text-muted">{i.platform} {i.format}{i.seconds > 0 && `, about ${i.seconds} seconds`}</p>
                {i.retake && !i.handedOver && <p className="mt-1 text-sm font-medium text-danger">Record again: {i.retake}</p>}
                {i.direction && <p className="mt-2 whitespace-pre-wrap text-sm text-ink/80">{i.direction}</p>}
                {i.handedOver && <p className="mt-1 text-sm font-medium text-success">Handed over to editing</p>}
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className={i.handedOver ? quiet : primary} onClick={() => setReading(n)}>Open teleprompter</button>
              <button type="button" aria-expanded={open === i.id} className={quiet} onClick={() => setOpen(open === i.id ? null : i.id)}>{i.handedOver ? "Add another take" : "Upload footage"}</button>
            </div>
            {/* Stays mounted while another video is being read, so an upload keeps running. */}
            <div className={open === i.id ? "mt-4" : "hidden"}><Uploader postId={i.id} kind="raw" scriptAt={i.scriptAt} maxMb={maxMb} label="Upload and hand over" onDone={() => tick(i.id, true)} /></div>
          </li>
        ))}
      </ol>
      {reading !== null && <Teleprompter items={items} index={reading} onIndex={setReading} onClose={() => setReading(null)} recorded={ticked} onRecorded={tick} />}
    </>
  );
}
