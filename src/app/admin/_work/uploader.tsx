"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import * as tus from "tus-js-client";
import { send, type Reply } from "./op";
import { field, primary, quiet, Said } from "./ui-basics";

type Ticket = { id: string; uploadUrl: string | null; endpoint: string | null; headers: Record<string, string>; metadata: Record<string, string> };
type Saved = { ticket: Ticket; url: string | null; at: number };
type Item = { key: string; file: File; sent: number; state: "waiting" | "sending" | "paused" | "offline" | "checking" | "ready" | "failed"; id?: string; error?: string };

const MB = 1024 * 1024;
/** Upload links last two hours; stop trusting one a little before that. */
const FRESH = 110 * 60_000;
const memory = {
  get: (k: string): Saved | null => { try { const s = JSON.parse(localStorage.getItem(k) ?? "null"); return s && Date.now() - s.at < FRESH ? s : null; } catch { return null; } },
  set: (k: string, v: Saved | null) => { try { if (v) localStorage.setItem(k, JSON.stringify(v)); else localStorage.removeItem(k); } catch { /* private browsing: works, but can't resume after closing the page */ } },
};
const WORDS: Record<Item["state"], string> = { waiting: "Waiting", sending: "Uploading", paused: "Paused", offline: "No connection. Carries on when you’re back online", checking: "Checking the file", ready: "Uploaded", failed: "Didn’t upload" };
const typeOf = (f: File) => f.type || (/\.mov$/i.test(f.name) ? "video/quicktime" : /\.mp4$/i.test(f.name) ? "video/mp4" : "");

/**
 * Sends files in pieces and hands them over in one go. A dropped connection
 * carries on by itself; a closed page carries on when the same file is chosen
 * again. If only the hand-over fails, the files are not sent twice.
 */
