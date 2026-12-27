import { db } from "@/src/lib/db";
import type { Prisma, StaffUser } from "@/src/generated/prisma/client";
import { StaffRole } from "@/src/generated/prisma/enums";
import { can, Permission } from "@/src/lib/permissions";
import { reportsOf } from "@/src/modules/workspace/people";

type Actor = Pick<StaffUser, "id" | "role">;

/** Admins and Accounts work across every lead. Anyone else has the scope an admin gave them; without one, only their own leads. */
export async function leadScope(actor: Actor): Promise<"own" | "team" | "all"> {
  if (can(actor.role, Permission.StaffManage) || actor.role === StaffRole.ACCOUNTS) return "all";
  return ((await db.staffProfile.findUnique({ where: { staff_id: actor.id } }))?.lead_scope ?? "own") as "own" | "team" | "all";
}

/** The filter every read of leads goes through: lists, search, counts, exports, single records and their follow-ups. */
export async function leadWhere(actor: Actor): Promise<Prisma.LeadWhereInput> {
  const scope = await leadScope(actor);
  if (scope === "all") return {};
  if (scope === "own") return { assigned_to_id: actor.id };
  return { OR: [{ assigned_to_id: null }, { assigned_to_id: { in: [actor.id, ...(await reportsOf(actor.id))] } }] };
}
