"use client";

import { Fragment, useEffect, useState } from "react";
import { isVideo, seconds } from "@/src/modules/content/plan-rules";
import { Modal, Reason } from "./dialogs";
import { Brand, Format, grouped, late, mediaUrl, nameOf, niceDay, paragraphs, ref, speakerOf, StepTag, today, usePlan, type Group, type Item } from "./lib";

export type Layout = "board" | "gallery" | "list" | "month";
type Pick = { picked: Set<string>; toggle: (ids: string[], on: boolean) => void };
const flat = (t: string) => t.replace(/\s+/g, " ").trim();
/** The first words after the title: many scripts open with the title itself. */
const excerpt = (p: Item) => {
  const text = flat(p.script || p.brief || p.hook || p.caption), title = flat(p.title);
  return text.startsWith(title) ? text.slice(title.length).trim() : text;
};

function Card({ p, pick, wide }: { p: Item; pick: Pick; wide?: boolean }) {
  const { s, open } = usePlan();
  const on = pick.picked.has(p.id);
  const cover = p.media.find((m) => m.type.startsWith("image/"));
  return (
    <article className={`card ${on ? "on" : ""}`}>
      <input type="checkbox" aria-label={`Select ${p.code} ${p.title}`} checked={on} onChange={() => pick.toggle([p.id], !on)} />
      <button type="button" onClick={() => open(p.id)}>
        <span className="row"><Brand name={p.platform} size={16} /><Format f={p.format} /><time className={late(p) ? "bad" : ""}>{niceDay(p.date)}, {p.time}</time></span>
        {cover && <img src={mediaUrl(cover.id)} alt="" loading="lazy" />}
        <b>{p.title}</b>
        <span className={wide ? "ex long" : "ex"}>{excerpt(p)}</span>
        <span className="row foot"><StepTag step={p.step} /><span className="push">{isVideo(p) ? speakerOf(s, p.speakerId) : p.code}</span></span>
      </button>
    </article>
  );
}

/** The full text with its line breaks, minus a first line that only repeats the title. */
const body = (p: Item) => {
  const text = (p.script || p.brief || p.caption).trim(), [first, ...rest] = text.split("\n");
  return rest.length && flat(first) === flat(p.title) ? rest.join("\n") : text;
};

