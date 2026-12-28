"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { OpForm } from "../_work/op-form";

export type Row = { id: string; version: number; node: ReactNode; canBook: boolean; canMove: boolean };

/** A list with ticks: book one shoot for several videos, or give several to another speaker. */
export function Picker({ rows, speakers, bookable, start }: { rows: Row[]; speakers: { id: string; name: string }[]; bookable: boolean; start: boolean }) {
  const [picked, setPicked] = useState<string[]>([]);
  const chosen = rows.filter((r) => picked.includes(r.id));
  const ticks = bookable || speakers.length > 0;
  return (
    <>
      <ul>
        {rows.map((r) => (
          <li key={r.id} className="relative flex items-start gap-3 border-t border-brand-navy/10 px-4 py-3 first:border-t-0 hover:bg-canvas">
            {ticks && (r.canBook || r.canMove) && <input type="checkbox" aria-label="Select this video" checked={picked.includes(r.id)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, r.id] : p.filter((x) => x !== r.id)))} className="relative z-[1] mt-0.5 h-5 w-5 shrink-0 accent-brand-blue" />}
            {r.node}
          </li>
        ))}
      </ul>
      {chosen.length > 0 && (
        <div className="space-y-3 border-t border-brand-navy/10 bg-brand-pale/40 px-4 py-3">
          <p className="text-sm font-semibold text-brand-navy">{chosen.length} selected</p>
          <div className="flex flex-wrap items-start gap-2">
            {start && <Link href={`/admin/recordings/session?items=${picked.join(",")}`} className="inline-flex min-h-11 items-center rounded-pill bg-brand-blue px-5 text-sm font-semibold text-white sm:min-h-10">Record now</Link>}
            {bookable && chosen.every((r) => r.canBook) && (
              <OpForm label="Book a time" submit="Book" body={{ op: "shoot.book", items: picked }} fields={[{ name: "starts_at", label: "When", type: "datetime-local", required: true }, { name: "minutes", label: "How long, in minutes", type: "number", value: Math.min(720, Math.max(30, chosen.length * 15)), required: true }, { name: "location", label: "Where (optional)" }]} />
            )}
            {speakers.length > 0 && chosen.every((r) => r.canMove) && (
              <OpForm label="Give to another speaker" submit="Move" body={{ op: "speaker.reassign", items: chosen.map((r) => ({ id: r.id, version: r.version })) }} fields={[{ name: "speaker_id", label: "Speaker", type: "select", required: true, options: speakers.map((s) => ({ value: s.id, label: s.name })) }, { name: "keepTime", label: "Keep the booked time. The new speaker has to confirm it", type: "checkbox", value: true }]} />
            )}
          </div>
        </div>
      )}
    </>
  );
}
