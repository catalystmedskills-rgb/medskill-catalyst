// Previews what the code will send. Sends nothing.
// Usage: node --conditions=react-server --import tsx scripts/workshop-campaign.ts <export folder>
import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import {
  artRoot,
  confirmationEmail,
  noteEmail,
  notes,
  type Note,
} from "../src/modules/workshop/confirmation";
import { START } from "../src/modules/workshop/event";
import {
  templateSpec,
  waNotes,
  type WaNote,
} from "../src/modules/workshop/templates";

const dir = process.argv[2];
if (!dir) throw Error("Choose an export directory");
mkdirSync(dir, { recursive: true });
mkdirSync(dir + "/workshop/january", { recursive: true });
for (const file of ["is-400.woff2", "is-600.woff2", "it-400i.woff2"])
  cpSync("public/workshop/" + file, dir + "/workshop/" + file);
for (const kind of [
  "welcome",
  ...Object.keys(notes),
  ...Object.keys(waNotes).map((k) => "wa-" + k),
])
  cpSync(
    `public/workshop/january/${kind}.jpg`,
    `${dir}/workshop/january/${kind}.jpg`,
  );
for (const n of ["gursheen", "simar", "khushi"])
  cpSync(`public/assets/face-${n}.jpg`, `${dir}/assets/face-${n}.jpg`);
const site = artRoot.replace("/workshop/january/", "/");
const local = (s: string) => s.replaceAll(site, "");
const when = (at: number) =>
  new Date(START + at * 3600000).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
const urls = ["#day-1", "#day-2"];
const name = "Ananya Sharma";
const mails = [
  {
    id: "welcome",
    at: -Infinity,
    ...confirmationEmail(urls, false, name, ""),
  },
  ...(Object.keys(notes) as Note[]).map((id) => ({
    id,
    at: notes[id].at,
    ...noteEmail(id, urls, name),
  })),
];
for (const m of mails) {
  writeFileSync(`${dir}/${m.id}.html`, local(m.html));
  writeFileSync(`${dir}/${m.id}.txt`, m.subject + "\n\n" + m.text);
}
const chats = (Object.keys(waNotes) as WaNote[]).map((id) => ({
  at: waNotes[id].at,
  ...templateSpec(id),
}));
writeFileSync(dir + "/WhatsApp.json", JSON.stringify(chats, null, 2));
const cards = [
  ...mails.map((m) => ({
    at: m.at,
    html: `<article><h2>${m.at === -Infinity ? "After payment" : when(m.at)} · Email</h2><p>${m.subject}</p><iframe sandbox title="${m.id}" src="${m.id}.html"></iframe></article>`,
  })),
  ...chats.map((c) => ({
    at: c.at,
    html: `<article><h2>${when(c.at)} · WhatsApp, opted in only</h2><p>${c.name}</p><div class="wa"><img alt="" src="${local(c.image)}">${c.body.replace("{{1}}", "[private Zoom link]").replace(/\*([^*]+)\*/g, "<b>$1</b>")}</div></article>`,
  })),
].sort((a, b) => (a.at < b.at ? -1 : 1));
writeFileSync(
  dir + "/Review.html",
  `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>January workshop messages</title><style>body{margin:0;padding:28px;background:#f5fafd;color:#092647;font:16px/1.45 Arial}h1{margin:0 0 6px}main{display:flex;gap:24px;overflow-x:auto;padding:20px 0}article{flex:0 0 min(390px,100%);min-width:0}h2{font-size:15px;margin:0}article p{margin:2px 0 10px;color:#455e75}iframe{width:100%;height:1500px;border:1px solid #c7dce8;border-radius:20px;background:#fff}.wa{background:#fff;border:8px solid #e7ded3;border-radius:16px;padding:6px 10px 12px;white-space:pre-wrap;overflow-wrap:anywhere}.wa img{display:block;width:100%;border-radius:8px;margin-bottom:8px}@media(max-width:500px){body{padding:14px}main{scroll-snap-type:x mandatory}article{scroll-snap-align:start}h1{font-size:25px}}a{color:#00589e}main{align-items:flex-start}</style><h1>January workshop messages</h1>23 &amp; 24 January 2027 · 6 PM IST · Sample learner · No sends<br>Scroll across to follow the sequence. <a href="welcome.html">Open the full confirmation</a>. Group invitation pending. Zoom links are placeholders.<main>${cards.map((c) => c.html).join("")}</main></html>`,
);
console.log("Wrote", dir);