export function Uploader({ postId, kind, scriptAt = "", maxMb, label, accept = "video/mp4,video/quicktime,.mov,.mp4", multiple = true, onDone }: { postId: string; kind: "raw" | "final"; scriptAt?: string; maxMb: number; label: string; accept?: string; multiple?: boolean; onDone?: () => void }) {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [note, setNote] = useState("");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Reply | null>(null);
  const live = useRef<{ upload: tus.Upload; key: string } | null>(null);
  const patch = (key: string, p: Partial<Item>) => setItems((all) => all.map((i) => (i.key === key ? { ...i, ...p } : i)));

  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    const back = () => { if (live.current) { patch(live.current.key, { state: "sending" }); live.current.upload.start(); } };
    let lock: WakeLockSentinel | undefined;
    navigator.wakeLock?.request("screen").then((l) => (lock = l), () => {});
    window.addEventListener("beforeunload", warn);
    window.addEventListener("online", back);
    return () => { window.removeEventListener("beforeunload", warn); window.removeEventListener("online", back); lock?.release().catch(() => {}); };
  }, [busy]);
  useEffect(() => () => { live.current?.upload.abort(); }, []);

  async function push(item: Item): Promise<string> {
    const key = `msc-upload:${postId}:${kind}:${item.key}`;
    for (let attempt = 0; ; attempt++) {
      let saved = memory.get(key);
      if (!saved) {
        const r = await send("/api/admin/workspace/uploads", { post: postId, kind, file: { name: item.file.name, type: typeOf(item.file), size: item.file.size } });
        if (!r.ok) throw new Error(r.message);
        saved = { ticket: r as unknown as Ticket, url: null, at: Date.now() };
        memory.set(key, saved);
      }
      const { ticket } = saved;
      try {
        await new Promise<void>((resolve, reject) => {
          const upload = new tus.Upload(item.file, {
            endpoint: ticket.endpoint, uploadUrl: saved!.url ?? ticket.uploadUrl, headers: ticket.headers, metadata: ticket.metadata,
            chunkSize: 6 * MB, retryDelays: [0, 1000, 3000, 5000, 10_000, 20_000], storeFingerprintForResuming: false,
            onUploadUrlAvailable: () => memory.set(key, { ...saved!, url: upload.url }),
            onProgress: (sent) => patch(item.key, { sent, state: "sending" }),
            onSuccess: () => resolve(),
            onError: (err) => (navigator.onLine ? reject(err) : patch(item.key, { state: "offline" })),
          });
          live.current = { upload, key: item.key };
          upload.start();
        });
      } catch (err) {
        live.current = null;
        // The saved link may have expired: start once more from a new one.
        if (attempt === 0 && (saved.url || ticket.uploadUrl) && err instanceof tus.DetailedError && [400, 403, 404, 410].includes(err.originalResponse?.getStatus() ?? 0)) { memory.set(key, null); continue; }
        throw new Error("The upload stopped. What was sent is kept, so trying again carries on from there.");
      }
      live.current = null;
      patch(item.key, { state: "checking", sent: item.file.size });
      const done = await send(`/api/admin/content/media/${ticket.id}`, {});
      if (!done.ok) { if (!/connection/i.test(done.message)) memory.set(key, null); throw new Error(done.message); }
      memory.set(key, null);
      return ticket.id;
    }
  }

  async function go() {
    if (busy) return;
    setBusy(true);
    setSaid(null);
    const ids: string[] = [];
    for (const item of items) {
      if (item.id) { ids.push(item.id); continue; }
      patch(item.key, { state: "sending", error: undefined });
      try {
        const id = await push(item);
        ids.push(id);
        patch(item.key, { state: "ready", id });
      } catch (err) {
        patch(item.key, { state: "failed", error: (err as Error).message });
        setBusy(false);
        return;
      }
    }
    const r = await send("/api/admin/workspace", kind === "raw" ? { op: "footage.submit", id: postId, media: ids.map((id) => ({ id })), link: link.trim(), scriptAt, note } : { op: "final.submit", id: postId, media: ids.map((id) => ({ id })), note });
    setSaid(r);
    setBusy(false);
    if (r.ok) { setItems([]); setNote(""); setLink(""); router.refresh(); onDone?.(); }
  }

  const add = (files: FileList | null) => {
    setSaid(null);
    const next = [...(files ?? [])].map((file): Item => ({ key: `${file.name}:${file.size}:${file.lastModified}`, file, sent: 0, state: "waiting", error: file.size > maxMb * MB ? `${Math.ceil(file.size / MB)} MB is over the ${maxMb} MB limit. Put it in Drive and paste the link.` : undefined }));
    setItems((all) => (multiple ? [...all, ...next.filter((n) => !all.some((a) => a.key === n.key))] : next.slice(0, 1)));
  };
  const tooBig = items.some((i) => i.file.size > maxMb * MB);
  const sending = items.find((i) => i.state === "sending");
  const failed = items.some((i) => i.state === "failed");

  return (
    <div className="space-y-3">
      <label className={`flex min-h-24 cursor-pointer flex-col items-center justify-center rounded-msc-md border-2 border-dashed border-brand-navy/20 px-4 py-5 text-center transition focus-within:border-brand-blue hover:border-brand-blue ${busy ? "pointer-events-none opacity-60" : ""}`}>
        <span className="text-sm font-semibold text-brand-blue">{items.length && multiple ? "Add another file" : "Choose files from this device"}</span>
        <span className="mt-1 text-xs text-muted">{kind === "raw" ? "MP4 or MOV" : "MP4, PNG, JPEG, WebP or GIF"}, up to {maxMb} MB each</span>
        <input type="file" accept={accept} multiple={multiple} disabled={busy} className="sr-only" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
      </label>
      {items.length > 0 && (
        <ul className="divide-y divide-brand-navy/10 rounded-msc-md border border-brand-navy/10">
          {items.map((i) => {
            const pct = i.state === "ready" || i.state === "checking" ? 100 : Math.floor((i.sent / i.file.size) * 100);
            return (
              <li key={i.key} className="px-4 py-3 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate font-medium text-ink">{i.file.name}</span>
                  {i.state === "sending" || i.state === "paused" ? (
                    <button type="button" className="min-h-8 shrink-0 font-semibold text-brand-blue" onClick={() => { if (i.state === "paused") { patch(i.key, { state: "sending" }); live.current?.upload.start(); } else { live.current?.upload.abort(); patch(i.key, { state: "paused" }); } }}>{i.state === "paused" ? "Carry on" : "Pause"}</button>
                  ) : !busy && !i.id && <button type="button" className="min-h-8 shrink-0 text-muted hover:text-danger" onClick={() => setItems((all) => all.filter((x) => x.key !== i.key))}>Remove</button>}
                </div>
                <div role="progressbar" aria-label={`Upload of ${i.file.name}`} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} className="mt-2 h-1.5 overflow-hidden rounded-pill bg-brand-navy/10"><div className={`h-full transition-[width] ${i.state === "ready" ? "bg-success" : i.state === "failed" ? "bg-danger" : "bg-brand-blue"}`} style={{ width: `${pct}%` }} /></div>
                <p className={`mt-1.5 text-xs ${i.error ? "text-danger" : "text-muted"}`}>{i.error ?? `${WORDS[i.state]}${i.state === "sending" ? `, ${pct}% of ${(i.file.size / MB).toFixed(i.file.size < 10 * MB ? 1 : 0)} MB` : ""}`}</p>
              </li>
            );
          })}
        </ul>
      )}
      {kind === "raw" && (
        <div><label className="mb-1 block text-sm font-medium" htmlFor={`link-${postId}`}>Or a Drive link, for large files</label><input id={`link-${postId}`} type="url" inputMode="url" value={link} disabled={busy} onChange={(e) => setLink(e.target.value)} placeholder="https://" className={field} /></div>
      )}
      {(items.length > 0 || link) && <div><label className="mb-1 block text-sm font-medium" htmlFor={`note-${postId}`}>Note for {kind === "raw" ? "the editor" : "the reviewer"} (optional)</label><input id={`note-${postId}`} value={note} disabled={busy} onChange={(e) => setNote(e.target.value)} className={field} /></div>}
      <Said said={said} />
      {(items.length > 0 || link) && <button type="button" disabled={busy || tooBig} onClick={go} className={`${failed ? quiet : primary} w-full sm:w-auto`}>{busy ? (sending ? "Uploading. Keep this page open" : "Working…") : failed ? "Try again" : label}</button>}
    </div>
  );
}
