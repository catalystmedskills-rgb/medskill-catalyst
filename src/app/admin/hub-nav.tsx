"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { HubIcon } from "./hub-icon";

export type NavItem = {
  name: string;
  href: string;
  icon: string;
  tone: { fg: string; bg: string };
  external?: boolean;
  /** Static page outside the admin app: needs a full page load. */
  plain?: boolean;
};
export type NavGroup = { label?: string; items: NavItem[] };

const isActive = (href: string, path: string) =>
  href === "/admin" ? path === "/admin" || path === "/admin/overview" : path === href || path.startsWith(`${href}/`);

export function HubShell({ groups, account, children }: { groups: NavGroup[]; account: ReactNode; children: ReactNode }) {
  const path = usePathname() ?? "";
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const current = groups.flatMap((g) => g.items).find((i) => !i.external && isActive(i.href, path));

  return (
    <div className="min-h-screen bg-surface font-body text-ink lg:grid lg:grid-cols-[224px_minmax(0,1fr)]">
      {open && <div className="fixed inset-0 z-20 bg-brand-navy/30 lg:hidden" onClick={() => setOpen(false)} />}
      <aside
        id="hub-rail"
        className={`${open ? "block" : "hidden"} fixed inset-y-0 left-0 z-30 w-[min(272px,85vw)] overflow-y-auto border-r border-brand-navy/10 bg-surface px-3 py-5 lg:sticky lg:top-0 lg:block lg:h-dvh lg:w-auto`}
      >
        <Link href="/admin" className="block px-3 pb-5 font-display text-lg font-semibold tracking-tight text-brand-navy">
          MedSkills Catalyst
        </Link>
        <nav aria-label="Admin">
          {groups.map((g, i) => (
            <div key={g.label ?? i} className={i ? "mt-5" : ""}>
              {g.label && <p className="px-3 pb-1.5 text-xs font-semibold text-muted">{g.label}</p>}
              <ul className="space-y-0.5">
                {g.items.map((item) => {
                  const active = item === current;
                  const cls = `flex min-h-10 items-center gap-3 rounded-msc px-3 py-2 text-sm transition hover:bg-canvas ${active ? "font-semibold" : "font-medium text-ink/80"}`;
                  const style = active ? { background: item.tone.bg, color: item.tone.fg } : undefined;
                  const body = (
                    <>
                      <span style={{ color: item.tone.fg }}><HubIcon path={item.icon} /></span>
                      {item.name}
                      {item.external && <span className="ml-auto text-xs text-muted" aria-label="opens in a new tab">↗</span>}
                    </>
                  );
                  return (
                    <li key={item.name}>
                      {item.external ? (
                        <a href={item.href} target="_blank" rel="noopener noreferrer" className={cls}>{body}</a>
                      ) : item.plain ? (
                        <a href={item.href} className={cls}>{body}</a>
                      ) : (
                        <Link href={item.href} aria-current={active ? "page" : undefined} className={cls} style={style}>{body}</Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
      </aside>
      <div className="min-w-0">
        <header className="flex h-16 items-center gap-3 border-b border-brand-navy/10 px-4 lg:px-10">
          <button
            type="button"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            aria-controls="hub-rail"
            className="min-h-10 rounded-msc border border-brand-navy/15 px-3 text-sm font-medium lg:hidden"
          >
            Menu
          </button>
          <p className="min-w-0 flex-1 truncate text-sm font-semibold text-brand-navy">{current?.name ?? "Admin"}</p>
          {account}
        </header>
        {/* The calendar brings its own page margins. */}
        <main className={path.startsWith("/admin/content") ? "" : "mx-auto max-w-[1440px] px-4 py-7 lg:px-10"}>{children}</main>
      </div>
    </div>
  );
}
