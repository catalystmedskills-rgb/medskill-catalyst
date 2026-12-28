import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { getStaff } from "@/src/lib/auth";
import { footageMaxMb } from "@/src/modules/content/media";
import { isVideo, seconds, STEPS, stepLabel } from "@/src/modules/content/plan-rules";
import type { MediaRef } from "@/src/modules/content/rules";
import { isoDay } from "@/src/modules/content/store";
import { productionItem } from "@/src/modules/workspace/production";
import { OpForm } from "../../_work/op-form";
import { at, PlatformIcon, primary, quiet, shortDay } from "../../_work/ui";
import { Uploader } from "../../_work/uploader";
import { Review, type Reel } from "./review";

export const dynamic = "force-dynamic";
const PLAN = "/api/admin/content/plan", CALENDAR = "/api/admin/content";

const Text = ({ title, children }: { title: string; children: string }) => children.trim() ? <div><h3 className="text-sm font-semibold text-brand-navy">{title}</h3><p className="mt-1 max-w-prose whitespace-pre-wrap text-[15px] leading-relaxed text-ink">{children}</p></div> : null;

/** One video or design, from script to final version. What a person can do here follows from their part in it. */
export default async function ProductionPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await getStaff();
  if (!me) return null;
  const item = await productionItem(me, (await params).id);
  if (!item) notFound();
  const { post: p, step, me: my, names, requests } = item;
  const on = { id: p.id, version: p.version };
  const video = isVideo(p);
  const locked = p.archived || ["scheduled", "published"].includes(step);
  const version = p.versions[0]?.number;
  const raw = p.raw_media as MediaRef[], final = p.media as MediaRef[];
  const held = p.takes.filter((t) => t.state === "held");
  const files: Reel[] = [
    ...final.map((m, i) => ({ id: m.id, name: m.name, type: m.type, label: final.length > 1 ? `Slide ${i + 1}` : `Final${version ? ` v${version}` : ""}` })),
    ...raw.map((m, i) => ({ id: m.id, name: m.name, type: m.type, label: `Take ${i + 1}` })),
    ...held.map((t) => ({ id: t.media.id, name: t.media.name, type: t.media.type, label: "On hold" })),
  ];
  const makes = my.editor || my.manager;
  const records = my.speaker;
  const reviewed = (gate: string) => p.decisions.find((d) => d.gate === gate);
  const last = step === "revise_script" ? reviewed("script") : step === "revise_final" ? reviewed("final") : undefined;
  const approve = (gate: "script" | "final"): ReactNode => (
    <>
      <OpForm tone="primary" label={gate === "script" ? "Approve the script" : "Approve this version"} url={gate === "script" ? PLAN : CALENDAR} body={gate === "script" ? { op: "script.decide", ...on, decision: "approved" } : { op: "post.decide", ...on, decision: "approved", content: item.contentKey }} success="Approved." />
      <OpForm label="Ask for changes" submit="Send" url={gate === "script" ? PLAN : CALENDAR} body={gate === "script" ? { op: "script.decide", ...on, decision: "changes" } : { op: "post.decide", ...on, decision: "changes", content: item.contentKey }} success="Sent back with your note." fields={[{ name: "note", label: "What should change?", type: "textarea", required: true }]} />
    </>
  );

  const review = <Review postId={p.id} files={files} comments={p.comments.map((c) => ({ id: c.id, text: c.text, done: c.done, at: c.at_seconds, who: names[c.actor_id] ?? "Someone", when: at(c.at) }))} />;

  return (
    <div className="space-y-5">
      <div>
        <nav aria-label="Breadcrumb" className="text-sm text-muted"><Link href={records ? "/admin/recordings" : "/admin"} className="hover:underline">{records ? "My recordings" : "My work"}</Link> / {p.code || p.format}</nav>
        <div className="mt-1.5 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="break-words text-xl font-semibold text-brand-navy sm:text-2xl">{p.title}</h1>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
              <PlatformIcon name={p.platform} /><span>{p.format}</span><span>Goes out {shortDay(isoDay(p.date))}, {p.time}</span>{p.campaign && <span>{p.campaign.name}</span>}
              <span className="rounded-msc bg-brand-pale px-2 py-0.5 text-xs font-semibold text-brand-blue">{stepLabel(step)}</span>
              {STEPS[step][1] && <span>Waiting on {STEPS[step][1] === "Speaker" ? (p.speaker?.name ?? "a speaker") : ["Editor", "Designer"].includes(STEPS[step][1]) ? (names[p.editor_id ?? ""] ?? "an editor, not chosen yet") : STEPS[step][1] === "Founders" ? "approval" : (names[p.owner_id ?? ""] ?? "an owner, not chosen yet")}</span>}
            </p>
          </div>
          {!records || my.manager ? <Link href={`/admin/content/plan?item=${p.id}`} className={quiet}>Open in planning</Link> : null}
        </div>
      </div>

      {p.retake && <p className="rounded-msc bg-red-50 px-4 py-3 text-sm text-danger"><strong>Record again:</strong> {p.retake}</p>}
      {last?.decision === "changes" && <p className="rounded-msc bg-amber-50 px-4 py-3 text-sm text-ink"><strong>{names[last.staff_id] ?? "The reviewer"} asked for changes:</strong> {last.note}</p>}
      {held.map((t) => (
        <div key={t.id} className="flex flex-wrap items-center justify-between gap-3 rounded-msc bg-amber-50 px-4 py-3 text-sm">
          <p className="min-w-0 flex-[1_1_260px]"><strong>Footage on hold from {t.actor.name}.</strong> {t.note}</p>
          {(my.manager || my.owner) && <span className="flex flex-wrap gap-2"><OpForm label="Use it" tone="primary" body={{ op: "take.decide", id: t.id, use: true }} /><OpForm label="Don’t use it" body={{ op: "take.decide", id: t.id, use: false }} /></span>}
        </div>
      ))}
      {requests.map((r) => (
        <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-msc bg-brand-pale px-4 py-3 text-sm">
          <p className="min-w-0"><strong>{names[r.created_by_id]} asked for a {r.kind === "script_change" ? "script change" : "new shoot time"}:</strong> {r.notes}</p>
          <Link href={`/admin/tasks/${r.id}`} className="font-semibold text-brand-blue hover:underline">Open the request</Link>
        </div>
      ))}

      {!locked && (
        <section aria-label="What you can do" className="flex flex-wrap items-start gap-2 empty:hidden">
          {step === "script_review" && my.approver && approve("script")}
          {step === "final_review" && my.approver && approve("final")}
          {records && ["record", "book_shoot"].includes(step) && <Link href={`/admin/recordings/session?items=${p.id}`} className={primary}>Open teleprompter and upload</Link>}
          {records && step === "record" && p.shoot && !p.retake && p.shoot.confirmed_for?.getTime() !== p.shoot.starts_at.getTime() && <OpForm label={`Confirm ${at(p.shoot.starts_at)}`} body={{ op: "shoot.confirm", id: p.shoot.id }} />}
          {(records || my.editor) && video && !["caption", "send", "final_review", "ready"].includes(step) && <OpForm label="Ask for a script change" submit="Send request" body={{ op: "request", id: p.id, kind: "script_change" }} fields={[{ name: "note", label: "What should change?", type: "textarea", required: true }]} />}
          {records && step === "record" && p.shoot && <OpForm label="Ask for another time" submit="Send request" body={{ op: "request", id: p.id, kind: "reschedule" }} fields={[{ name: "note", label: "When would suit you?", type: "textarea", required: true }]} />}
          {(makes || my.approver) && video && p.recorded_at && <OpForm label="Ask for a retake" submit="Send to the speaker" body={{ op: "retake", id: p.id }} fields={[{ name: "note", label: "What should they record again?", type: "textarea", required: true }]} />}
        </section>
      )}

      {files.length > 0 && review}

      {!locked && makes && (["edit", "design", "revise_final"].includes(step) || (final.length > 0 && step !== "record")) && (
        <section className="rounded-msc-md border border-brand-navy/10 p-4">
          <h2 className="text-base font-semibold text-brand-navy">{final.length ? "Upload a new version" : video ? "Upload the final cut" : "Upload the artwork"}</h2>
          <p className="mb-3 mt-1 text-sm text-muted">{final.length ? "It replaces the current version. Earlier approvals don’t carry over; earlier versions stay in the history." : "It goes to final review by itself once nothing is missing."}</p>
          <Uploader postId={p.id} kind="final" maxMb={footageMaxMb()} label="Upload and send for review" multiple={p.format === "Carousel" || p.format === "Story"} accept={video ? "video/mp4,.mp4" : "image/png,image/jpeg,image/webp,image/gif,video/mp4"} />
        </section>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section className="space-y-5 rounded-msc-md border border-brand-navy/10 p-4 sm:p-5">
          {video && <Text title={`Script${p.script ? `, about ${seconds(p.script)} seconds` : ""}`}>{p.script || "Not written yet."}</Text>}
          <Text title="Direction">{p.direction}</Text>
          <Text title="Brief">{p.brief}</Text>
          <Text title="Caption">{p.caption}</Text>
          {p.raw_link && <p className="text-sm"><a href={p.raw_link} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-blue hover:underline">Open the footage in Drive</a></p>}
          <details className="text-sm">
            <summary className="cursor-pointer font-semibold text-brand-navy">Brand colours and fonts</summary>
            <ul className="mt-2 flex flex-wrap gap-3">{[["Navy", "#0A2A43"], ["Blue", "#00589E"], ["Cyan, on dark only", "#4AD0FF"], ["Pale", "#E8F2FB"]].map(([n, hex]) => <li key={hex} className="flex items-center gap-2"><span className="h-6 w-6 rounded-msc border border-brand-navy/10" style={{ background: hex }} />{n} <span className="text-muted">{hex}</span></li>)}</ul>
            <p className="mt-2 text-muted">Headlines in Fraunces, everything else in Plus Jakarta Sans.</p>
          </details>
        </section>
        <section className="rounded-msc-md border border-brand-navy/10 p-4">
          <h2 className="text-base font-semibold text-brand-navy">History</h2>
          <ul className="mt-2 space-y-3 text-sm">
            {p.events.map((e) => <li key={e.id}><span className="block break-words text-ink">{e.text}</span><span className="text-xs text-muted">{names[e.actor_id ?? ""] ?? "Automatic"}, {at(e.at)}</span></li>)}
          </ul>
        </section>
      </div>
      {!files.length && review}
    </div>
  );
}
