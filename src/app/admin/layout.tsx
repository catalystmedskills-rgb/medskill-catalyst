import type { ReactNode } from "react";
import { ClerkProvider } from "@clerk/nextjs";
import { staffGate } from "@/src/lib/auth";
import { adminAuthMode } from "@/src/lib/auth-mode";
import { can, Permission, ROLE_LABELS } from "@/src/lib/permissions";
import { logoutAction } from "./auth-actions";
import { AdminLogin } from "./login-form";
import { DevLogin } from "./dev-login";
import { ClerkAccountMenu, NotAuthorized } from "./clerk-ui";
import { accessOf } from "@/src/modules/content/access";
import { workScope } from "@/src/modules/workspace/people";
import { freshUnread } from "@/src/modules/workspace/session";
import { modulesFor } from "@/src/modules/hub/modules";
import { ICONS } from "./hub-icon";
import { HubShell, type NavGroup } from "./hub-nav";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const mode = process.env.ADMIN_AUTH_MODE === "dev" ? "dev" : adminAuthMode();
  const content = await AdminShell({ children, mode });
  // ClerkProvider only in clerk mode: in passcode mode there are no Clerk keys
  // and nothing on the page should try to load Clerk.
  return mode === "clerk" ? <ClerkProvider>{content}</ClerkProvider> : content;
}

async function AdminShell({ children, mode }: { children: ReactNode; mode: "passcode" | "clerk" | "dev" }) {
  const gate = await staffGate();

  if (!gate.ok) {
    // A backend failure is not a login failure. Re-prompting here would hide a
    // database outage behind what looks like a rejected login.
    if (gate.reason === "forbidden") return <NotAuthorized message={gate.message} clerk={mode === "clerk"} />;
    if (mode === "dev") return <DevLogin />;
    // Clerk mode: middleware redirects signed-out users before we get here; if
    // a request slips through, the passcode form is NOT shown (it no longer
    // grants access in this mode).
    if (mode === "clerk") return <NotAuthorized message="Sign in to continue." clerk />;
    return <AdminLogin backendDown={gate.reason === "backend"} />;
  }
  const staff = gate.staff;

  const brand = { fg: "#00589E", bg: "#E8F2FB" };
  const [scope, access, unread] = await Promise.all([workScope(staff), accessOf(staff), freshUnread(staff)]);
  const speaks = access.speakerId || access.rights.has("raw") || access.rights.has("plan");
  const groups: NavGroup[] = [
    {
      items: [
        { name: "My work", href: "/admin", icon: ICONS.check, tone: brand, tab: true },
        ...(speaks ? [{ name: "Recordings", href: "/admin/recordings", icon: ICONS.camera, tone: brand, tab: true }] : []),
        ...(scope.level === "own" ? [] : [{ name: "My team", href: "/admin/team", icon: ICONS.people, tone: brand, tab: true }]),
        ...(can(staff.role, Permission.PaymentsManage) ? [{ name: "Payments", href: "/admin/finance", icon: ICONS.rupee, tone: brand, tab: !speaks }] : []),
        { name: "Notifications", href: "/admin/notifications", icon: ICONS.bell, tone: brand, badge: unread, tab: true },
        { name: "Work inbox", href: "/admin/work", icon: ICONS.inbox, tone: brand },
        { name: "Business", href: "/admin/business", icon: ICONS.business, tone: brand },
      ],
    },
    {
      label: "Workspace",
      items: modulesFor(staff.role).map((m) => ({
        name: m.name,
        href: m.href,
        icon: m.icon,
        tone: m.tone,
        external: m.external,
        plain: m.href === "/admin-legacy",
      })),
    },
  ];
  if (mode !== "passcode" && can(staff.role, Permission.StaffManage)) {
    groups.push({ label: "Administration", items: [{ name: "Team access", href: "/admin/staff", icon: ICONS.team, tone: { fg: "#485692", bg: "#ecefff" } }] });
  }

  return (
    <HubShell
      groups={groups}
      account={
        <>
          <span className="hidden text-xs text-muted sm:block">
            {staff.name} · {ROLE_LABELS[staff.role]}
            {mode === "dev" && <span className="ml-1 font-semibold text-warning">(dev identity)</span>}
          </span>
          {mode === "clerk" ? (
            <ClerkAccountMenu />
          ) : (
            <form action={logoutAction}>
              <button type="submit" className="min-h-10 rounded-msc px-3 text-sm font-medium text-muted transition hover:bg-canvas hover:text-ink">
                Sign out
              </button>
            </form>
          )}
        </>
      }
    >
      {children}
    </HubShell>
  );
}
