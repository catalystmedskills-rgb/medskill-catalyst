"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { contentKey, FORMATS, HAND, LIMIT } from "@/src/modules/content/rules";
import { finalBlocker, isVideo, seconds, STEPS, words, type Caption } from "@/src/modules/content/plan-rules";
import { Modal, Preview, Reason, ShootDialog } from "./dialogs";
import { Brand, clock, Format, loadVersion, mediaUrl, nameOf, niceDay, ref, speakerOf, stamp, StepTag, today, upload, usePlan, type Item } from "./lib";

type MediaRef = { id: string; type: string; name: string };
type Fields = {
  title: string; platform: string; format: string; date: string; time: string; hook: string; audience: string; pain_point: string; objective: string; pillar: string; cta: string;
  brief: string; script: string; direction: string; captions: Caption[]; caption_pick: string; link: string; maker: string; measure: string; due: string;
  campaign_id: string | null; owner_id: string | null; editor_id: string | null; reviewer_id: string | null; speaker_id: string | null; media: MediaRef[];
};
const fieldsOf = (p: Item): Fields => ({
  title: p.title, platform: p.platform, format: p.format, date: p.date, time: p.time, hook: p.hook, audience: p.audience, pain_point: p.painPoint, objective: p.objective, pillar: p.pillar, cta: p.cta,
  brief: p.brief, script: p.script, direction: p.direction, captions: p.captions, caption_pick: p.pick, link: p.link, maker: p.maker, measure: p.measure, due: p.due,
  campaign_id: p.campaignId, owner_id: p.ownerId, editor_id: p.editorId, reviewer_id: p.reviewerId, speaker_id: p.speakerId, media: p.media,
});
const blank = (day: string, campaign: string | null): Fields => ({
  title: "", platform: "Instagram", format: "Reel", date: day, time: "19:30", hook: "", audience: "", pain_point: "", objective: "", pillar: "", cta: "", brief: "", script: "", direction: "",
  captions: [], caption_pick: "", link: "", maker: "", measure: "", due: "", campaign_id: campaign, owner_id: null, editor_id: null, reviewer_id: null, speaker_id: null, media: [],
});
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function ItemDialog({ id, day, onClose, step }: { id: string | null; day?: string; onClose: () => void; step?: { back?: () => void; next?: () => void; at: string } }) {
  const ctx = usePlan();
  const { s, act, busy, say, can } = ctx;
  const item = s.items.find((p) => p.id === id) ?? null;
  const start = item ? fieldsOf(item) : blank(day ?? today(), s.campaigns[0]?.id ?? null);
  const [base, setBase] = useState({ fields: start, version: item?.version ?? 0 });
  const [edits, setEdits] = useState<Partial<Fields>>({});
  const [newId] = useState(() => `i${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`);
  const [reason, setReason] = useState<{ title: string; action: string; op: string; extra: object } | null>(null);
  const [shoot, setShoot] = useState(false);
  const [working, setWorking] = useState("");
  const dirty = Object.keys(edits).length > 0;
  const f = { ...base.fields, ...edits };

  // Someone else's change shows up at once, unless this person has unsaved edits: then saving is refused and nothing is lost.
  useEffect(() => {
    if (item && !dirty && item.version !== base.version) setBase({ fields: fieldsOf(item), version: item.version });
  }, [item, dirty, base.version]);

  const set = <K extends keyof Fields>(k: K, v: Fields[K]) => {
    const next = { ...edits, [k]: v };
    if (same(v, base.fields[k])) delete next[k];
    setEdits(next);
  };
  const close = () => {
    if (!dirty || confirm("Close without saving your changes?")) onClose();
  };
  const wire = (c: Partial<Fields>) => ({ ...c, ...(c.media ? { media: c.media.map((m) => ({ id: m.id })) } : {}) });

  /** Saves pending edits and returns the item as it is on the server, or null when refused. */
  async function save(more: Partial<Fields> = {}, done = "Saved"): Promise<Item | null> {
    const changes = { ...edits, ...more };
    if (!item) {
      const { captions, media: _media, ...rest } = { ...f, ...more };
      const state = await act({ op: "item.create", id: newId, changes: { ...rest, ...(captions.length ? { captions } : {}) } }, "Idea added to the plan");
      if (state) onClose();
      return null;
    }
    if (!Object.keys(changes).length) return item;
    const state = await act({ op: "item.save", id: item.id, version: base.version, changes: wire(changes) }, done);
    const now = state?.items.find((p) => p.id === item.id);
    if (!now) return null;
    setBase({ fields: fieldsOf(now), version: now.version });
    setEdits({});
    return now;
  }
  /** Save first, so nobody approves or sends something other than what is on screen. */
  async function go(op: string, extra: object = {}, done?: string) {
    const now = await save({}, "");
    if (!now) return null;
    const list = op === "idea.decide" || op === "idea.park";
    return act({ op, ...(list ? { items: [ref(now)] } : ref(now)), ...extra }, done);
  }
  const files = async (list: FileList | null, use: (refs: MediaRef[]) => Promise<unknown>) => {
    if (!list?.length) return;
    try {
      const refs: MediaRef[] = [];
      for (const [i, file] of [...list].entries()) {
        setWorking(`Uploading ${i + 1} of ${list.length}`);
        refs.push(await upload(file));
      }
      await use(refs);
    } catch (e) {
      say((e as Error).message, true);
    } finally {
      setWorking("");
    }
  };

  const at = item?.step ?? "proposed";
  const phase = STEPS[at][2];
  const video = isVideo(f);
  const locked = !!item && (item.stage === "scheduled" || item.stage === "sending" || item.stage === "published" || at === "backlog" || at === "rejected");
  const plan = can("plan") && !locked, write = (can("script") || can("plan")) && !locked, media = (can("media") || can("plan")) && !locked;
  const scriptOpen = write && item?.scriptState !== "approved";
  const approver = s.me.approver;
  const nothing = !busy && !working;

  const text = (k: "hook" | "audience" | "pain_point" | "objective" | "pillar" | "cta" | "measure" | "link" | "maker", label: string, ok = plan) => (
    <label>{label}<input value={f[k]} disabled={!ok} onChange={(e) => set(k, e.target.value)} /></label>
  );
  const person = (k: "owner_id" | "editor_id" | "reviewer_id", label: string) => (
    <label>{label}
      <select value={f[k] ?? ""} disabled={!plan} onChange={(e) => set(k, e.target.value || null)}>
        <option value="">Unassigned</option>
        {s.staff.filter((x) => x.active || x.id === f[k]).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
      </select>
    </label>
  );

  // ── What can happen next ──
  const button = (label: string, run: () => unknown, main = false, off = false) => <button key={label} type="button" className={main ? "cta" : ""} disabled={!nothing || off} onClick={run}>{label}</button>;
  const ask = (title: string, action: string, op: string, extra: object = {}) => () => setReason({ title, action, op, extra });
  const changesTo = (what: string, op: string) => button("Request changes", ask(`Request changes to ${what}`, "Request changes", op, { decision: "changes" }));
  const decideFinal = async (decision: "approved" | "changes", note = "") => {
    const now = await save({}, "");
    return now && act({ op: "post.decide", ...ref(now), decision, note, content: contentKey(now) }, decision === "approved" ? "Approved. It’s ready to schedule" : "Sent back with your notes");
  };
  const actions: ReactNode[] = [];
  if (!item) actions.push(button("Add to plan", () => save(), true, !f.title.trim()));
  else {
    if (dirty) actions.push(button("Save", () => save(), false));
    if (at === "proposed") {
      if (can("plan") || approver) actions.push(button("Backlog", () => go("idea.park", {}, "Moved to the backlog")));
      if (approver) actions.push(button("Reject", ask("Reject this idea", "Reject idea", "idea.decide", { decision: "rejected" })), changesTo("this idea", "idea.decide"), button("Approve idea", () => go("idea.decide", { decision: "approved" }, "Approved. It’s now a draft in the calendar"), true));
    }
    if (["revise_idea", "backlog", "rejected"].includes(at) && can("plan")) actions.push(button(at === "revise_idea" ? "Send for approval" : "Bring back to the plan", () => go("idea.propose", {}, "Proposed again"), true));
    if ((at === "write_script" || at === "revise_script") && can("script")) actions.push(button("Send script for approval", () => go("script.submit", {}, "Script sent for approval"), true, !f.script.trim()));
    if (at === "script_review" && approver) actions.push(changesTo("the script", "script.decide"), button("Approve script", () => go("script.decide", { decision: "approved" }, "Script approved"), true));
    if ((at === "assign_speaker" || at === "book_shoot") && can("shoot")) actions.push(button("Book a shoot", async () => (await save({}, "")) && setShoot(true), true));
    if (phase >= 3 && phase <= 5 && (can("plan") || can("media"))) {
      const stop = finalBlocker({ ...item, ...f, pick: f.caption_pick, caption: f.captions.find((c) => c.id === f.caption_pick)?.text ?? f.captions[0]?.text ?? item.caption });
      if (phase >= 4) actions.push(<span key="stop" className="hint">{stop}</span>, button("Send for final review", () => go("final.send", {}, "Sent for final review"), true, !!stop));
    }
    if (at === "final_review" && approver) actions.push(...(video && item.recordedAt ? [button("Ask for a retake", ask("Ask for a retake", "Ask for a retake", "record.retake"))] : []), changesTo("the final version", "final"), button("Approve final version", () => decideFinal("approved"), true));
    if (at === "revise_final") actions.push(<span key="fix" className="hint">Saving a fix sends it back to final review.</span>);
    if (phase >= 7) actions.push(<a key="cal" className="btn cta" href={`/admin/content#calendar`}>Open the calendar</a>);
  }
  const latest = item?.decisions[0];

  return (
    <Modal label={item ? `${item.code} ${item.title}` : "New idea"} onClose={close} className="item">
      <header>
        {item ? <><b>{item.code}</b><StepTag step={at} />{STEPS[at][1] && <small>Waiting on: {at === "record" ? speakerOf(s, item.speakerId) : STEPS[at][1]}</small>}</> : <b>New idea</b>}
        <span className="push row">
          {step && <><button type="button" aria-label="Previous item" disabled={!step.back} onClick={() => (!dirty || confirm("Move on without saving?")) && step.back?.()}>‹</button><small>{step.at}</small><button type="button" aria-label="Next item" disabled={!step.next} onClick={() => (!dirty || confirm("Move on without saving?")) && step.next?.()}>›</button></>}
          <button type="button" aria-label="Close" onClick={close}>✕</button>
        </span>
      </header>
      <div className="body">
        <div className="main">
          {latest && latest.decision !== "approved" && ["revise_idea", "revise_script", "revise_final", "rejected"].includes(at) && <p className="notice"><b>{nameOf(s, latest.by)} asked:</b> {latest.note}</p>}
          {item?.retake && <p className="notice"><b>Record again:</b> {item.retake}</p>}
          {item?.problem && <p className="notice bad" role="alert"><b>Publishing problem:</b> {item.problem}</p>}
          <div className="row"><Brand name={f.platform} />
            {!item ? (
              <>
                <select aria-label="Platform" value={f.platform} onChange={(e) => setEdits({ ...edits, platform: e.target.value, format: FORMATS[e.target.value][0] })}>{Object.keys(FORMATS).map((x) => <option key={x}>{x}</option>)}</select>
                <select aria-label="Format" value={f.format} onChange={(e) => set("format", e.target.value)}>{FORMATS[f.platform].map((x) => <option key={x}>{x}</option>)}</select>
              </>
            ) : <><span>{f.platform}</span><Format f={f.format} /></>}
          </div>
          <textarea className="title" aria-label="Title" rows={1} placeholder="What’s the idea?" value={f.title} disabled={!plan} onChange={(e) => set("title", e.target.value.replace(/\n/g, " "))} />
          <div className="grid3">
            <label>Post date, IST<input type="date" value={f.date} disabled={!plan} onChange={(e) => e.target.value && set("date", e.target.value)} /></label>
            <label>Time<input type="time" value={f.time} disabled={!plan} onChange={(e) => e.target.value && set("time", e.target.value)} /></label>
            <label>Review deadline<input type="date" value={f.due} disabled={!plan} onChange={(e) => set("due", e.target.value)} /></label>
          </div>
          <div className="people">
            {video && (
              <label>Speaker
                <select value={f.speaker_id ?? ""} disabled={!plan || !!item?.shootId} onChange={(e) => set("speaker_id", e.target.value || null)}>
                  <option value="">Unassigned</option>{s.speakers.filter((x) => x.active || x.id === f.speaker_id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
              </label>
            )}
            {person("owner_id", "Owner")}
            {person("editor_id", video ? "Editor" : "Designer")}
            {item && person("reviewer_id", "Reviewer")}
          </div>
          {item?.shootAt && <p className="mut">Shoot: {stamp(item.shootAt)} IST with {speakerOf(s, item.speakerId)} {can("shoot") && <button type="button" className="link" onClick={() => setShoot(true)}>Edit shoot</button>}</p>}

          {video ? (
            <section>
              <div className="row"><h3>Script</h3><small>{words(f.script)} words, about {seconds(f.script)} s</small>
                <span className="push row">
                  {item?.script && <button type="button" onClick={() => ctx.prompt(item.id)}>Teleprompter</button>}
                  {item?.scriptState === "approved" && can("script") && !locked && button("Reopen script", async () => { if (!item.recordedAt || confirm("Reopen the script? The recording and final cut are detached, because they no longer match. They stay in the history.")) await go("script.reopen", {}, "Script reopened"); })}
                </span>
              </div>
              <textarea aria-label="Script" rows={7} value={f.script} disabled={!scriptOpen} onChange={(e) => set("script", e.target.value)} />
              <label>Shot direction and B-roll<textarea rows={4} value={f.direction} disabled={!scriptOpen} onChange={(e) => set("direction", e.target.value)} /></label>
            </section>
          ) : (
            <section>
              <h3>{f.format === "Story" ? "Frames and stickers" : f.format === "Carousel" ? "Slides" : "Creative brief"}</h3>
              <textarea aria-label="Brief" rows={f.format === "Text" ? 3 : 8} value={f.brief} disabled={!plan} onChange={(e) => set("brief", e.target.value)} />
              {["Story", "Carousel"].includes(f.format) && <small className="mut">Leave an empty line between {f.format === "Story" ? "frames" : "slides"}.</small>}
              {HAND[`${f.platform}/${f.format}`] && <p className="mut">{HAND[`${f.platform}/${f.format}`]}</p>}
            </section>
          )}

          {f.format !== "Story" && <Captions f={f} set={set} edit={write} />}

          {item && video && phase >= 3 && phase < 9 && at !== "assign_speaker" && at !== "book_shoot" && <Recording item={item} working={!!working || busy} files={files} go={go} />}
          {item && item.idea === "approved" && f.format !== "Text" && (!video || item.recordedAt || !item.ideaAt) && (
            <section>
              <h3>{video ? "Final cut" : f.format === "Carousel" ? "Slides, in order" : "Artwork"}</h3>
              <div className="media">
                {f.media.map((m, i) => (
                  <figure key={m.id}>
                    {m.type.startsWith("video/") ? <video src={mediaUrl(m.id)} controls preload="metadata" /> : <img src={mediaUrl(m.id)} alt={m.name} />}
                    {media && (
                      <figcaption>
                        {f.media.length > 1 && i > 0 && <button type="button" aria-label={`Move ${m.name} earlier`} onClick={() => { const n = [...f.media]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; set("media", n); }}>←</button>}
                        <button type="button" onClick={() => set("media", f.media.filter((x) => x.id !== m.id))}>Remove</button>
                      </figcaption>
                    )}
                  </figure>
                ))}
              </div>
              {media && <label className="file">{video && f.media.length ? "Replace the cut" : f.media.length ? "Add files" : "Upload"}<input type="file" multiple={!video} accept={video ? "video/mp4" : "image/png,image/jpeg,image/webp,image/gif"} disabled={!nothing} onChange={(e) => { const list = e.target.files; void files(list, (refs) => save({ media: video ? refs : [...f.media, ...refs] }, video ? "New cut added" : "Files added")).then(() => { e.target.value = ""; }); }} /></label>}
              <small className="mut">Up to 50 MB each.</small>
            </section>
          )}
          <details open={!item || undefined}>
            <summary>Strategy and tracking</summary>
            <div className="grid2">
              {text("hook", "Hook", write)}{text("audience", "Audience")}{text("pain_point", "Pain point")}{text("objective", "Objective")}{text("pillar", "Content pillar")}{text("cta", "Call to action")}{text("measure", "Success measure")}
              <label>Campaign<select value={f.campaign_id ?? ""} disabled={!plan} onChange={(e) => set("campaign_id", e.target.value || null)}><option value="">None</option>{s.campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            </div>
            {text("link", "Tracking link")}
            {f.maker && text("maker", "Suggested maker")}
          </details>
        </div>
        {item && <Side item={item} caption={f.captions.find((c) => c.id === f.caption_pick)?.text ?? f.captions[0]?.text ?? item.caption} />}
      </div>
      <footer><span role="status">{working || (busy ? "Saving" : dirty ? "Unsaved changes" : "")}</span>{actions}</footer>
      {reason && <Reason title={reason.title} action={reason.action} onClose={() => setReason(null)} onSend={(note) => (reason.op === "final" ? decideFinal("changes", note) : go(reason.op, { ...reason.extra, note }, "Sent back with your notes"))} />}
      {shoot && item && <ShootDialog draft={{ id: item.shootId ?? undefined, items: [item.id], speaker: item.speakerId ?? undefined }} onClose={() => setShoot(false)} />}
    </Modal>
  );
}

function Captions({ f, set, edit }: { f: Fields; set: <K extends keyof Fields>(k: K, v: Fields[K]) => void; edit: boolean }) {
  const limit = LIMIT[f.platform];
  const next = "ABCDEF"[f.captions.length];
  return (
    <section>
      <div className="row"><h3>{f.format === "Text" ? "Post text" : "Caption"}</h3>{f.captions.length > 1 && <small>{f.caption_pick ? `Using option ${f.caption_pick}` : "Choose the one to post"}</small>}
        {edit && next && <button type="button" className="push" onClick={() => set("captions", [...f.captions, { id: next, text: "" }])}>{f.captions.length ? "Add an option" : "Write a caption"}</button>}
      </div>
      {f.captions.map((c) => (
        <div key={c.id} className={`option ${f.caption_pick === c.id && f.captions.length > 1 ? "on" : ""}`}>
          {f.captions.length > 1 && <label className="check"><input type="radio" name="caption" checked={f.caption_pick === c.id} disabled={!edit} onChange={() => set("caption_pick", c.id)} /><span>Option {c.id}</span></label>}
          <textarea aria-label={`Caption option ${c.id}`} rows={f.format === "Text" ? 10 : 3} value={c.text} disabled={!edit} onChange={(e) => set("captions", f.captions.map((x) => (x.id === c.id ? { ...x, text: e.target.value } : x)))} />
          {limit && <small className={c.text.length > limit ? "bad" : "mut"}>{c.text.length} of {limit}</small>}
        </div>
      ))}
    </section>
  );
}

function Recording({ item, working, files, go }: { item: Item; working: boolean; files: (l: FileList | null, use: (r: MediaRef[]) => Promise<unknown>) => Promise<void>; go: (op: string, extra?: object, done?: string) => Promise<unknown> }) {
  const { can } = usePlan();
  const [link, setLink] = useState(item.rawLink);
  const [pending, setPending] = useState<MediaRef[]>([]);
  return (
    <section>
      <div className="row"><h3>Recording</h3>{item.recordedAt && <small>Done {stamp(item.recordedAt)}</small>}</div>
      {[...item.rawMedia, ...pending].map((m) => <p key={m.id}><a href={mediaUrl(m.id)} target="_blank" rel="noreferrer">{m.name}</a></p>)}
      {item.rawLink && <p><a href={item.rawLink} target="_blank" rel="noreferrer">Open the raw footage</a></p>}
      {item.step === "record" && can("raw") && (
        <>
          <label className="file">Upload a take<input type="file" multiple accept="video/mp4" disabled={working} onChange={(e) => void files(e.target.files, async (r) => setPending([...pending, ...r]))} /></label>
          <label>Or paste a link to the footage<input type="url" placeholder="https://" value={link} onChange={(e) => setLink(e.target.value)} /></label>
          <small className="mut">Takes over 50 MB: keep them in Drive and paste the link.</small>
          <div><button type="button" className="cta" disabled={working || (!pending.length && !link.trim())} onClick={async () => { if (await go("record.done", { media: pending.map((m) => ({ id: m.id })), link: link.trim() }, "Recording saved. It’s with the editor now")) setPending([]); }}>Mark as recorded</button></div>
        </>
      )}
    </section>
  );
}

/** Preview, feedback, decisions and earlier versions. */
function Side({ item, caption }: { item: Item; caption: string }) {
  const { s, act, busy, say } = usePlan();
  const [tab, setTab] = useState<"feedback" | "history" | "versions">("feedback");
  const [note, setNote] = useState("");
  const [timed, setTimed] = useState(false);
  const [old, setOld] = useState<{ number: number; snapshot: Record<string, unknown> } | null>(null);
  const player = useRef<HTMLVideoElement>(null);
  const cut = item.media.find((m) => m.type.startsWith("video/"));
  const open = item.comments.filter((c) => !c.done).length;
  return (
    <aside>
      {(item.media.length > 0 || item.format === "Text") && (
        <Preview item={{ ...item, caption }}>
          {cut ? <video ref={player} src={mediaUrl(cut.id)} controls preload="metadata" /> : item.media.length > 0 && <div className="strip">{item.media.map((m) => <img key={m.id} src={mediaUrl(m.id)} alt={m.name} />)}</div>}
        </Preview>
      )}
      <div className="tabs" role="tablist">
        {([["feedback", `Feedback${open ? ` (${open})` : ""}`], ["history", "Approvals"], ["versions", "Versions"]] as const).map(([k, t]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{t}</button>)}
      </div>
      {tab === "feedback" && (
        <>
          {item.comments.map((c) => (
            <div key={c.id} className={`comment ${c.done ? "done" : ""}`}>
              <small><b>{nameOf(s, c.by)}</b> {stamp(c.at)}</small>
              <p>{c.seconds !== null && <button type="button" className="time" onClick={() => { if (player.current) player.current.currentTime = c.seconds!; }}>{clock(c.seconds)}</button>}{c.text}</p>
              <button type="button" className="link" disabled={busy} onClick={() => act({ op: "comment.done", id: c.id, done: !c.done })}>{c.done ? "Reopen" : "Mark as done"}</button>
            </div>
          ))}
          {!item.comments.length && <p className="mut">No feedback yet.</p>}
          <form onSubmit={async (e) => { e.preventDefault(); if (await act({ op: "comment.add", post: item.id, text: note, ...(timed && player.current ? { at: Math.floor(player.current.currentTime) } : {}) })) { setNote(""); setTimed(false); } }}>
            <textarea rows={2} aria-label="Add feedback" placeholder="Add feedback" value={note} onChange={(e) => setNote(e.target.value)} />
            <div className="row">{cut && <label className="check"><input type="checkbox" checked={timed} onChange={(e) => setTimed(e.target.checked)} /><span>At the current moment in the video</span></label>}<button className="push" disabled={busy || !note.trim()}>Comment</button></div>
          </form>
        </>
      )}
      {tab === "history" && (
        <>
          {item.decisions.map((d, i) => <div key={i} className="comment"><small><b>{nameOf(s, d.by)}</b> {stamp(d.at)}</small><p>{{ idea: "Idea", script: "Script", final: "Final version" }[d.gate]} {{ approved: "approved", changes: "sent back", rejected: "rejected" }[d.decision]}, version {d.number}{d.note && `: ${d.note}`}</p></div>)}
          {!item.decisions.length && <p className="mut">No decisions yet.</p>}
          <details><summary>All activity</summary>{item.events.map((e, i) => <div key={i} className="comment"><small><b>{e.by ? nameOf(s, e.by) : "Import"}</b> {stamp(e.at)}</small><p>{e.text}</p></div>)}</details>
        </>
      )}
      {tab === "versions" && (old ? (
        <div className="old">
          <div className="row"><b>Version {old.number}</b><button type="button" className="push" onClick={() => setOld(null)}>All versions</button></div>
          {(["title", "date", "time", "script", "direction", "brief", "caption", "link"] as const).map((k) => (old.snapshot[k] ? <div key={k}><small>{k === "date" ? "Post date" : k[0].toUpperCase() + k.slice(1)}</small><p>{k === "date" ? niceDay(String(old.snapshot[k])) : String(old.snapshot[k])}</p></div> : null))}
          {[...((old.snapshot.media as MediaRef[]) ?? []), ...((old.snapshot.rawMedia as MediaRef[]) ?? [])].map((m) => <p key={m.id}><a href={mediaUrl(m.id)} target="_blank" rel="noreferrer">{m.name}</a></p>)}
        </div>
      ) : (
        item.versions.map((v, i) => <button key={v.number} type="button" className="version" onClick={() => loadVersion(item.id, v.number).then(setOld, (e) => say(e.message, true))}><b>Version {v.number}{i === 0 ? ", current" : ""}</b><small>{v.by ? nameOf(s, v.by) : "Import"}, {stamp(v.at)}</small></button>)
      ))}
    </aside>
  );
}
