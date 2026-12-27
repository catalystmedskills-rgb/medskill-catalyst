import { getStaff } from "@/src/lib/auth";
import { adminAuthMode } from "@/src/lib/auth-mode";
import { can, Permission } from "@/src/lib/permissions";
import { CareersAdminDashboard } from "./careers-client";

export const dynamic = "force-dynamic";

export default async function CareersPage() {
  const me = await getStaff();
  if (!me) return null;
  if (!can(me.role, Permission.HiringView)) return <p className="text-sm text-danger">You do not have access to hiring.</p>;
  return <CareersAdminDashboard staffSession={adminAuthMode() === "clerk"} />;
}
