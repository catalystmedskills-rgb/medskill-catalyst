import Link from "next/link";
import { getStaff } from "@/src/lib/auth";
import { istDay } from "@/src/modules/hub/work";
import { recordings, RECORDING_STATUS, type Recording, type RecordingStatus } from "@/src/modules/workspace/recordings";
import { OpForm } from "../_work/op-form";
import { at, Card, Empty, field, PlatformIcon, primary, Priority, quiet, shortDay } from "../_work/ui";
import { Picker } from "./picker";

export const dynamic = "force-dynamic";

const CHIP: Record<RecordingStatus, string> = { script: "bg-canvas text-muted", ready: "bg-brand-pale text-brand-blue", confirm: "bg-amber-50 text-warning", booked: "bg-brand-pale text-brand-blue", again: "bg-red-50 text-danger", editing: "bg-canvas text-ink/75", review: "bg-canvas text-ink/75", done: "bg-green-50 text-success" };

function Line({ r, name }: { r: Recording; name: boolean }) {
  return (
    <div className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-4">
      <div className="flex min-w-0 flex-1 gap-2.5">
        <span className="pt-0.5"><PlatformIcon name={r.platform} /></span>
        <div className="min-w-0">
          <Link href={`/admin/production/${r.id}`} className="block break-words text-sm font-semibold text-ink after:absolute after:inset-0">{r.title}</Link>
          <p className="text-sm text-muted">{name && `${r.speaker.name}, `}{r.format}{r.seconds > 0 && `, about ${r.seconds} seconds`}</p>
          {r.retake && <p className="text-sm font-medium text-danger">{r.retake}</p>}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-3 text-sm sm:mt-0 sm:shrink-0">
        <span className={`rounded-msc px-2 py-0.5 text-xs font-semibold ${CHIP[r.status]}`}>{RECORDING_STATUS[r.status]}</span>
        <span className="text-muted sm:w-40 sm:text-right">Goes out {shortDay(r.publish)}</span>
        <Priority level={r.priority} />
      </div>
    </div>
  );
}

