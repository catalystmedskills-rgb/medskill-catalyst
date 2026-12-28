import type { StaffRole, WorkArea } from "@/src/generated/prisma/enums";
import { can, Permission } from "@/src/lib/permissions";

/** The calendar's earlier home. Until Buffer is connected here, it is still the only thing that writes to Buffer. */
export const CONTENT_CALENDAR_URL = "https://claude.ai/artifact/BKoRYhYFZimUXDNvmJ5xDi";

export type HubModule = {
  name: string;
  href: string;
  hint: string;
  permission: Permission;
  /** Set when follow-ups can be filed under this module. */
  area?: WorkArea;
  external?: boolean;
  /** Icon colour and its light background. */
  tone: { fg: string; bg: string };
  icon: string;
};

/** Single list behind the side menu, the dashboard directory and the inbox areas. */
export const HUB_MODULES: HubModule[] = [
  { name: "Leads", href: "/admin/leads", hint: "Pipeline and follow-ups", permission: Permission.LeadsView, area: "LEADS", tone: { fg: "#145fd0", bg: "#e7f1ff" }, icon: "M3 20v-2q0-5 7-5t7 5v2M10 3a4 4 0 1 1-.01 0M17 4q5 4 0 7M19 14q3 1 3 6" },
  { name: "Content", href: "/admin/content", hint: "Plan, shoots, calendar and approvals", permission: Permission.ContentView, area: "CONTENT", tone: { fg: "#7038cc", bg: "#f2eaff" }, icon: "M4 5h16v16H4zM4 10h16M8 3v4M16 3v4M8 14h2M14 14h2M8 17h2" },
  { name: "Hiring", href: "/admin/careers", hint: "Applications and interviews", permission: Permission.HiringView, area: "HIRING", tone: { fg: "#be3378", bg: "#ffeaf4" }, icon: "M3 7h18v13H3zM8 7V4h8v3M3 12q9 5 18 0M12 12v4" },
  { name: "Workshop", href: "/admin/workshop", hint: "Bookings and attendance", permission: Permission.WorkshopView, area: "WORKSHOP", tone: { fg: "#b3470a", bg: "#ffeddd" }, icon: "M3 4h18v13H3zM12 17v5M7 22l5-5 5 5M7 12l3-3 3 2 4-4" },
  { name: "Masterclass", href: "/admin/masterclass", hint: "Registrations and emails", permission: Permission.MasterclassView, area: "MASTERCLASS", tone: { fg: "#126799", bg: "#e0f5ff" }, icon: "M3 6h12v13H3zM15 10l6-3v11l-6-3z" },
  { name: "Alumni", href: "/admin/alumni", hint: "Graduate directory", permission: Permission.AlumniView, area: "ALUMNI", tone: { fg: "#96480d", bg: "#fff1ca" }, icon: "M2 9l10-5 10 5-10 5zM6 11v6q6 5 12 0v-6M22 9v8" },
  { name: "Credentials", href: "/admin/credentials", hint: "Certificates and letters", permission: Permission.CredentialsView, tone: { fg: "#1a7a50", bg: "#e4f6ee" }, icon: "M4 3h16v14h-4M8 17H4V3M8 7h8M12 10a4 4 0 1 0 .01 0M9 17v5l3-2 3 2v-5" },
  { name: "Invoices", href: "/admin-legacy", hint: "Billing and payments", permission: Permission.InvoicesView, area: "INVOICES", tone: { fg: "#b52d45", bg: "#ffe9e8" }, icon: "M5 3h14v18l-4-2-3 2-3-2-4 2zM9 8h6M9 12h6M9 16h3" },
];

export const modulesFor = (role: StaffRole) => HUB_MODULES.filter((m) => can(role, m.permission));

export const moduleForArea = (area: WorkArea) => HUB_MODULES.find((m) => m.area === area)!;

export const areasFor = (role: StaffRole): WorkArea[] => modulesFor(role).flatMap((m) => (m.area ? [m.area] : []));
