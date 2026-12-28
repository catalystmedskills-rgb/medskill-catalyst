import { db } from "@/src/lib/db";
import { getStaff } from "@/src/lib/auth";
import { istDay } from "@/src/modules/hub/work";
import { listNotices, NOTICE_KINDS } from "@/src/modules/workspace/notices";
import { freshWork } from "@/src/modules/workspace/session";
import { Card, Empty, longDay, Tabs } from "../_work/ui";
import { OpForm } from "../_work/op-form";
import { NoticeRow } from "./row";

export const dynamic = "force-dynamic";

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await getStaff();
  if (!me) return null;
  const unread = (await searchParams).show === "unread";
  await freshWork(me);
  const [all, profile] = await Promise.all([listNotices(me.id), db.staffProfile.findUnique({ where: { staff_id: me.id } })]);
  const list = all.filter((n) => !unread || !n.read_at);
  const days = [...new Set(list.map((n) => istDay(n.at)))];
  const muted = profile?.muted ?? [];
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-display text-[1.75rem] font-semibold leading-tight text-brand-navy">Notifications</h1>
        {all.some((n) => !n.read_at) && <OpForm label="Mark all as read" body={{ op: "notice.read" }} />}
      </div>
      <section className="overflow-hidden rounded-msc-md border border-brand-navy/10">
        <Tabs label="Notifications" items={[{ name: "All", href: "/admin/notifications", on: !unread }, { name: "Unread", href: "/admin/notifications?show=unread", on: unread, n: all.filter((n) => !n.read_at).length }]} />
        {days.map((d) => (
          <div key={d}>
            <h2 className="bg-canvas px-4 py-2 text-xs font-semibold text-muted">{d === istDay() ? "Today" : longDay(d)}</h2>
            <ul>{list.filter((n) => istDay(n.at) === d).map((n) => <NoticeRow key={n.id} id={n.id} title={n.title} body={n.body} href={n.href} kind={n.kind} unread={!n.read_at} />)}</ul>
          </div>
        ))}
        {!list.length && <Empty title={unread ? "You’re up to date" : "No notifications yet"} />}
      </section>
      <Card title="What to tell me about">
        <div className="px-4 pb-4 pt-2"><OpForm label="Change" submit="Save" body={{ op: "notice.mute" }} fields={[{ name: "kinds", label: "Don’t show these", type: "many", value: muted, options: Object.entries(NOTICE_KINDS).map(([value, label]) => ({ value, label })) }]}><p className="text-sm text-muted">Hiding a kind here doesn’t remove the work from My work.</p></OpForm>
          {muted.length > 0 && <p className="mt-2 text-sm text-muted">Hidden: {muted.map((k) => NOTICE_KINDS[k as keyof typeof NOTICE_KINDS]).join(", ")}.</p>}</div>
      </Card>
    </div>
  );
}
