"use client";

import { createContext, useContext } from "react";
import { BRAND_PATHS } from "../brand-icons";
import type { PlanItem, PlanState } from "@/src/modules/content/plan";
import { DATE_BASES, datePresets, istDate, slotMs, STEPS, stepLabel, withinDates, type DateBasis, type Right, type Step } from "@/src/modules/content/plan-rules";

export type Item = PlanItem;
export type State = PlanState;

// ── Server ─────────────────────────────────────────────────────────
async function request(url: string, init?: RequestInit) {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw Error("You seem to be offline. Nothing was saved.");
  }
  const body = await res.json().catch(() => null);
  if (!res.ok || !body) throw Error(res.status === 401 ? "You were signed out. Reload the page and sign in." : body?.issues?.[0]?.message || body?.error || "The server didn’t answer. Try again.");
  return body;
}
const send = (url: string, body: object) => request(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const PLAN = "/api/admin/content/plan";

export const load = (): Promise<State> => request(PLAN, { cache: "no-store" });
export const loadVersion = (item: string, n: number) => request(`${PLAN}?item=${encodeURIComponent(item)}&version=${n}`, { cache: "no-store" });
/** Final decisions, comments and scheduling belong to the calendar; everything else to planning. */
export async function perform(op: { op: string } & Record<string, unknown>): Promise<State> {
  if (/^(post|comment)\./.test(op.op)) {
    await send("/api/admin/content", op);
    return load();
  }
  return send(PLAN, op);
}

/** The file goes straight to private storage; the server then checks it before it can be used. */
export async function upload(file: File): Promise<{ id: string; type: string; name: string }> {
  const { id, url } = await send("/api/admin/content/media", { name: file.name, type: file.type, size: file.size });
  const res = await fetch(url, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
  if (!res.ok) throw Error("The file could not be stored. Try again.");
  return send(`/api/admin/content/media/${id}`, {});
}
export const mediaUrl = (id: string) => `/api/admin/content/media/${encodeURIComponent(id)}`;

// ── Shared state ───────────────────────────────────────────────────
export type Ctx = {
  s: State;
  busy: boolean;
  /** Runs one change. Resolves to the new state, or null when it was refused (the reason is shown). */
  act: (op: { op: string } & Record<string, unknown>, done?: string) => Promise<State | null>;
  say: (message: string, bad?: boolean) => void;
  can: (...any: Right[]) => boolean;
  open: (id: string) => void;
  prompt: (id: string) => void;
};
export const PlanContext = createContext<Ctx>(null as unknown as Ctx);
export const usePlan = () => useContext(PlanContext);

export const nameOf = (s: State, id: string | null, none = "Unassigned") => (id ? (s.staff.find((x) => x.id === id)?.name ?? "Someone") : none);
export const speakerOf = (s: State, id: string | null) => (id ? (s.speakers.find((x) => x.id === id)?.name ?? "Speaker") : "Unassigned");
export const ref = (p: Item) => ({ id: p.id, version: p.version });

// ── Dates (always India time) ──────────────────────────────────────
export const today = () => istDate(Date.now());
export const niceDay = (d: string, o: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });
export const stamp = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
export const localInput = (iso: string) => new Date(Date.parse(iso) + 330 * 60_000).toISOString().slice(0, 16);
export const clock = (n: number) => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, "0")}`;

// ── Filters ────────────────────────────────────────────────────────
export type Filters = {
  q: string; platform: string; format: string; speaker: string; owner: string; editor: string; campaign: string; step: string; approval: string;
  basis: DateBasis; from: string; to: string;
};
export const NO_FILTERS: Filters = { q: "", platform: "", format: "", speaker: "", owner: "", editor: "", campaign: "", step: "", approval: "", basis: "post", from: "", to: "" };
export const APPROVALS = { idea: "Idea waiting", script: "Script waiting", final: "Final waiting", changes: "Changes requested", approved: "Final approved" } as const;
const approvalOf = (p: Item) =>
  p.step === "proposed" ? "idea" : p.step === "script_review" ? "script" : p.step === "final_review" ? "final" : ["revise_idea", "revise_script", "revise_final"].includes(p.step) ? "changes" : p.final === "approved" ? "approved" : "";
const isNone = (want: string, has: string | null) => (want === "none" ? !has : has === want);
export const activeFilters = (f: Filters) => (Object.keys(NO_FILTERS) as (keyof Filters)[]).filter((k) => k !== "basis" && k !== "to" && f[k] !== "").length + (f.to && !f.from ? 1 : 0) + (f.basis !== "post" && !f.from && !f.to ? 1 : 0);
export function matches(p: Item, f: Filters) {
  const q = f.q.trim().toLowerCase();
  return (
    withinDates(p, f.basis, f.from, f.to) &&
    (!f.platform || p.platform === f.platform) && (!f.format || p.format === f.format) && (!f.campaign || isNone(f.campaign, p.campaignId)) &&
    (!f.speaker || isNone(f.speaker, p.speakerId)) && (!f.owner || isNone(f.owner, p.ownerId)) && (!f.editor || isNone(f.editor, p.editorId)) &&
    (!f.step || p.step === f.step) && (!f.approval || approvalOf(p) === f.approval) &&
    (!q || [p.code, p.title, p.caption, p.brief, p.script, p.hook, p.audience].join(" ").toLowerCase().includes(q))
  );
}

/** What this person can move forward right now. */
export function waitsOnMe(p: Item, s: State) {
  const me = s.me.id;
  const on = STEPS[p.step][1];
  if (on === "Founders") return s.me.approver || (p.step === "final_review" && p.reviewerId === me);
  if (on === "Speaker") return !!s.speakers.find((x) => x.id === p.speakerId && x.staff_id === me);
  if (on === "Editor" || on === "Designer") return p.editorId === me;
  return !!on && p.ownerId === me;
}

// ── Grouping ───────────────────────────────────────────────────────
export const GROUPS = { week: "Week", step: "Step", campaign: "Campaign", platform: "Platform", format: "Format", speaker: "Speaker" } as const;
export type Group = keyof typeof GROUPS;
const chunk = (d: string) => Math.min(3, Math.floor((+d.slice(8) - 1) / 7));
export function grouped(items: Item[], by: Group, s: State): { key: string; name: string; items: Item[]; day?: string }[] {
  const out = new Map<string, { key: string; name: string; items: Item[]; day?: string }>();
  const order = Object.keys(STEPS);
  for (const p of items) {
    const month = p.date.slice(0, 7), c = chunk(p.date);
    const last = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 0)).getUTCDate();
    const [key, name, day] =
      by === "week" ? [`${month}-${c}`, `${c * 7 + 1}–${c === 3 ? last : c * 7 + 7} ${niceDay(p.date, { month: "short" })}`, `${month}-${String(c * 7 + 1).padStart(2, "0")}`]
      : by === "step" ? [String(order.indexOf(p.step)).padStart(2, "0"), stepLabel(p.step)]
      : by === "campaign" ? [p.campaignId ?? "~", s.campaigns.find((x) => x.id === p.campaignId)?.name ?? "No campaign"]
      : by === "speaker" ? (p.speakerId ? [speakerOf(s, p.speakerId), speakerOf(s, p.speakerId)] : ["~", ["Reel", "Video", "Short"].includes(p.format) ? "Unassigned" : "No speaker needed"])
      : [p[by], p[by]];
    const id = key + name;
    if (!out.has(id)) out.set(id, { key: id, name, items: [], day });
    out.get(id)!.items.push(p);
  }
  return [...out.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
}

// ── Small pieces ───────────────────────────────────────────────────
export function Brand({ name, size = 20 }: { name: string; size?: number }) {
  return (
    <svg className={`brand ${name}`} role="img" aria-label={name} width={size} height={size} viewBox="0 0 16 16" fill="currentColor"><path d={BRAND_PATHS[name.toLowerCase()] ?? ""} /></svg>
  );
}
export const Format = ({ f }: { f: string }) => <span className={`tag f-${f}`}>{f}</span>;
export const StepTag = ({ step }: { step: Step }) => <span className={`tag t-${STEPS[step][2]} ${step.startsWith("revise") ? "fix" : ""}`}>{stepLabel(step)}</span>;
export const paragraphs = (t: string) => t.split(/\n{2,}/).filter((x) => x.trim());

export const dateText = (f: Filters) => {
  const range = datePresets(today()).find(([, a, b]) => a === f.from && b === f.to)?.[0] ?? (f.from && f.from === f.to ? niceDay(f.from) : f.from || f.to ? `${f.from ? niceDay(f.from) : "Any"} – ${f.to ? niceDay(f.to) : "any"}` : "");
  return range ? (f.basis === "post" ? range : `${DATE_BASES[f.basis]}: ${range}`) : f.basis === "post" ? "Any date" : DATE_BASES[f.basis];
};
export const late = (p: Item) => STEPS[p.step][2] > 0 && STEPS[p.step][2] < 8 && (slotMs(p) < Date.now() || (!!p.due && p.due < today()));
