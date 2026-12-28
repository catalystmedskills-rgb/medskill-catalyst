import { db } from "@/src/lib/db";
import type { StaffUser } from "@/src/generated/prisma/client";
import { LeadStatus, ActivityType } from "@/src/generated/prisma/enums";
import { can, Permission } from "@/src/lib/permissions";
import { leadScope, leadWhere } from "./scope";

type Actor = Pick<StaffUser, "id" | "role">;

/**
 * Funnel transitions (docs/CRM_ARCHITECTURE.md §1.5).
 * LOST is reachable from any non-terminal stage and requires a reason.
 * LOST → NEW allows re-opening a lead.
 * CONVERTED is set by the enrollment/payment pipeline (Phase 2), but a
 * manual override is allowed from LINK_SENT for offline payments.
 */
export const ALLOWED: Record<LeadStatus, LeadStatus[]> = {
  NEW: [LeadStatus.CONTACTED, LeadStatus.DISCOVERY_CALL, LeadStatus.LOST],
  CONTACTED: [LeadStatus.DISCOVERY_CALL, LeadStatus.QUALIFIED, LeadStatus.LOST],
  DISCOVERY_CALL: [LeadStatus.QUALIFIED, LeadStatus.CONTACTED, LeadStatus.LOST],
  QUALIFIED: [LeadStatus.LINK_SENT, LeadStatus.LOST],
  LINK_SENT: [LeadStatus.CONVERTED, LeadStatus.QUALIFIED, LeadStatus.LOST],
  CONVERTED: [],
  LOST: [LeadStatus.NEW],
};

export class LeadServiceError extends Error {}

export async function transitionLead(
  actor: Actor,
  leadId: bigint,
  to: LeadStatus,
  reason?: string,
) {
  const mine = await leadWhere(actor);
  return db.$transaction(async (tx) => {
    const lead = await tx.lead.findFirst({ where: { AND: [{ id: leadId }, mine] } });
    if (!lead) throw new LeadServiceError("Lead not found");
    if (lead.status === to) return lead;

    if (!ALLOWED[lead.status].includes(to)) {
      throw new LeadServiceError(`Cannot move a ${lead.status} lead to ${to}`);
    }
    if (to === LeadStatus.LOST && !reason?.trim()) {
      throw new LeadServiceError("Marking a lead LOST requires a reason");
    }

    const updated = await tx.lead.update({
      where: { id: leadId },
      data: {
        status: to,
        lost_reason: to === LeadStatus.LOST ? reason!.trim() : null,
        updated_at: new Date(),
      },
    });

    await tx.activity.create({
      data: {
        type: ActivityType.STATUS_CHANGE,
        body:
          `${lead.status} → ${to}` +
          (to === LeadStatus.LOST ? ` — ${reason!.trim()}` : ""),
        lead_id: leadId,
        actor_id: actor.id,
      },
    });

    await tx.auditLog.create({
      data: {
        actor_id: actor.id,
        action: "lead.transition",
        entity_type: "lead",
        entity_id: leadId.toString(),
        before: { status: lead.status },
        after: { status: to, lost_reason: to === LeadStatus.LOST ? reason : null },
      },
    });

    return updated;
  });
}

export async function addLeadActivity(
  actor: Actor,
  leadId: bigint,
  type: "NOTE" | "CALL",
  body: string,
) {
  const lead = await db.lead.findFirst({ where: { AND: [{ id: leadId }, await leadWhere(actor)] }, select: { id: true } });
  if (!lead) throw new LeadServiceError("Lead not found");

  return db.activity.create({
    data: {
      type: type === "CALL" ? ActivityType.CALL : ActivityType.NOTE,
      body,
      lead_id: leadId,
      actor_id: actor.id,
    },
  });
}

/**
 * Gives leads to someone, or to nobody (null). Open follow-ups the previous
 * owner had on them move too, so the old owner loses sight of the lead and the
 * new one gets the whole job.
 */
export async function assignLeads(actor: Actor, leadIds: bigint[], staffId: string | null) {
  if ((await leadScope(actor)) === "own" || !can(actor.role, Permission.WorkEdit)) throw new LeadServiceError("Only a sales manager or an admin can assign leads");
  const mine = await leadWhere(actor);
  return db.$transaction(async (tx) => {
    const target = staffId ? await tx.staffUser.findUnique({ where: { id: staffId } }) : null;
    if (staffId && (!target?.is_active || !can(target.role, Permission.WorkEdit))) throw new LeadServiceError("Choose an active staff member who can work on leads");
    for (const id of [...new Set(leadIds)].sort((a, b) => (a < b ? -1 : 1))) {
      const lead = await tx.lead.findFirst({ where: { AND: [{ id }, mine] } });
      if (!lead) throw new LeadServiceError("Lead not found");
      if (lead.assigned_to_id === staffId) continue;
      await tx.lead.update({ where: { id }, data: { assigned_to_id: staffId, updated_at: new Date() } });
      await tx.workItem.updateMany({ where: { lead_id: id, completed_at: null, owner_id: lead.assigned_to_id }, data: { owner_id: staffId, version: { increment: 1 } } });
      await tx.activity.create({ data: { type: ActivityType.SYSTEM, body: target ? `Assigned to ${target.name}` : "Unassigned", lead_id: id, actor_id: actor.id } });
      await tx.auditLog.create({ data: { actor_id: actor.id, action: "lead.assign", entity_type: "lead", entity_id: id.toString(), before: { assigned_to_id: lead.assigned_to_id }, after: { assigned_to_id: staffId } } });
    }
  });
}
