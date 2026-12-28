"use client";

import { useState, type FormEvent } from "react";
import { ALWAYS_ON, MEMBER_ROLES, METRICS, seconds, STEPS } from "@/src/modules/content/plan-rules";
import { ShootDialog, type ShootDraft } from "./dialogs";
import { Brand, clock, Format, late, nameOf, niceDay, speakerOf, stamp, StepTag, today, usePlan, type Item, type State } from "./lib";

/** What each tab is about. The count, the export and the list all use the same set. */
export const inView = (view: string, p: Item) =>
  view === "shoots" ? ["assign_speaker", "book_shoot", "record"].includes(p.step) || (!!p.shootId && !["published", "scheduled"].includes(p.step))
  : view === "production" ? STEPS[p.step][2] >= 2 && STEPS[p.step][2] <= 7
  : view === "results" ? p.step === "published"
  : true;

// ── Shoots: grouped by speaker, ready to read on set ───────────────
export function Shoots({ items: videos }: { items: Item[] }) {
  const { s, open, prompt, can } = usePlan();
  const [draft, setDraft] = useState<ShootDraft | null>(null);
  const line = (p: Item) => (
    <li key={p.id}>
      <button type="button" className="name" onClick={() => open(p.id)}><small>{p.code}</small> {p.title}</button>
      <small className="mut">Goes out {niceDay(p.date)}, about {seconds(p.script)} s</small>
      <span className="push row">{p.recordedAt ? <span className="tag t-9">Recorded</span> : <StepTag step={p.step} />}{p.script && <button type="button" onClick={() => prompt(p.id)}>Teleprompter</button>}</span>
    </li>
  );
  const people = [...s.speakers.filter((x) => x.active || videos.some((p) => p.speakerId === x.id)).map((x) => ({ id: x.id as string | null, name: x.name })), ...(videos.some((p) => !p.speakerId) ? [{ id: null, name: "No speaker yet" }] : [])];
  return (
    <div className="stack">
      {can("shoot") && <div><button type="button" className="cta" onClick={() => setDraft({ items: [] })}>Book a shoot</button></div>}
      {people.map((who) => {
        const mine = videos.filter((p) => p.speakerId === who.id);
        const waiting = mine.filter((p) => !p.shootId);
        const shoots = s.shoots.filter((x) => x.speaker_id === who.id && mine.some((p) => p.shootId === x.id));
        return (
          <section key={who.id ?? "none"} className="person">
            <header><h2>{who.name}</h2><small>{mine.length} {mine.length === 1 ? "video" : "videos"}, {mine.filter((p) => p.recordedAt).length} recorded</small></header>
            {shoots.map((x) => {
              const list = mine.filter((p) => p.shootId === x.id);
              return (
                <div key={x.id} className="shoot">
                  <div className="row"><b>{stamp(x.starts_at)} IST</b><small>{x.minutes} min{x.location && `, ${x.location}`}, {clock(list.reduce((n, p) => n + seconds(p.script), 0))} of speaking</small>{can("shoot") && <button type="button" className="push" onClick={() => setDraft({ id: x.id, items: [] })}>Edit shoot</button>}</div>
                  {x.props && <p><b>Props:</b> {x.props}</p>}
                  {x.notes && <p className="pre"><b>Checklist:</b> {x.notes}</p>}
                  <ul>{list.map(line)}</ul>
                </div>
              );
            })}
            {waiting.length > 0 && <div className="shoot"><div className="row"><b>{who.id ? "Waiting for a shoot" : "Choose a speaker"}</b>{who.id && can("shoot") && <button type="button" className="push" onClick={() => setDraft({ items: waiting.map((p) => p.id), speaker: who.id! })}>Book these {waiting.length}</button>}</div><ul>{waiting.map(line)}</ul></div>}
            {!mine.length && <p className="mut">Nothing to record.</p>}
          </section>
        );
      })}
      {!people.length && <p className="empty">No speakers yet. Add them in Setup.</p>}
      {draft && <ShootDialog draft={draft} onClose={() => setDraft(null)} />}
    </div>
  );
}

