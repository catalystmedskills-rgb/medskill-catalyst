import Link from "next/link";
import { getStaff } from "@/src/lib/auth";
import { footageMaxMb } from "@/src/modules/content/media";
import { recordings } from "@/src/modules/workspace/recordings";
import { at, Empty, quiet } from "../../_work/ui";
import { Session } from "./session";

export const dynamic = "force-dynamic";

export default async function SessionPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await getStaff();
  if (!me) return null;
  const sp = await searchParams;
  const { items, plans } = await recordings(me, sp.speaker);
  // People who plan content can open any video's prompter, for example to run it for someone on set.
  const all = plans ? (await recordings(me, "all")).items : items;
  const ids = sp.items?.split(",") ?? [];
  const list = all.filter((r) => (sp.shoot ? r.shoot?.id === sp.shoot : ids.includes(r.id)) && r.status !== "script");
  const shoot = sp.shoot ? list[0]?.shoot : null;
  if (!list.length) return <Empty title="Nothing to record here">The videos moved on or aren’t yours. <Link href="/admin/recordings" className="font-semibold text-brand-blue">Back to recordings</Link></Empty>;
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[1.75rem] font-semibold leading-tight text-brand-navy">Recording session</h1>
          <p className="mt-1 text-sm text-muted">{shoot ? `${at(shoot.startsAt)}${shoot.location ? `, ${shoot.location}` : ""}` : `${list.length} ${list.length === 1 ? "video" : "videos"}`}{shoot?.props && `. Bring: ${shoot.props}`}</p>
        </div>
        <Link href="/admin/recordings" className={quiet}>All recordings</Link>
      </div>
      <Session maxMb={footageMaxMb()} items={list.map((r) => ({ id: r.id, title: r.title, format: r.format, platform: r.platform, script: r.script, direction: r.direction, seconds: r.seconds, scriptAt: r.scriptAt, retake: r.retake, handedOver: ["editing", "review", "done"].includes(r.status) }))} />
    </div>
  );
}
