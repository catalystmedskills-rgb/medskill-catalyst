import { db } from "@/src/lib/db";
import type { StaffUser } from "@/src/generated/prisma/client";
import { can, Permission } from "@/src/lib/permissions";
import { MASTERCLASS_EVENT } from "@/src/modules/masterclass/event";
import { EVENT as WORKSHOP_EVENT } from "@/src/modules/workshop/event";
import { whatsappReady } from "@/src/modules/workshop/whatsapp";
import { awaitingApproval } from "@/src/modules/content/service";
import { leadScope } from "@/src/modules/leads/scope";
import { istDay } from "./work";

export type Signal = { module: string; label: string; count: number; href: string };

/**
 * Things in the live tables that are waiting on someone. Each is a plain count
 * of an existing state, read-only, and limited to what the role can open.
 */
export async function attentionSignals({ id, role }: Pick<StaffUser, "id" | "role">, now = new Date()): Promise<Signal[]> {
  const today = new Date(`${istDay(now)}T00:00:00Z`);
  const checks: [Permission, string, string, string, () => Promise<number>][] = [
    [Permission.LeadsView, "Leads", "New leads with no owner", "/admin/leads?status=NEW&owner=none", async () =>
      (await leadScope({ id, role })) === "own" ? 0 : db.lead.count({ where: { status: "NEW", assigned_to_id: null } })],
    [Permission.ContentView, "Content", "Posts waiting for approval", "/admin/content#review", awaitingApproval],
    [Permission.HiringView, "Hiring", "Applications not reviewed yet", "/admin/careers", () =>
      db.careerApplication.count({ where: { status: "New" } })],
    [Permission.WorkshopView, "Workshop", "Workshop messages due to send", "/admin/workshop", async () =>
      process.env.FOUNDATION_ENABLED !== "true"
        ? 0
        : db.workshopMessage.count({
            where: {
              sent: null,
              attempts: { lt: 8 },
              due: { lte: now },
              booking: { event: WORKSHOP_EVENT, paid: { not: null }, refunded: null },
              ...(whatsappReady() ? {} : { NOT: { kind: { startsWith: "wa_" } } }),
            },
          })],
    [Permission.MasterclassView, "Masterclass", "Confirmation emails that failed", "/admin/masterclass?email=FAILED", () =>
      db.masterclassRegistration.count({ where: { event_key: MASTERCLASS_EVENT.key, email_status: "FAILED" } })],
    [Permission.CredentialsView, "Credentials", "Credentials that failed to issue", "/admin/credentials", () =>
      db.credential.count({ where: { status: "FAILED" } })],
    [Permission.InvoicesView, "Invoices", "Invoices past their due date, not marked paid", "/admin-legacy", () =>
      db.invoice.count({ where: { due_date: { lt: today }, status: { not: "paid" } } })],
  ];
  const signals = await Promise.all(
    checks.filter(([p]) => can(role, p)).map(async ([, module, label, href, count]) => ({ module, label, href, count: await count() })),
  );
  return signals.filter((s) => s.count > 0);
}
