"use client";

import { useActionState, useState } from "react";
import { saveWorkAction, type WorkFormState } from "./actions";

type Values = { area: string; title: string; nextStep: string; dueOn: string; ownerId: string; notes: string };

const field = "mt-1 w-full rounded-msc border border-brand-navy/15 bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand-blue focus:ring-2 focus:ring-brand-blue/20 disabled:bg-canvas";
const label = "block text-xs font-semibold text-muted";

export function WorkForm({
  areas,
  owners,
  initial,
  back,
  id,
  version,
  leadId,
  currentOwner,
  readOnly = false,
}: {
  areas: { value: string; label: string }[];
  owners: { id: string; name: string; areas: string[] }[];
  initial: Values;
  back: string;
  id?: string;
  version?: number;
  leadId?: string;
  /** Kept as a choice even if this person was since deactivated. */
  currentOwner?: { id: string; name: string } | null;
  readOnly?: boolean;
}) {
  const [state, action, pending] = useActionState<WorkFormState, FormData>(saveWorkAction, {});
  // Controlled, so a refused save keeps what was typed.
  const [v, setV] = useState(initial);
  const set = (k: keyof Values) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });
  const choices = owners.filter((o) => o.areas.includes(v.area));
  if (currentOwner && !choices.some((o) => o.id === currentOwner.id)) choices.unshift({ ...currentOwner, areas: [] });

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="back" value={back} />
      {id && <input type="hidden" name="id" value={id} />}
      {version !== undefined && <input type="hidden" name="version" value={version} />}
      {leadId && <input type="hidden" name="leadId" value={leadId} />}
      <fieldset disabled={readOnly || pending} className="space-y-3">
        {areas.length === 1 ? (
          <input type="hidden" name="area" value={v.area} />
        ) : (
          <label className={label}>
            Area
            <select name="area" value={v.area} onChange={set("area")} className={field}>
              {areas.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
            </select>
          </label>
        )}
        <label className={label}>
          Name or reference
          <input name="title" required maxLength={120} value={v.title} onChange={set("title")} className={field} />
        </label>
        <label className={label}>
          Next step
          <input name="nextStep" required maxLength={200} value={v.nextStep} onChange={set("nextStep")} className={field} />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={label}>
            Due date (India time)
            <input type="date" name="dueOn" required value={v.dueOn} onChange={set("dueOn")} className={field} />
          </label>
          <label className={label}>
            Owner
            <select name="ownerId" value={choices.some((o) => o.id === v.ownerId) ? v.ownerId : ""} onChange={set("ownerId")} className={field}>
              <option value="">Unassigned</option>
              {choices.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </label>
        </div>
        <label className={label}>
          Notes (staff only, left out of exports)
          <textarea name="notes" rows={3} maxLength={4000} value={v.notes} onChange={set("notes")} className={field} />
        </label>
      </fieldset>
      {state.error && <p role="alert" className="text-sm font-medium text-danger">{state.error}</p>}
      {!readOnly && (
        <button disabled={pending} className="min-h-10 rounded-pill bg-brand-blue px-5 text-sm font-semibold text-white transition hover:bg-emerald-dark disabled:opacity-60">
          {pending ? "Saving…" : "Save follow-up"}
        </button>
      )}
    </form>
  );
}
