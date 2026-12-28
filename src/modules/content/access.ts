import "server-only";
import { db } from "@/src/lib/db";
import type { StaffUser } from "@/src/generated/prisma/client";
import { can, Permission } from "@/src/lib/permissions";
import { CredentialError } from "@/src/modules/credentials/errors";
import { MEMBER_ROLES, type Right } from "./plan-rules";

export type ContentActor = Pick<StaffUser, "id" | "role">;
export type Access = { rights: Set<Right>; /** Set for speakers: they see only their own items. "" means no speaker is linked yet. */ speakerId: string | null };

/** What this person may do in content. A content job, when set, replaces the default for their staff role. */
export async function accessOf(actor: ContentActor): Promise<Access> {
  const everything = { rights: new Set(MEMBER_ROLES.manager.rights), speakerId: null };
  if (can(actor.role, Permission.StaffManage)) return everything;
  if (!can(actor.role, Permission.ContentView)) return { rights: new Set(), speakerId: "" };
  const [member, speaker, approver] = await Promise.all([
    db.contentMember.findUnique({ where: { staff_id: actor.id } }),
    db.contentSpeaker.findUnique({ where: { staff_id: actor.id }, select: { id: true } }),
    db.contentApprover.findFirst({ where: { staff_id: actor.id, approved: true }, select: { staff_id: true } }),
  ]);
  if (!member && can(actor.role, Permission.ContentEdit)) return everything;
  // Someone linked to a speaker can always record. If that is all they do here, they see only their own videos;
  // a founder who also approves has to see the whole plan.
  const rights = new Set<Right>([...(member ? (MEMBER_ROLES[member.role]?.rights ?? []) : []), ...(speaker ? MEMBER_ROLES.speaker.rights : [])]);
  const onlySpeaks = member ? member.role === "speaker" : !!speaker;
  return { rights, speakerId: onlySpeaks && !approver ? (speaker?.id ?? "") : null };
}

export const NO_RIGHT = "Your role can read this but not change it.";
export function need(access: Access, ...any: Right[]) {
  if (!any.some((r) => access.rights.has(r))) throw new CredentialError(NO_RIGHT, "NOT_ALLOWED");
}