// ── Production: what is being made, and who it waits on ────────────
const LANES: [string, (p: Item) => boolean][] = [
  ["Script", (p) => STEPS[p.step][2] === 2],
  ["Shoot", (p) => STEPS[p.step][2] === 3],
  ["Edit and design", (p) => STEPS[p.step][2] === 4],
  ["Caption and final check", (p) => STEPS[p.step][2] === 5],
  ["Final review", (p) => STEPS[p.step][2] === 6],
  ["Ready to schedule", (p) => STEPS[p.step][2] === 7],
];
export function Production({ items }: { items: Item[] }) {
  const { s, open } = usePlan();
  const who = (p: Item) => {
    const on = STEPS[p.step][1];
    return on === "Speaker" ? speakerOf(s, p.speakerId) : on === "Editor" || on === "Designer" ? nameOf(s, p.editorId, `${on} not assigned`) : on === "Owner" || on === "Scriptwriter" ? nameOf(s, p.ownerId, `${on} not assigned`) : on;
  };
  return (
    <div className="board lanes">
      {LANES.map(([name, test]) => {
        const list = items.filter(test);
        return (
          <section key={name} aria-label={name}>
            <header><h2>{name}</h2><small>{list.length}</small></header>
            {list.map((p) => (
              <article key={p.id} className="card plain">
                <button type="button" onClick={() => open(p.id)}>
                  <span className="row"><Brand name={p.platform} size={16} /><Format f={p.format} /><time className={late(p) ? "bad" : ""}>{niceDay(p.date)}</time></span>
                  <b>{p.title}</b>
                  <span className="row foot"><StepTag step={p.step} /><span className="push">{who(p)}</span></span>
                </button>
              </article>
            ))}
          </section>
        );
      })}
    </div>
  );
}

// ── Automations ────────────────────────────────────────────────────
export function Automations() {
  const { s, act, busy, can, open } = usePlan();
  const manages = can("manage");
  return (
    <div className="stack">
      <p className="mut">Each rule adds one follow-up to the work inbox. No emails or messages are sent.</p>
      <ul className="rules">
        {s.rules.map((r) => (
          <li key={r.key}>
            <span><b>{r.when}</b><small>{r.then}</small></span>
            <button type="button" role="switch" aria-checked={r.enabled} aria-label={r.when} disabled={!manages || busy} onClick={() => act({ op: "rule.set", key: r.key, enabled: !r.enabled }, r.enabled ? "Rule turned off" : "Rule turned on")} />
          </li>
        ))}
      </ul>
      <h2>Always on</h2>
      <ul className="rules">{ALWAYS_ON.map((r) => <li key={r.then}><span><b>{r.when}</b><small>{r.then}</small></span></li>)}</ul>
      {manages && (
        <>
          <h2>Recent runs</h2>
          {s.runs.length ? (
            <div className="scroll"><table>
              <thead><tr><th>When</th><th>Rule</th><th>Content</th><th>Result</th></tr></thead>
              <tbody>{s.runs.map((r) => (
                <tr key={r.id}><td>{stamp(r.at)}</td><td>{s.rules.find((x) => x.key === r.rule)?.when ?? r.rule}</td><td><button type="button" className="name" onClick={() => open(r.item)}><small>{r.code}</small> {r.title}</button></td>
                  <td>{r.ok ? "Follow-up created" : <span className="bad">Failed after {r.attempts} {r.attempts === 1 ? "try" : "tries"}: {r.detail} <button type="button" disabled={busy} onClick={() => act({ op: "rule.retry", id: r.id }, "Trying again")}>Try again</button></span>}</td></tr>
              ))}</tbody>
            </table></div>
          ) : <p className="mut">No rule has run yet.</p>}
        </>
      )}
    </div>
  );
}

