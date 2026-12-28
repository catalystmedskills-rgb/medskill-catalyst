/**
 * Planning and production rules shared by the server and the browser: what a
 * person may do, which step an item is at, and who it is waiting on. The step
 * is always worked out from facts, never typed in.
 */
import { LOCK, needsMedia, reviewBlocker, tooLong, type MediaRef } from "./rules";

// ── People ─────────────────────────────────────────────────────────
export type Right = "plan" | "script" | "shoot" | "raw" | "media" | "schedule" | "analytics" | "manage";
const ALL: Right[] = ["plan", "script", "shoot", "raw", "media", "schedule", "analytics", "manage"];

/** Jobs in content. Admins can always do everything; approving comes from the approver list, not from a job. */
export const MEMBER_ROLES: Record<string, { label: string; rights: Right[] }> = {
  manager: { label: "Content manager", rights: ALL },
  writer: { label: "Scriptwriter", rights: ["plan", "script"] },
  speaker: { label: "Speaker", rights: ["raw"] },
  designer: { label: "Graphic designer", rights: ["media"] },
  editor: { label: "Video editor", rights: ["raw", "media"] },
  reviewer: { label: "Reviewer", rights: [] },
  publisher: { label: "Publisher", rights: ["schedule"] },
  analyst: { label: "Analyst", rights: ["analytics"] },
  viewer: { label: "Viewer", rights: [] },
};

// ── Items ──────────────────────────────────────────────────────────
export type Caption = { id: string; text: string };
export type StepFacts = {
  platform: string;
  format: string;
  idea: string;
  /** Set when an idea was approved here. Posts made directly in the calendar have none and skip the production gates. */
  ideaAt: string | null;
  stage: string;
  archived: boolean;
  final: "none" | "approved" | "changes";
  script: string;
  scriptState: string;
  speakerId: string | null;
  shootId: string | null;
  recordedAt: string | null;
  media: MediaRef[];
  mediaUrls: string[];
  captions: Caption[];
  pick: string;
  caption: string;
  brief: string;
  date: string;
  time: string;
  link: string;
};

export const isVideo = (p: { format: string }) => ["Reel", "Video", "Short"].includes(p.format);
export const isPlanned = (p: { idea: string; ideaAt: string | null }) => p.idea === "approved" && !!p.ideaAt;

/** Label, who it is waiting on, and where it sits in the flow. */
export const STEPS = {
  proposed: ["Proposed", "Founders", 1],
  revise_idea: ["Revise idea", "Owner", 1],
  backlog: ["Backlog", "", 0],
  rejected: ["Rejected", "", 0],
  write_script: ["Write script", "Scriptwriter", 2],
  script_review: ["Script review", "Founders", 2],
  revise_script: ["Revise script", "Scriptwriter", 2],
  assign_speaker: ["Assign speaker", "Owner", 3],
  book_shoot: ["Book shoot", "Owner", 3],
  record: ["To record", "Speaker", 3],
  edit: ["Editing", "Editor", 4],
  design: ["Design", "Designer", 4],
  caption: ["Choose caption", "Owner", 5],
  send: ["Send for final review", "Owner", 5],
  final_review: ["Final review", "Founders", 6],
  revise_final: ["Revise final", "Editor", 6],
  ready: ["Ready to schedule", "Publisher", 7],
  scheduled: ["Scheduled", "", 8],
  published: ["Published", "", 9],
} as const satisfies Record<string, readonly [string, string, number]>;
export type Step = keyof typeof STEPS;
export const stepLabel = (s: Step) => STEPS[s][0];

const slidesNeeded = (p: { format: string }) => (p.format === "Carousel" ? 2 : p.format === "Story" || !needsMedia(p) ? 0 : 1);
const mediaCount = (p: StepFacts) => p.media.length + p.mediaUrls.length;

export function stepOf(p: StepFacts): Step {
  if (p.idea !== "approved") return p.idea === "changes" ? "revise_idea" : p.idea === "backlog" ? "backlog" : p.idea === "rejected" ? "rejected" : "proposed";
  if (p.stage === "published") return "published";
  if (LOCK.includes(p.stage)) return "scheduled";
  if (p.stage === "review") return p.final === "approved" ? "ready" : p.final === "changes" ? "revise_final" : "final_review";
  if (isPlanned(p) && isVideo(p)) {
    if (p.scriptState !== "approved") return p.scriptState === "review" ? "script_review" : p.scriptState === "changes" ? "revise_script" : "write_script";
    if (!p.speakerId) return "assign_speaker";
    if (!p.shootId) return "book_shoot";
    if (!p.recordedAt) return "record";
  }
  if (mediaCount(p) < slidesNeeded(p)) return isVideo(p) ? "edit" : "design";
  if (p.format !== "Story" && (!p.caption.trim() || (p.captions.length > 1 && !p.pick))) return "caption";
  return "send";
}

