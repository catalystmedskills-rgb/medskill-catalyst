"use client";

import { useRef, useState } from "react";
import { useOp } from "../../_work/op";
import { field, primary, Said } from "../../_work/ui-basics";

export type Reel = { id: string; name: string; type: string; label: string };
type Comment = { id: string; text: string; done: boolean; at: number | null; who: string; when: string };
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** The file on the left, notes on the right. Tap a note's time to jump there. */
export function Review({ postId, files, comments, children }: { postId: string; files: Reel[]; comments: Comment[]; children?: React.ReactNode }) {
  const video = useRef<HTMLVideoElement>(null);
  const [shown, setShown] = useState(files[0]?.id);
  const [text, setText] = useState("");
  const [stamp, setStamp] = useState<number | null>(null);
  const { run, busy, said } = useOp("/api/admin/content");
  const file = files.find((f) => f.id === shown) ?? files[0];
  const src = file && `/api/admin/content/media/${file.id}`;
  return (
    <div className="grid items-start overflow-hidden rounded-msc-md border border-brand-navy/10 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 bg-canvas">
        <div className="grid min-h-56 place-items-center p-3 sm:p-5">
          {!file ? <p className="px-6 py-14 text-center text-sm text-muted">No files yet. Footage and finished versions show here.</p>
            : file.type.startsWith("video/") ? <video key={file.id} ref={video} src={src} controls playsInline preload="metadata" className="max-h-[62vh] w-auto max-w-full rounded-msc bg-black" />
            : /* eslint-disable-next-line @next/next/no-img-element */ <img src={src} alt={file.name} className="max-h-[62vh] w-auto max-w-full rounded-msc" />}
        </div>
        {file && (
          <div className="flex flex-wrap items-center gap-2 border-t border-brand-navy/10 bg-surface px-3 py-2">
            {files.map((f) => <button key={f.id} type="button" title={f.name} onClick={() => { setShown(f.id); setStamp(null); }} aria-pressed={f.id === file.id} className={`min-h-9 rounded-msc px-3 text-sm font-medium ${f.id === file.id ? "bg-brand-pale text-brand-blue" : "text-muted hover:bg-canvas"}`}>{f.label}</button>)}
            <a href={src} download={file.name} className="ml-auto inline-flex min-h-9 items-center px-2 text-sm font-semibold text-brand-blue hover:underline">Download</a>
          </div>
        )}
      </div>
      <div className="flex flex-col border-t border-brand-navy/10 lg:h-full lg:border-l lg:border-t-0">
        {children}
        <h2 className="px-4 pb-1 pt-4 text-base font-semibold text-brand-navy">Comments</h2>
        <ul className="flex-1 overflow-y-auto lg:max-h-[46vh]">
          {comments.map((c) => (
            <li key={c.id} className={`px-4 py-3 text-sm ${c.done ? "opacity-60" : ""}`}>
              <div className="flex items-baseline justify-between gap-2"><span className="font-semibold text-ink">{c.who}</span><span className="text-xs text-muted">{c.when}</span></div>
              <p className={`mt-0.5 whitespace-pre-wrap break-words ${c.done ? "line-through" : ""}`}>
                {c.at !== null && <button type="button" className="mr-1.5 font-semibold text-brand-blue hover:underline" onClick={() => { if (video.current) { video.current.currentTime = c.at!; video.current.focus(); } }}>{clock(c.at)}</button>}
                {c.text}
              </p>
              <button type="button" disabled={busy} onClick={() => run({ op: "comment.done", id: c.id, done: !c.done })} className="mt-1 min-h-8 text-xs font-semibold text-muted hover:text-brand-blue">{c.done ? "Reopen" : "Mark as fixed"}</button>
            </li>
          ))}
          {!comments.length && <li className="px-4 py-3 text-sm text-muted">No comments yet.</li>}
        </ul>
        <form className="space-y-2 border-t border-brand-navy/10 p-3" onSubmit={async (e) => { e.preventDefault(); const r = await run({ op: "comment.add", post: postId, text, ...(stamp !== null ? { at: Math.floor(stamp) } : {}) }); if (r?.ok) { setText(""); setStamp(null); } }}>
          <textarea aria-label="Comment" rows={2} required value={text} onChange={(e) => setText(e.target.value)} onFocus={() => { if (video.current && stamp === null && video.current.currentTime > 0) { video.current.pause(); setStamp(video.current.currentTime); } }} placeholder="Write a comment" className={`${field} py-2`} />
          <div className="flex items-center justify-between gap-2">
            {file?.type.startsWith("video/") ? <button type="button" onClick={() => setStamp(stamp === null ? (video.current?.currentTime ?? 0) : null)} aria-pressed={stamp !== null} className="min-h-9 text-sm font-medium text-brand-blue">{stamp === null ? "Add the current time" : `At ${clock(stamp)}. Remove`}</button> : <span />}
            <button disabled={busy || !text.trim()} className={primary}>Post</button>
          </div>
          <Said said={said && !said.ok ? said : null} />
        </form>
      </div>
    </div>
  );
}
