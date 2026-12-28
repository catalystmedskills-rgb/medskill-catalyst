"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

export const VIEWS = { plan: "Planning", shoots: "Shoots", production: "Production", automations: "Automations", results: "Results", setup: "Setup" } as const;
export type View = keyof typeof VIEWS;

/** One menu for all of content. The calendar keeps its own screens under its tab. */
export function ContentNav() {
  const path = usePathname();
  const view = useSearchParams()?.get("view") ?? "plan";
  const planning = path === "/admin/content/plan";
  const tab = (href: string, name: string, on: boolean) => <Link key={name} href={href} aria-current={on ? "page" : undefined}>{name}</Link>;
  const views = Object.entries(VIEWS).map(([k, name]) => tab(`/admin/content/plan${k === "plan" ? "" : `?view=${k}`}`, name, planning && view === k));
  return (
    <nav className="tabs" aria-label="Content">
      {views.slice(0, 3)}
      {tab("/admin/content", "Calendar", path === "/admin/content")}
      {views.slice(3)}
    </nav>
  );
}