/** A speaker's own videos, grouped by the sitting they are recorded in. People who plan content can look at any speaker's. */
export default async function RecordingsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await getStaff();
  if (!me) return null;
  const sp = await searchParams;
  const { items, plans, meId, speakers, speakerId } = await recordings(me, sp.speaker || undefined);
  if (!speakerId) return <Empty title="No recordings for you">Your login isn’t linked to a speaker. A content manager can do that in Content, Setup.</Empty>;

  const own = speakerId === meId;
  const shootDay = (r: Recording) => (r.shoot ? istDay(new Date(r.shoot.startsAt)) : "");
  const shown = items.filter((r) => (!sp.campaign || r.campaign?.id === sp.campaign) && (!sp.platform || r.platform === sp.platform) && (!sp.status || r.status === sp.status) && (!sp.priority || r.priority === sp.priority) && (!sp.shoot || shootDay(r) === sp.shoot) && (!sp.publish || r.publish === sp.publish));
  const filtered = ["campaign", "platform", "status", "priority", "shoot", "publish"].some((k) => sp[k]);
  const campaigns = [...new Map(items.flatMap((r) => (r.campaign ? [[r.campaign.id, r.campaign.name] as const] : [])))];
  const name = speakerId === "all";
  const row = (r: Recording) => ({ id: r.id, version: r.version, canBook: r.status === "ready", canMove: ["ready", "confirm", "booked", "script", "again"].includes(r.status), node: <Line r={r} name={name} /> });
  const pick = (list: Recording[], bookable = false) => <Picker rows={list.map(row)} bookable={bookable && own} start={own && bookable} speakers={plans ? speakers.filter((s) => s.id !== speakerId) : []} />;

  const again = shown.filter((r) => r.status === "again");
  const shoots = [...new Map(shown.filter((r) => r.shoot && (r.status === "booked" || r.status === "confirm")).map((r) => [r.shoot!.id, r.shoot!]))].map(([, s]) => s).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const ready = shown.filter((r) => r.status === "ready"), script = shown.filter((r) => r.status === "script"), after = shown.filter((r) => ["editing", "review", "done"].includes(r.status));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[1.75rem] font-semibold leading-tight text-brand-navy">{own ? "My recordings" : "Recordings"}</h1>
          <p className="mt-1 text-sm text-muted">{again.length + ready.length + shown.filter((r) => ["booked", "confirm"].includes(r.status)).length} to record, {script.length} waiting for a script, {after.length} handed over</p>
        </div>
        {plans && (
          <nav aria-label="Speaker" className="flex flex-wrap gap-2">
            {[{ id: "all", name: "Everyone" }, ...speakers].map((s) => <Link key={s.id} href={`/admin/recordings?speaker=${s.id}`} aria-current={s.id === speakerId ? "true" : undefined} className={`inline-flex min-h-10 items-center rounded-pill border px-4 text-sm font-medium ${s.id === speakerId ? "border-brand-blue/30 bg-brand-pale text-brand-blue" : "border-brand-navy/15 hover:border-brand-blue"}`}>{s.name}</Link>)}
          </nav>
        )}
      </div>

      <details open={filtered} className="rounded-msc-md border border-brand-navy/10">
        <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-semibold text-brand-navy">Filter{filtered && " (on)"}</summary>
        <form method="GET" className="grid gap-3 px-4 pb-4 sm:grid-cols-3 lg:grid-cols-6">
          {sp.speaker && <input type="hidden" name="speaker" value={sp.speaker} />}
          {([["campaign", "Campaign", campaigns], ["platform", "Platform", [...new Set(items.map((r) => r.platform))].map((p) => [p, p])], ["status", "Status", Object.entries(RECORDING_STATUS)], ["priority", "Priority", [["urgent", "Urgent"], ["high", "High"], ["normal", "Normal"]]]] as [string, string, [string, string][]][]).map(([k, label, options]) => (
            <label key={k} className="text-xs font-medium text-muted">{label}<select name={k} defaultValue={sp[k] ?? ""} className={`${field} mt-1 text-ink`}><option value="">Any</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          ))}
          <label className="text-xs font-medium text-muted">Shoot day<input type="date" name="shoot" defaultValue={sp.shoot} className={`${field} mt-1 text-ink`} /></label>
          <label className="text-xs font-medium text-muted">Goes out on<input type="date" name="publish" defaultValue={sp.publish} className={`${field} mt-1 text-ink`} /></label>
          <div className="flex gap-2 sm:col-span-3 lg:col-span-6"><button className={quiet}>Show</button>{filtered && <Link href={`/admin/recordings${sp.speaker ? `?speaker=${sp.speaker}` : ""}`} className="inline-flex min-h-10 items-center px-3 text-sm text-muted hover:underline">Clear</Link>}</div>
        </form>
      </details>

      {again.length > 0 && <Card title={<span className="text-danger">Record again</span>} action={own && <Link href={`/admin/recordings/session?items=${again.map((r) => r.id).join(",")}`} className="text-sm font-semibold text-brand-blue hover:underline">Start</Link>}>{pick(again)}</Card>}

      {shoots.map((s) => {
        const list = shown.filter((r) => r.shoot?.id === s.id);
        return (
          <Card
            key={s.id}
            title={<>{at(s.startsAt)} <span className="font-normal text-muted">{list.length} {list.length === 1 ? "video" : "videos"}</span></>}
            action={own && (
              <div className="flex flex-wrap items-start gap-2 py-1">
                {!s.confirmed && <OpForm label="Confirm the time" body={{ op: "shoot.confirm", id: s.id }} />}
                <Link href={`/admin/recordings/session?shoot=${s.id}`} className={primary}>Start recording</Link>
              </div>
            )}
          >
            <p className="px-4 pb-2 text-sm text-muted">{s.minutes} minutes{s.location && `, ${s.location}`}{s.props && `. Bring: ${s.props}`}{s.notes && `. ${s.notes}`}{!own && !s.confirmed && ". Not confirmed yet"}</p>
            {pick(list)}
          </Card>
        );
      })}

      {ready.length > 0 && <Card title={<>Ready to record <span className="font-normal text-muted">{ready.length}</span></>}><p className="px-4 pb-2 text-sm text-muted">The script is approved. {own ? "Tick the ones you’ll record together, then book a time or start now." : "No time is booked yet."}</p>{pick(ready, true)}</Card>}
      {script.length > 0 && <Card title={<>Script in progress <span className="font-normal text-muted">{script.length}</span></>}>{pick(script)}</Card>}
      {after.length > 0 && <Card title={<>Handed over <span className="font-normal text-muted">{after.length}</span></>}>{pick(after)}</Card>}
      {!shown.length && <Empty title={filtered ? "Nothing matches" : "Nothing to record yet"}>{filtered ? "Clear the filter to see every video." : "Videos show here once an idea is approved and given to a speaker."}</Empty>}
    </div>
  );
}
