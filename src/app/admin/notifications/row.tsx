"use client";

import Link from "next/link";
import { send } from "../_work/op";

const TONE: Record<string, string> = { overdue: "text-danger", escalation: "text-danger", approval: "text-warning" };
const NAME: Record<string, string> = { overdue: "Late", escalation: "Team is late", approval: "Needs approval", assigned: "New work", update: "Update" };

export function NoticeRow({ id, title, body, href, kind, unread }: { id: string; title: string; body: string; href: string; kind: string; unread: boolean }) {
  return (
    <li className="relative flex gap-3 border-t border-brand-navy/10 px-4 py-3 text-sm hover:bg-canvas">
      <span aria-hidden className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${unread ? "bg-brand-blue" : ""}`} />
      <div className="min-w-0 flex-1">
        <Link href={href} onClick={() => { if (unread) void send("/api/admin/workspace", { op: "notice.read", id }); }} className={`block break-words after:absolute after:inset-0 ${unread ? "font-semibold text-ink" : "text-ink/75"}`}>{title}{unread && <span className="sr-only"> (unread)</span>}</Link>
        <p className="break-words text-muted">{body}</p>
      </div>
      <span className={`shrink-0 text-xs font-medium ${TONE[kind] ?? "text-muted"}`}>{NAME[kind]}</span>
    </li>
  );
}
