"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireStaff, AuthError } from "@/src/lib/auth";
import { StaffRole } from "@/src/generated/prisma/enums";
import { transitionSchema, noteSchema, assignSchema } from "@/src/modules/leads/schemas";
import {
  transitionLead,
  addLeadActivity,
  assignLeads,
  LeadServiceError,
} from "@/src/modules/leads/service";

function errorMessage(err: unknown): string {
  if (err instanceof LeadServiceError || err instanceof AuthError) return err.message;
  console.error("[admin action]", err);
  return "Something went wrong";
}

export async function transitionLeadAction(formData: FormData): Promise<void> {
  const leadId = String(formData.get("leadId") ?? "");
  try {
    const staff = await requireStaff(StaffRole.COUNSELOR);
    const input = transitionSchema.parse({
      leadId,
      to: formData.get("to"),
      reason: formData.get("reason") || undefined,
    });
    await transitionLead(staff, BigInt(input.leadId), input.to, input.reason);
  } catch (err) {
    redirect(`/admin/leads/${leadId}?error=${encodeURIComponent(errorMessage(err))}`);
  }
  revalidatePath(`/admin/leads/${leadId}`);
  revalidatePath("/admin/leads");
  revalidatePath("/admin");
}

export async function addNoteAction(formData: FormData): Promise<void> {
  const leadId = String(formData.get("leadId") ?? "");
  try {
    const staff = await requireStaff(StaffRole.COUNSELOR);
    const input = noteSchema.parse({
      leadId,
      type: formData.get("type"),
      body: formData.get("body"),
    });
    await addLeadActivity(staff, BigInt(input.leadId), input.type, input.body);
  } catch (err) {
    redirect(`/admin/leads/${leadId}?error=${encodeURIComponent(errorMessage(err))}`);
  }
  revalidatePath(`/admin/leads/${leadId}`);
}

export async function assignLeadAction(formData: FormData): Promise<void> {
  const leadId = String(formData.get("leadId") ?? "");
  try {
    const staff = await requireStaff(StaffRole.COUNSELOR);
    const input = assignSchema.parse({
      leadId,
      staffId: formData.get("staffId") || null,
    });
    await assignLeads(staff, [BigInt(input.leadId)], input.staffId);
  } catch (err) {
    redirect(`/admin/leads/${leadId}?error=${encodeURIComponent(errorMessage(err))}`);
  }
  revalidatePath("/admin", "layout");
  redirect(`/admin/leads`);
}

/** Several leads at once, from the list. */
export async function assignSelectedAction(formData: FormData): Promise<void> {
  const back = new URLSearchParams(String(formData.get("back") ?? ""));
  back.delete("error");
  back.delete("notice");
  try {
    const staff = await requireStaff(StaffRole.COUNSELOR);
    const ids = formData.getAll("lead").map(String).filter((id) => /^\d{1,18}$/.test(id));
    const to = String(formData.get("staffId") ?? "");
    if (!ids.length) throw new LeadServiceError("Tick the leads to assign first");
    if (!to) throw new LeadServiceError("Choose who gets them");
    await assignLeads(staff, ids.map(BigInt), to === "none" ? null : to);
    back.set("notice", `${ids.length} ${ids.length === 1 ? "lead" : "leads"} ${to === "none" ? "unassigned" : "assigned"}`);
  } catch (err) {
    back.set("error", errorMessage(err));
  }
  revalidatePath("/admin", "layout");
  redirect(`/admin/leads?${back}`);
}
