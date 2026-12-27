"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AuthError, requirePermission } from "@/src/lib/auth";
import { Permission } from "@/src/lib/permissions";
import { createWork, setWorkDone, updateWork, WorkError, workInputSchema } from "@/src/modules/hub/work";

export type WorkFormState = { error?: string };

/** Only ever return to our own admin pages. */
function backTo(form: FormData): string {
  const back = String(form.get("back") ?? "");
  return /^\/admin\/(work|leads\/\d+)(\?[^#\\]*)?$/.test(back) ? back : "/admin/work";
}

function message(err: unknown): string {
  if (err instanceof WorkError || err instanceof AuthError) return err.message;
  console.error("[work action]", err);
  return "Something went wrong. Nothing was saved.";
}

export async function saveWorkAction(_: WorkFormState, form: FormData): Promise<WorkFormState> {
  const text = (k: string) => String(form.get(k) ?? "");
  try {
    const actor = await requirePermission(Permission.WorkEdit);
    const parsed = workInputSchema.safeParse({
      area: text("area"),
      title: text("title"),
      nextStep: text("nextStep"),
      dueOn: text("dueOn"),
      ownerId: text("ownerId") || null,
      notes: text("notes") || null,
    });
    if (!parsed.success) return { error: parsed.error.issues[0].message };
    const id = text("id");
    if (id) {
      const version = Number(text("version"));
      if (!Number.isInteger(version)) return { error: "Reopen this follow-up and try again." };
      await updateWork(actor, id, version, parsed.data);
    } else {
      const leadId = text("leadId");
      if (leadId && !/^\d{1,18}$/.test(leadId)) return { error: "Lead not found" };
      await createWork(actor, parsed.data, leadId ? BigInt(leadId) : null);
    }
  } catch (err) {
    return { error: message(err) };
  }
  revalidatePath("/admin", "layout");
  redirect(backTo(form));
}

export async function setDoneAction(form: FormData): Promise<void> {
  const back = backTo(form);
  let error: string | undefined;
  try {
    const actor = await requirePermission(Permission.WorkEdit);
    await setWorkDone(actor, String(form.get("id") ?? ""), form.get("done") === "true");
  } catch (err) {
    error = message(err);
  }
  revalidatePath("/admin", "layout");
  redirect(error ? `${back}${back.includes("?") ? "&" : "?"}error=${encodeURIComponent(error)}` : back);
}
