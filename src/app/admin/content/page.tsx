import type { Metadata } from "next";
import { getStaff } from "@/src/lib/auth";
import { can, Permission } from "@/src/lib/permissions";
import { calendarReady, contentState } from "@/src/modules/content/service";
import { CONTENT_CALENDAR_URL } from "@/src/modules/hub/modules";
import { ContentCalendar } from "./calendar";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Content | MedSkills admin", robots: { index: false, follow: false } };

export default async function ContentPage() {
  const staff = await getStaff();
  if (!staff || !can(staff.role, Permission.ContentView)) return <p className="p-8 text-muted">Your role cannot open the content calendar.</p>;
  if (!(await calendarReady())) {
    return (
      <p className="p-8 text-muted">
        The content calendar has not moved here yet.{" "}
        <a className="font-semibold text-brand-blue underline" href={CONTENT_CALENDAR_URL} target="_blank" rel="noreferrer">Open the current calendar</a>
      </p>
    );
  }
  return <ContentCalendar initial={await contentState(staff)} claudeUrl={CONTENT_CALENDAR_URL} />;
}
