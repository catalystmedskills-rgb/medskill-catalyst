import "server-only";
import { z } from "zod";
import { db } from "@/src/lib/db";
import type { StaffUser } from "@/src/generated/prisma/client";
import { can, Permission } from "@/src/lib/permissions";
import { CredentialError } from "@/src/modules/credentials/errors";

/** Departments in use. A label for grouping people; it grants nothing by itself. */
export const DEPARTMENTS = ["Founders", "Marketing", "Creative", "Sales", "Finance", "Operations"] as const;
export const WORK_SCOPES = { own: "Only their own work", team: "People who report to them", department: "Their department", org: "Everyone" } as const;
export const LEAD_SCOPES = { own: "Only leads assigned to them", team: "Their team’s leads and unassigned ones", all: "All leads" } as const;

export type Actor = Pick<StaffUser, "id" | "role">;
export const isAdmin = (a: Actor) => can(a.role, Permission.StaffManage);

/** Everyone below this person, at any depth. */
export async function reportsOf(staffId: string): Promise<string[]> {
  const rows = await db.staffProfile.findMany({ where: { manager_id: { not: null } }, select: { staff_id: true, manager_id: true } });
  const found = new Set<string>();
  for (let next = [staffId]; next.length; ) {
    next = rows.filter((r) => next.includes(r.manager_id!) && !found.has(r.staff_id) && r.staff_id !== staffId).map((r) => r.staff_id);
    next.forEach((id) => found.add(id));
  }
  return [...found];
}

export type Scope = { level: keyof typeof WORK_SCOPES; /** null means everyone. */ ids: string[] | null };

/** Whose work this person may look at. Always includes themselves. */
export async function workScope(actor: Actor): Promise<Scope> {
  if (isAdmin(actor)) return { level: "org", ids: null };
  const me = await db.staffProfile.findUnique({ where: { staff_id: actor.id } });
  const level = (me?.work_scope ?? "own") as Scope["level"];
  if (level === "org") return { level, ids: null };
  if (level === "own") return { level, ids: [actor.id] };
  const ids = new Set([actor.id, ...(await reportsOf(actor.id))]);
  if (level === "department" && me?.department) {
    for (const p of await db.staffProfile.findMany({ where: { department: me.department }, select: { staff_id: true } })) ids.add(p.staff_id);
  }
  return { level, ids: [...ids] };
}

export const profileSchema = z.object({
  staffId: z.string().min(1),
  department: z.string().trim().max(60),
  designation: z.string().trim().max(120),
  managerId: z.string().min(1).nullable(),
  workScope: z.enum(["own", "team", "department", "org"]),
  leadScope: z.enum(["own", "team", "all"]),
});

export async function saveProfile(actor: Actor, raw: z.input<typeof profileSchema>) {
  if (!isAdmin(actor)) throw new CredentialError("Only an admin can change what people can see.", "NOT_ALLOWED");
  const p = profileSchema.parse(raw);
  if (!(await db.staffUser.findUnique({ where: { id: p.staffId } }))) throw new CredentialError("Staff member not found.", "NOT_FOUND");
  if (p.managerId) {
    if (p.managerId === p.staffId || (await reportsOf(p.staffId)).includes(p.managerId)) throw new CredentialError("That person already reports to them. Choose someone else as manager.");
    if (!(await db.staffUser.findUnique({ where: { id: p.managerId } }))?.is_active) throw new CredentialError("Choose an active manager.");
  }
  const data = { department: p.department, designation: p.designation, manager_id: p.managerId, work_scope: p.workScope, lead_scope: p.leadScope };
  return db.$transaction(async (tx) => {
    const before = await tx.staffProfile.findUnique({ where: { staff_id: p.staffId } });
    const after = await tx.staffProfile.upsert({ where: { staff_id: p.staffId }, create: { staff_id: p.staffId, ...data }, update: data });
    await tx.auditLog.create({ data: { actor_id: actor.id, action: "staff.profile", entity_type: "staff_user", entity_id: p.staffId, before: before ?? undefined, after } });
    return after;
  });
}
