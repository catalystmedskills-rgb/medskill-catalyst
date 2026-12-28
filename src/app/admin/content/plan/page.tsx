import type { Metadata } from "next";
import { getStaff } from "@/src/lib/auth";
import { can, Permission } from "@/src/lib/permissions";
import { planState } from "@/src/modules/content/plan";
import { calendarReady } from "@/src/modules/content/service";
import { Workspace } from "./workspace";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Content planning | MedSkills admin", robots: { index: false, follow: false } };

export default async function PlanPage() {
  const staff = await getStaff();
  if (!staff || !can(staff.role, Permission.ContentView)) return <p className="p-8 text-muted">Your role cannot open content planning.</p>;
  if (!(await calendarReady())) return <p className="p-8 text-muted">Content planning has not been switched on yet.</p>;
  return <Workspace initial={await planState(staff)} />;
}