export function Planning({ items, layout, group, pick, onNew }: { items: Item[]; layout: Layout; group: Group; pick: Pick; onNew: (day?: string) => void }) {
  const { s, open, can } = usePlan();
  if (!items.length) return <p className="empty">Nothing matches these filters.</p>;
  if (layout === "month") return <Month items={items} />;
  const groups = grouped(items, group, s);
  if (layout === "gallery") return <div className="gallery">{items.map((p) => <Card key={p.id} p={p} pick={pick} wide />)}</div>;
  if (layout === "list")
    return (
      <div className="scroll">
        <table>
          <thead><tr><th><span className="sr">Select</span></th><th>Content</th><th>Post date</th><th>Format</th><th>Step</th><th>Speaker</th><th>Owner</th></tr></thead>
          <tbody>
            {groups.map((g) => {
              const all = g.items.every((p) => pick.picked.has(p.id));
              return (
                <Fragment key={g.key}>
                  <tr className="grp"><td><input type="checkbox" aria-label={`Select ${g.name}`} checked={all} onChange={() => pick.toggle(g.items.map((p) => p.id), !all)} /></td><th colSpan={6} scope="rowgroup">{g.name} <small>{g.items.length}</small></th></tr>
                  {g.items.map((p) => (
                    <tr key={p.id} className={pick.picked.has(p.id) ? "on" : ""}>
                      <td><input type="checkbox" aria-label={`Select ${p.code} ${p.title}`} checked={pick.picked.has(p.id)} onChange={() => pick.toggle([p.id], !pick.picked.has(p.id))} /></td>
                      <td><button type="button" className="name" onClick={() => open(p.id)}><small>{p.code}</small> {p.title}</button></td>
                      <td className={late(p) ? "bad" : ""}>{niceDay(p.date, { weekday: "short", day: "numeric", month: "short" })}, {p.time}</td>
                      <td><span className="row"><Brand name={p.platform} size={16} /><Format f={p.format} /></span></td>
                      <td><StepTag step={p.step} /></td>
                      <td>{isVideo(p) ? speakerOf(s, p.speakerId) : ""}</td>
                      <td>{nameOf(s, p.ownerId)}</td>
                    </tr>
                  ))}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  return (
    <div className="board">
      {groups.map((g) => (
        <section key={g.key} aria-label={g.name}>
          <header><h2>{g.name}</h2><small>{g.items.length}</small>{g.day && can("plan") && <button type="button" className="push" aria-label={`New idea in ${g.name}`} onClick={() => onNew(g.day)}>+</button>}</header>
          {g.items.map((p) => <Card key={p.id} p={p} pick={pick} />)}
        </section>
      ))}
    </div>
  );
}

function Month({ items }: { items: Item[] }) {
  const { open, s } = usePlan();
  const months = [...new Set(items.map((p) => p.date.slice(0, 7)))].sort();
  const now = today();
  const [at, setAt] = useState(months.includes(now.slice(0, 7)) ? now.slice(0, 7) : months[0]);
  const move = (n: number) => setAt(new Date(Date.UTC(+at.slice(0, 4), +at.slice(5) - 1 + n, 1)).toISOString().slice(0, 7));
  const first = new Date(`${at}-01T00:00:00Z`);
  const lead = (first.getUTCDay() + 6) % 7, days = new Date(Date.UTC(+at.slice(0, 4), +at.slice(5), 0)).getUTCDate();
  const events = s.campaigns.filter((c) => c.event_starts);
  return (
    <>
      <div className="row monthbar">
        <button type="button" aria-label="Previous month" onClick={() => move(-1)}>‹</button>
        <h2>{niceDay(`${at}-01`, { month: "long", year: "numeric" })}</h2>
        <button type="button" aria-label="Next month" onClick={() => move(1)}>›</button>
        <small>{items.filter((p) => p.date.startsWith(at)).length} items. Dashed ones aren’t approved yet.</small>
      </div>
      <div className="month">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <b key={d} className="wd">{d}</b>)}
        {Array.from({ length: lead }, (_, i) => <i key={i} />)}
        {Array.from({ length: days }, (_, i) => {
          const d = `${at}-${String(i + 1).padStart(2, "0")}`;
          const list = items.filter((p) => p.date === d);
          const event = events.find((c) => d >= c.event_starts! && d <= (c.event_ends ?? c.event_starts!));
          return (
            <div key={d} className={`day ${d === now ? "now" : ""} ${list.length || event ? "" : "none"}`}>
              <small><span className="wdm">{niceDay(d, { weekday: "short" })} </span>{i + 1}</small>
              {event && <span className="event">{event.event_name || event.name}</span>}
              {list.map((p) => <button key={p.id} type="button" className={`chip f-${p.format} ${p.idea === "approved" ? "" : "maybe"}`} title={p.title} onClick={() => open(p.id)}><Brand name={p.platform} size={12} /><span>{p.time} {p.title}</span></button>)}
            </div>
          );
        })}
      </div>
    </>
  );
}

/** Acts on everything ticked. One call, all or nothing. */
export function BulkBar({ items, clear }: { items: Item[]; clear: () => void }) {
  const { s, act, busy, can } = usePlan();
  const [asking, setAsking] = useState(false);
  const refs = items.map(ref);
  const proposed = items.filter((p) => p.step === "proposed");
  const run = async (op: { op: string } & Record<string, unknown>, done: string) => (await act(op, done)) && clear();
  const all = proposed.length === items.length;
  const assign = (key: "owner_id" | "editor_id" | "reviewer_id" | "speaker_id", label: string, options: { id: string; name: string }[]) => (
    <select aria-label={label} value="" disabled={busy} onChange={(e) => e.target.value && run({ op: "item.assign", items: refs, who: { [key]: e.target.value === "none" ? null : e.target.value } }, `${label.replace("Assign ", "")[0].toUpperCase()}${label.slice(8)} set on ${items.length}`)}>
      <option value="">{label}</option>{options.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}<option value="none">Unassign</option>
    </select>
  );
  const active = s.staff.filter((x) => x.active);
  return (
    <div className="bulk" role="region" aria-label="Selected items">
      <b>{items.length} selected</b>
      {can("plan") && <>{items.every(isVideo) && assign("speaker_id", "Assign speaker", s.speakers.filter((x) => x.active))}{assign("owner_id", "Assign owner", active)}{assign("editor_id", "Assign editor", active)}</>}
      {all && can("plan") && <button type="button" disabled={busy} onClick={() => run({ op: "idea.park", items: refs }, "Moved to the backlog")}>Backlog</button>}
      {all && s.me.approver && (
        <>
          <button type="button" disabled={busy} onClick={() => setAsking(true)}>Request changes</button>
          <button type="button" className="cta" disabled={busy} onClick={() => confirm(`Approve ${items.length} ${items.length === 1 ? "idea" : "ideas"}? Each becomes one draft in the calendar.`) && run({ op: "idea.decide", items: refs, decision: "approved" }, `${items.length} approved. They’re drafts in the calendar now`)}>Approve {items.length} {items.length === 1 ? "idea" : "ideas"}</button>
        </>
      )}
      <button type="button" className="link" onClick={clear}>Clear</button>
      {asking && <Reason title={`Request changes to ${items.length} ideas`} action="Request changes" onClose={() => setAsking(false)} onSend={async (note) => { const ok = await act({ op: "idea.decide", items: refs, decision: "changes", note }, "Sent back with your notes"); if (ok) clear(); return ok; }} />}
    </div>
  );
}

/** For meetings: one item at a time, large, nothing editable. */
export function Present({ items, onClose }: { items: Item[]; onClose: () => void }) {
  const { s, open } = usePlan();
  const [i, setI] = useState(0);
  const at = Math.min(i, items.length - 1);
  const p = items[at];
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setI((n) => Math.min(items.length - 1, n + 1));
      if (e.key === "ArrowLeft") setI((n) => Math.max(0, n - 1));
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [items.length]);
  return (
    <Modal label="Present" onClose={onClose} className="present">
      <header>
        <Brand name={p.platform} /><Format f={p.format} /><span>{niceDay(p.date, { weekday: "long", day: "numeric", month: "long" })}, {p.time} IST</span><StepTag step={p.step} />
        <span className="push row"><button type="button" onClick={() => { onClose(); open(p.id); }}>Open to decide</button><button type="button" onClick={onClose}>Close</button></span>
      </header>
      <div className="slide" key={p.id}>
        <h1>{p.title}</h1>
        {isVideo(p) && <p className="mut">{speakerOf(s, p.speakerId)}, about {seconds(p.script)} s</p>}
        {p.media.length > 0 && <div className="strip">{p.media.map((m) => (m.type.startsWith("video/") ? <video key={m.id} src={mediaUrl(m.id)} controls /> : <img key={m.id} src={mediaUrl(m.id)} alt={m.name} />))}</div>}
        <div className="cols">
          <div>{paragraphs(body(p)).map((t, n) => <p key={n}>{t}</p>)}</div>
          <div className="side">
            {p.direction && <><h3>Shot direction</h3><p>{p.direction}</p></>}
            {(p.script || p.brief) && p.captions.map((c) => <div key={c.id}><h3>Caption{p.captions.length > 1 ? ` ${c.id}` : ""}</h3><p>{c.text}</p></div>)}
          </div>
        </div>
      </div>
      <footer><button type="button" disabled={at === 0} onClick={() => setI(at - 1)}>Previous</button><span>{at + 1} of {items.length}</span><button type="button" className="cta" disabled={at === items.length - 1} onClick={() => setI(at + 1)}>Next</button></footer>
    </Modal>
  );
}
