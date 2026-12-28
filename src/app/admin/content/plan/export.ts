import { isVideo, seconds, stepLabel } from "@/src/modules/content/plan-rules";
import { nameOf, niceDay, speakerOf, stamp, type Item, type State } from "./lib";

const save = (name: string, type: string, body: string) => {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
};
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
/** Text starting with a formula sign would run when a spreadsheet opens it. */
const cell = (t: string) => `"${(/^\s*[=+\-@\t\r]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"`;

export function exportCsv(items: Item[], s: State) {
  const head = ["Code", "Post date", "Time (IST)", "Platform", "Format", "Title", "Step", "Speaker", "Shoot (IST)", "Owner", "Editor", "Review deadline", "Hook", "Script", "Shot direction", "Brief", "Caption", "Call to action", "Link"];
  const rows = items.map((p) => [p.code, p.date, p.time, p.platform, p.format, p.title, stepLabel(p.step), isVideo(p) ? speakerOf(s, p.speakerId) : "", p.shootAt ? stamp(p.shootAt) : "", nameOf(s, p.ownerId, ""), nameOf(s, p.editorId, ""), p.due, p.hook, p.script, p.direction, p.brief, p.caption, p.cta, p.link]);
  save("content-plan.csv", "text/csv;charset=utf-8", "\ufeff" + [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n"));
}

/** One read-only page anyone can open: exactly the items on screen, nothing else. */
export function exportPage(items: Item[], s: State, title: string, scope: string) {
  const part = (h: string, t: string) => (t.trim() ? `<h3>${h}</h3><p>${esc(t)}</p>` : "");
  const body = items.map((p) => `<article><small>${esc(p.code)} · ${esc(p.platform)} ${esc(p.format)} · ${niceDay(p.date, { weekday: "short", day: "numeric", month: "short" })}, ${esc(p.time)} IST · ${esc(stepLabel(p.step))}</small><h2>${esc(p.title)}</h2>${isVideo(p) ? `<p><b>${esc(speakerOf(s, p.speakerId))}</b>, about ${seconds(p.script)} s${p.shootAt ? `, shoot ${stamp(p.shootAt)} IST` : ""}</p>` : ""}${part("Hook", p.hook)}${part("Script", p.script)}${part("Shot direction", p.direction)}${part("Brief", p.brief)}${p.captions.length > 1 && !p.pick ? p.captions.map((c) => part(`Caption ${c.id}`, c.text)).join("") : part("Caption", p.caption)}</article>`).join("");
  save("content-plan.html", "text/html;charset=utf-8", `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title><style>body{font:16px/1.55 system-ui,sans-serif;color:#1c1c1e;max-width:760px;margin:0 auto;padding:32px 20px}h1{margin:0;font-size:26px}h2{font-size:19px;margin:4px 0 8px}h3{font-size:13px;margin:14px 0 2px;color:#555}p{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}article{padding:22px 0;border-bottom:1px solid #e4e4e5;break-inside:avoid-page}small{color:#5c5c61}</style><h1>${esc(title)}</h1><p>${items.length} items. ${esc(scope)}. Saved ${stamp(new Date().toISOString())} IST.</p>${body}</html>`);
}
