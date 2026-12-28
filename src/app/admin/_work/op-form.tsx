"use client";

import { useState, type ReactNode } from "react";
import { useOp } from "./op";
import { field, primary, quiet, Said } from "./ui-basics";

export type Field = { name: string; label: string; type?: "text" | "textarea" | "datetime-local" | "number" | "select" | "checkbox" | "many"; required?: boolean; options?: { value: string; label: string }[]; value?: string | number | boolean | string[]; hint?: string };

/** A button that does one thing, asking for the few details it needs in place. */
export function OpForm({ label, body, fields = [], url, tone = "quiet", submit, success, open: initially = false, children }: { label: string; body: object; fields?: Field[]; url?: string; tone?: "primary" | "quiet" | "danger"; submit?: string; success?: string; open?: boolean; children?: ReactNode }) {
  const { run, busy, said } = useOp(url);
  const [open, setOpen] = useState(initially);
  const cls = tone === "primary" ? primary : tone === "danger" ? `${quiet} !text-danger` : quiet;
  if (!fields.length) return <span className="inline-flex flex-col gap-2"><button type="button" disabled={busy} className={cls} onClick={() => run(body, success)}>{busy ? "Saving…" : label}</button><Said said={said} /></span>;
  if (!open) return <span className="inline-flex flex-col gap-2"><button type="button" className={cls} onClick={() => setOpen(true)}>{label}</button>{said?.ok && <Said said={said} />}</span>;
  return (
    <form
      className="w-full space-y-3 rounded-msc-md border border-brand-navy/15 bg-canvas/60 p-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const values = Object.fromEntries(fields.map((f) => [f.name, f.type === "checkbox" ? data.get(f.name) === "on" : f.type === "number" ? Number(data.get(f.name)) : f.type === "many" ? data.getAll(f.name).map(String) : String(data.get(f.name) ?? "") || (f.type === "select" && !f.required ? null : "")]));
        const r = await run({ ...body, ...values }, success);
        if (r?.ok) setOpen(false);
      }}
    >
      {children}
      {fields.map((f, i) => {
        const id = `${label}-${f.name}`.replace(/\W+/g, "-");
        if (f.type === "checkbox") return <label key={f.name} className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" name={f.name} defaultChecked={!!f.value} className="h-5 w-5 accent-brand-blue" />{f.label}</label>;
        if (f.type === "many") return (
          <fieldset key={f.name}><legend className="text-sm font-medium text-ink">{f.label}</legend>
            <div className="mt-1 flex flex-wrap gap-x-5">{f.options?.map((o) => <label key={o.value} className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" name={f.name} value={o.value} defaultChecked={Array.isArray(f.value) && f.value.includes(o.value)} className="h-5 w-5 accent-brand-blue" />{o.label}</label>)}</div>
          </fieldset>
        );
        return (
          <div key={f.name}>
            <label htmlFor={id} className="mb-1 block text-sm font-medium text-ink">{f.label}</label>
            {f.type === "textarea" ? <textarea id={id} name={f.name} rows={3} required={f.required} autoFocus={i === 0} defaultValue={f.value as string} className={`${field} py-2`} />
              : f.type === "select" ? <select id={id} name={f.name} required={f.required} defaultValue={(f.value as string) ?? ""} className={field}>{!f.options?.some((o) => o.value === "") && <option value="">{f.required ? "Choose" : "None"}</option>}{f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
              : <input id={id} name={f.name} type={f.type ?? "text"} required={f.required} defaultValue={f.value as string} className={field} />}
            {f.hint && <p className="mt-1 text-xs text-muted">{f.hint}</p>}
          </div>
        );
      })}
      <Said said={said && !said.ok ? said : null} />
      <div className="flex flex-wrap gap-2">
        <button disabled={busy} className={primary}>{busy ? "Saving…" : (submit ?? label)}</button>
        <button type="button" className={quiet} onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
}