// ── Results ────────────────────────────────────────────────────────
export function Results({ items: live }: { items: Item[] }) {
  const { s, act, busy, can, open } = usePlan();
  const used = (Object.keys(METRICS) as (keyof typeof METRICS)[]).filter((m) => live.some((p) => p.metrics.some((x) => x.metric === m)));
  const [v, set] = useState({ id: "", metric: "reach", value: "", on: today() });
  const none = <span className="mut">Not available</span>;
  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (await act({ op: "metric.add", id: v.id, metric: v.metric, value: Number(v.value), on: v.on }, "Result saved")) set({ ...v, value: "" });
  };
  if (!live.length) return <p className="empty">Nothing in this view has been published yet, so there are no results.</p>;
  return (
    <div className="stack">
      <p className="mut">Numbers are typed in from each platform until analytics is connected. “Not available” means nobody has recorded it, not zero. Bookings count people who arrived through that post’s tracking link.</p>
      <div className="scroll"><table>
        <thead><tr><th>Content</th><th>Posted</th>{used.map((m) => <th key={m} className="num">{METRICS[m]}</th>)}{can("analytics") && <><th className="num">Bookings</th><th className="num">Paid</th></>}</tr></thead>
        <tbody>{live.map((p) => (
          <tr key={p.id}>
            <td><button type="button" className="name" onClick={() => open(p.id)}><small>{p.code}</small> {p.title}</button></td><td>{niceDay(p.date)}</td>
            {used.map((m) => { const x = p.metrics.find((y) => y.metric === m); return <td key={m} className="num">{x ? <span title={`Recorded ${niceDay(x.on)}`}>{x.value.toLocaleString("en-IN")}</span> : none}</td>; })}
            {can("analytics") && <><td className="num">{p.bookings?.bookings ?? none}</td><td className="num">{p.bookings?.paid ?? none}</td></>}
          </tr>
        ))}</tbody>
      </table></div>
      {can("analytics") && (
        <form className="inline" onSubmit={add}>
          <label>Post<select required value={v.id} onChange={(e) => set({ ...v, id: e.target.value })}><option value="">Choose</option>{live.map((p) => <option key={p.id} value={p.id}>{p.code} {p.title}</option>)}</select></label>
          <label>Result<select value={v.metric} onChange={(e) => set({ ...v, metric: e.target.value })}>{Object.entries(METRICS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
          <label>Number<input required type="number" min={0} step={1} value={v.value} onChange={(e) => set({ ...v, value: e.target.value })} /></label>
          <label>As of<input required type="date" value={v.on} onChange={(e) => set({ ...v, on: e.target.value })} /></label>
          <button className="cta" disabled={busy}>Add result</button>
        </form>
      )}
    </div>
  );
}

// ── Setup ──────────────────────────────────────────────────────────
export function Setup() {
  const { s, act, busy, can } = usePlan();
  const [name, setName] = useState("");
  const [campaign, setCampaign] = useState<State["campaigns"][number] | "new" | null>(null);
  const active = s.staff.filter((x) => x.active);
  if (!can("manage")) return <p className="empty">Only a content manager or admin can change these.</p>;
  return (
    <div className="stack setup">
      <section>
        <h2>Speakers</h2>
        <p className="mut">Link a speaker to their login and they can open their own scripts and shoots.</p>
        <div className="scroll"><table>
          <thead><tr><th>Name</th><th>Login</th><th>Available</th></tr></thead>
          <tbody>{s.speakers.map((x) => (
            <tr key={x.id}><td>{x.name}</td>
              <td><select aria-label={`Login for ${x.name}`} value={x.staff_id ?? ""} disabled={busy} onChange={(e) => act({ op: "speaker.save", id: x.id, name: x.name, staff_id: e.target.value || null, active: x.active }, "Speaker saved")}><option value="">No login</option>{active.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></td>
              <td><input type="checkbox" aria-label={`${x.name} is available`} checked={x.active} disabled={busy} onChange={() => act({ op: "speaker.save", id: x.id, name: x.name, staff_id: x.staff_id, active: !x.active }, "Speaker saved")} /></td></tr>
          ))}</tbody>
        </table></div>
        <form className="inline" onSubmit={async (e) => { e.preventDefault(); if (await act({ op: "speaker.save", name, staff_id: null, active: true }, "Speaker added")) setName(""); }}><label>New speaker<input required value={name} onChange={(e) => setName(e.target.value)} /></label><button disabled={busy}>Add speaker</button></form>
      </section>
      <section>
        <h2>Campaigns</h2>
        <ul className="rules">{s.campaigns.map((c) => <li key={c.id}><span><b>{c.name}</b><small>{niceDay(c.starts_on)} to {niceDay(c.ends_on)}{c.event_starts && `, workshop ${niceDay(c.event_starts)}${c.event_ends ? ` to ${niceDay(c.event_ends)}` : ""}`}, {s.items.filter((p) => p.campaignId === c.id).length} items</small></span><button type="button" onClick={() => setCampaign(c)}>Edit</button></li>)}</ul>
        {campaign ? <CampaignForm key={campaign === "new" ? "new" : campaign.id} was={campaign === "new" ? null : campaign} done={() => setCampaign(null)} /> : <button type="button" onClick={() => setCampaign("new")}>New campaign</button>}
      </section>
      {s.me.admin && (
        <section>
          <h2>Content roles</h2>
          <p className="mut">What each person can do in Content. Admins can do everything. Approvers are chosen in the calendar’s settings.</p>
          <div className="scroll"><table>
            <thead><tr><th>Person</th><th>Role in content</th><th>Approves</th></tr></thead>
            <tbody>{active.map((x) => (
              <tr key={x.id}><td>{x.name}</td>
                <td><select aria-label={`Content role for ${x.name}`} value={s.members.find((m) => m.staff_id === x.id)?.role ?? ""} disabled={busy} onChange={(e) => act({ op: "member.set", staff_id: x.id, role: e.target.value }, "Role saved")}><option value="">From their team role</option>{Object.entries(MEMBER_ROLES).map(([k, r]) => <option key={k} value={k}>{r.label}</option>)}</select></td>
                <td>{s.approvers.includes(x.id) ? "Yes" : "No"}</td></tr>
            ))}</tbody>
          </table></div>
        </section>
      )}
    </div>
  );
}

function CampaignForm({ was, done }: { was: State["campaigns"][number] | null; done: () => void }) {
  const { act, busy } = usePlan();
  const [v, set] = useState({ name: was?.name ?? "", event_name: was?.event_name ?? "", starts_on: was?.starts_on ?? "", ends_on: was?.ends_on ?? "", event_starts: was?.event_starts ?? "", event_ends: was?.event_ends ?? "", utm_campaign: was?.utm_campaign ?? "", goal: was?.goal ?? "" });
  const [id] = useState(() => was?.id ?? `c${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`);
  const field = (k: keyof typeof v, label: string, type = "text", required = false) => <label>{label}<input type={type} required={required} value={v[k]} onChange={(e) => set({ ...v, [k]: e.target.value })} /></label>;
  return (
    <form className="box" onSubmit={async (e) => { e.preventDefault(); if (await act({ op: "campaign.save", id, ...v, event_starts: v.event_starts || null, event_ends: v.event_ends || null }, "Campaign saved")) done(); }}>
      <div className="grid3">{field("name", "Campaign", "text", true)}{field("starts_on", "First post", "date", true)}{field("ends_on", "Last post", "date", true)}{field("event_name", "Workshop or event")}{field("event_starts", "Event starts", "date")}{field("event_ends", "Event ends", "date")}{field("utm_campaign", "Campaign name in tracking links")}</div>
      {field("goal", "Goal")}
      <div className="row end"><button type="button" onClick={done}>Cancel</button><button className="cta" disabled={busy}>Save campaign</button></div>
    </form>
  );
}
