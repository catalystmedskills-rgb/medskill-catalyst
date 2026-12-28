import Link from "next/link";
import type { ReactNode } from "react";
import type { Task } from "@/src/modules/workspace/tasks";
import { BRAND_PATHS } from "../content/brand-icons";
import { HubIcon, ICONS } from "../hub-icon";
import { moduleForArea } from "@/src/modules/hub/modules";
import { CompleteButton } from "./complete";

export { btn, field, primary, quiet, Said } from "./ui-basics";

const BRAND: Record<string, string> = { linkedin: "#0A66C2", instagram: "#C13584", facebook: "#1877F2", youtube: "#D90000" };
export function PlatformIcon({ name, className = "h-[18px] w-[18px]" }: { name: string; className?: string }) {
  const key = name.toLowerCase().split(" ")[0];
  if (!BRAND_PATHS[key]) return <span className="text-xs text-muted">{name}</span>;
  return <svg viewBox="0 0 16 16" role="img" aria-label={name} className={`shrink-0 ${className}`} fill={BRAND[key]}><path d={BRAND_PATHS[key]} /></svg>;
}

const PRIORITY = { urgent: "text-danger", high: "text-warning", normal: "text-brand-blue/60", low: "text-muted/50" };
export function Priority({ level }: { level: Task["priority"] }) {
  return <span title={`${level[0].toUpperCase()}${level.slice(1)} priority`} className={PRIORITY[level]}><HubIcon path={ICONS.flag} className="h-4 w-4" /><span className="sr-only">{level} priority</span></span>;
}

const dayName = (d: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { ...o, timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));
export const shortDay = (d: string) => dayName(d, { weekday: "short", day: "numeric", month: "short" });
export const longDay = (d: string) => dayName(d, { weekday: "long", day: "numeric", month: "long" });
export const addDays = (d: string, n: number) => new Date(new Date(`${d}T00:00:00Z`).getTime() + n * 864e5).toISOString().slice(0, 10);
export const at = (d: Date | string) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(new Date(d));

export function Due({ task, today }: { task: Pick<Task, "due" | "time">; today: string }) {
  if (!task.due) return <span className="text-muted">No date</span>;
  const late = task.due < today;
  return (
    <span className={`whitespace-nowrap ${late ? "font-semibold text-danger" : task.due === today ? "font-semibold text-warning" : "text-muted"}`}>
      {task.due === today ? "Today" : task.due === addDays(today, 1) ? "Tomorrow" : shortDay(task.due)}{task.time && `, ${task.time}`}
    </span>
  );
}

export function TaskRow({ task: t, today, on }: { task: Task; today: string; /** Who it waits on, when that isn't the reader. */ on?: string }) {
  const m = moduleForArea(t.area);
  return (
    <li className="group relative flex gap-3 border-t border-brand-navy/10 px-4 py-3 transition first:border-t-0 hover:bg-canvas">
      <span className="pt-0.5">
        {t.kind === "task" && t.version && !on && !t.blocked ? <CompleteButton id={t.recordId} version={t.version} title={t.title} /> : t.platform ? <PlatformIcon name={t.platform} /> : <span style={{ color: m.tone.fg }}><HubIcon path={m.icon} /></span>}
      </span>
      <div className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-4">
        <div className="min-w-0 flex-1">
          <p className="break-words text-sm"><Link href={t.href} className="font-semibold text-ink after:absolute after:inset-0">{t.title}</Link></p>
          <p className="mt-0.5 break-words text-sm text-ink/75">{on ? <><span className="font-medium text-ink">{on}</span>: {t.next}</> : t.next}</p>
          {t.context && <p className="mt-0.5 break-words text-xs text-muted">{t.context}</p>}
          {t.blocked && <p className="mt-1 text-sm font-medium text-danger">Blocked: {t.blocked}</p>}
        </div>
        <div className="mt-1.5 flex items-center gap-3 text-sm sm:mt-0 sm:shrink-0">
          {t.stage && <span className="text-muted sm:w-32 sm:text-right">{t.stage}</span>}
          <span className="sm:w-28 sm:text-right"><Due task={t} today={today} /></span>
          <Priority level={t.priority} />
        </div>
      </div>
    </li>
  );
}

/** A titled list that folds away, as in the task lists people already know. */
export function Group({ title, n, open = true, tone = "", children }: { title: string; n: number; open?: boolean; tone?: string; children: ReactNode }) {
  if (!n) return null;
  return (
    <details open={open} className="border-t border-brand-navy/10 first:border-t-0 [&[open]>summary>svg]:rotate-90">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 text-sm font-semibold text-brand-navy [&::-webkit-details-marker]:hidden">
        <HubIcon path={ICONS.arrow} className="h-3.5 w-3.5 text-muted transition" />
        <span className={tone}>{title}</span>
        <span className="font-normal text-muted">{n}</span>
      </summary>
      <ul>{children}</ul>
    </details>
  );
}

export const Card = ({ title, action, children, className = "" }: { title: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={`overflow-hidden rounded-msc-md border border-brand-navy/10 bg-surface ${className}`}>
    <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 px-4 pt-2">
      <h2 className="text-base font-semibold text-brand-navy">{title}</h2>
      {action}
    </div>
    {children}
  </section>
);
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="px-4 py-9 text-center"><p className="font-semibold text-brand-navy">{title}</p>{children && <p className="mx-auto mt-1 max-w-md text-sm text-muted">{children}</p>}</div>
);
export function Tabs({ items, label }: { items: { name: string; href: string; on: boolean; n?: number }[]; label: string }) {
  return (
    <nav aria-label={label} className="flex gap-5 overflow-x-auto border-b border-brand-navy/10 px-4">
      {items.map((t) => (
        <Link key={t.name} href={t.href} scroll={false} aria-current={t.on ? "page" : undefined} className={`flex min-h-11 items-center gap-1.5 whitespace-nowrap border-b-2 text-sm font-medium ${t.on ? "border-brand-blue text-brand-navy" : "border-transparent text-muted hover:text-ink"}`}>
          {t.name}{t.n !== undefined && <span className="font-normal text-muted">{t.n}</span>}
        </Link>
      ))}
    </nav>
  );
}
