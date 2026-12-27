/**
 * Calendar rules shared by the server and the browser. No imports: both sides
 * must agree on what "this exact version" means, or approvals stop matching.
 */
export const FORMATS: Record<string, string[]> = {
  LinkedIn: ["Text", "Image", "Carousel", "Document", "Link", "Poll", "Video"],
  Instagram: ["Image", "Carousel", "Reel", "Story"],
  YouTube: ["Video", "Short"],
  Facebook: ["Text", "Image", "Carousel", "Reel", "Link"],
};

/** Formats the platforms only allow (or only make sense) posted by a person. */
export const HAND: Record<string, string> = {
  "LinkedIn/Poll": "Polls have to be posted by hand in LinkedIn.",
  "Instagram/Story": "Post by hand, so you can add the poll, question box or link sticker in Instagram.",
};

export const LIMIT: Record<string, number> = { LinkedIn: 3000, Instagram: 2200 };

/** Out of our hands: these can't be edited, moved or archived. */
export const LOCK = ["scheduled", "sending", "published"];

export type MediaRef = { id: string; type: string; name: string };
export type Decision = { decision: string; note: string; at: number; content: string };
export type PostContent = {
  platform: string;
  format: string;
  date: string;
  time: string;
  caption?: string;
  link?: string;
  brief?: string;
  media?: { id: string }[];
  mediaUrls?: string[];
};

/** Everything an approver signs off. Any change to it makes the approval stop matching. */
export const contentKey = (p: PostContent) =>
  JSON.stringify([p.platform, p.format, p.date, p.time, p.caption || "", p.link || "", p.brief || "", (p.media || []).map((m) => m.id), p.mediaUrls || []]);

/** One approval of this exact version is enough, unless an approver has asked for changes to it. */
export function isApproved(content: string, decisions: { decision: string; content: string }[]) {
  const current = decisions.filter((d) => d.content === content);
  return current.some((d) => d.decision === "approved") && !current.some((d) => d.decision !== "approved");
}

export const needsMedia = (p: { format: string }) => !["Text", "Poll", "Link"].includes(p.format);
export const tooLong = (p: { platform: string; caption?: string }) => (p.caption || "").length > (LIMIT[p.platform] || 1e9);

/** Why a post can't go to the approvers yet, or "" when it can. */
export function reviewBlocker(p: PostContent) {
  if (!p.caption?.trim()) return "Add a caption first.";
  if (tooLong(p)) return `The caption is too long for ${p.platform}.`;
  if (needsMedia(p) && p.format !== "Story" && !p.media?.length && !p.mediaUrls?.length) return "Add the creative first, so approvers can see it.";
  return "";
}