/** Why an item can't go to final review yet, or "" when it can. */
export function finalBlocker(p: StepFacts) {
  if (p.idea !== "approved") return "The idea hasn’t been approved yet.";
  if (isPlanned(p)) {
    if (isVideo(p)) {
      if (p.scriptState !== "approved") return "The script hasn’t been approved yet.";
      if (!p.recordedAt) return "The recording hasn’t been marked as done yet.";
      if (p.media.length && !p.media.every((m) => m.type.startsWith("video/"))) return "The final cut has to be a video file.";
    }
    if (mediaCount(p) < slidesNeeded(p)) return p.format === "Carousel" ? "Add at least two slides." : isVideo(p) ? "Add the final cut." : "Add the artwork.";
    if (p.format !== "Story" && p.captions.length > 1 && !p.pick) return "Choose which caption to use.";
    // Story words live on the frames, not in a caption.
    if (p.format === "Story") return p.brief.trim() ? "" : "Describe the frames first.";
  }
  return tooLong(p) ? `The caption is too long for ${p.platform}.` : reviewBlocker(p);
}

/** Speaking pace the January scripts were timed at. */
export const WORDS_PER_MINUTE = 165;
export const words = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);
export const seconds = (script: string) => Math.round((words(script) / WORDS_PER_MINUTE) * 60);

/** The moment a post goes out, from its India date and time. */
export const slotMs = (p: { date: string; time: string }) => Date.parse(`${p.date}T${p.time || "09:00"}:00+05:30`);
export const istDate = (ms: number) => new Date(ms + 330 * 60_000).toISOString().slice(0, 10);

// ── Date filter ────────────────────────────────────────────────────
export const DATE_BASES = { post: "Post date", scheduled: "Scheduled posts", published: "Published posts", shoot: "Shoot date", due: "Review deadline", created: "Created" } as const;
export type DateBasis = keyof typeof DATE_BASES;
export type DateFacts = { date: string; stage: string; due: string; shootAt: string | null; createdAt: string };

/** The India calendar day an item has on this basis, or "" when it has none. */
export function dayOn(p: DateFacts, basis: DateBasis) {
  const at = (iso: string | null) => (iso ? istDate(Date.parse(iso)) : "");
  switch (basis) {
    case "scheduled": return p.stage === "scheduled" || p.stage === "sending" ? p.date : "";
    case "published": return p.stage === "published" ? p.date : "";
    case "shoot": return at(p.shootAt);
    case "due": return p.due;
    case "created": return at(p.createdAt);
    default: return p.date;
  }
}
export function withinDates(p: DateFacts, basis: DateBasis, from: string, to: string) {
  const d = dayOn(p, basis);
  if (!from && !to) return basis === "post" || !!d;
  return !!d && (!from || d >= from) && (!to || d <= to);
}

const shift = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
/** Named ranges. Weeks run Monday to Sunday. */
export function datePresets(today: string): [string, string, string][] {
  const [y, m] = [+today.slice(0, 4), +today.slice(5, 7)];
  const monday = shift(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7));
  const month = (n: number): [string, string] => [new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10), new Date(Date.UTC(y, m + n, 0)).toISOString().slice(0, 10)];
  return [
    ["Today", today, today],
    ["Tomorrow", shift(today, 1), shift(today, 1)],
    ["This week", monday, shift(monday, 6)],
    ["Next week", shift(monday, 7), shift(monday, 13)],
    ["This month", ...month(0)],
    ["Next month", ...month(1)],
  ];
}

// ── Automations ────────────────────────────────────────────────────
/** Every rule makes one follow-up in the work inbox. Nothing is sent outside the admin. */
export const RULES: { key: string; when: string; then: string }[] = [
  { key: "idea_approved", when: "An idea is approved", then: "Ask its owner to start production" },
  { key: "script_approved", when: "A script is approved", then: "Ask for a speaker and a shoot time" },
  { key: "shoot_reminder", when: "A shoot is a day away", then: "Remind the speaker" },
  { key: "edit_task", when: "A recording is done", then: "Give the editor an editing task" },
  { key: "final_review", when: "A post is sent for final review", then: "Ask the reviewer to check it" },
  { key: "changes_requested", when: "Changes are requested", then: "Tell the person who has to fix it" },
  { key: "ready", when: "The final version is approved", then: "Add it to the scheduling queue" },
  { key: "readiness", when: "A post is a day away and not scheduled", then: "Flag what is still missing" },
  { key: "publish_failed", when: "Publishing fails", then: "Create an urgent follow-up" },
  { key: "published", when: "A post is published", then: "Ask for its first results" },
  { key: "deadline_missed", when: "The review deadline is missed", then: "Escalate to its owner" },
  { key: "approval_lost", when: "An approved version is changed", then: "Ask for approval again" },
];
/** Part of the system, not switches: they can't be turned off. */
export const ALWAYS_ON: { when: string; then: string }[] = [
  { when: "An idea is approved", then: "It becomes one calendar draft with the same ID" },
  { when: "Approved copy, media or slot changes", then: "The approval is cancelled and it returns to final review" },
  { when: "A step is finished", then: "Its open follow-ups close by themselves" },
];

export const METRICS = { reach: "Reach", impressions: "Impressions", watch_seconds: "Watch time (s)", likes: "Likes", comments: "Comments", saves: "Saves", shares: "Shares", profile_visits: "Profile visits", link_clicks: "Link clicks" } as const;
export type Metric = keyof typeof METRICS;
