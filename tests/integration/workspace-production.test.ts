import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { db, staff } from "../helpers";
import { planState, runPlanOperation } from "@/src/modules/content/plan";
import { contentKey } from "@/src/modules/content/rules";
import { runContentOperation } from "@/src/modules/content/service";
import { canOpenMedia, runProduction } from "@/src/modules/workspace/production";
import { myWork, teamWork } from "@/src/modules/workspace/tasks";
import { listNotices, syncNotices } from "@/src/modules/workspace/notices";
import type { StaffUser } from "@/src/generated/prisma/client";

/** Acceptance tests 1-5 and 9 of the business workspace brief. */
const NOW = new Date("2027-01-02T06:00:00Z");
const plan = (a: StaffUser, op: object, now = NOW) => runPlanOperation(a, op, now);
const cal = (a: StaffUser, op: object, now = NOW) => runContentOperation(a, op, now);
const run = (a: StaffUser, op: object, now = NOW) => runProduction(a, op, now);
const post = (id: string) => db.contentPost.findUniqueOrThrow({ where: { id } });
const v = async (id: string) => ({ id, version: (await post(id)).version });
const openEdits = (id: string) => db.workItem.count({ where: { content_post_id: id, content_step: "edit", completed_at: null, next_step: { startsWith: "Edit the recording" } } });
const mine = async (a: StaffUser, now = NOW) => { const w = await myWork(a, now); return [...w.approvals, ...w.overdue, ...w.today, ...w.upcoming, ...w.undated]; };
const recordings = async (a: StaffUser) => (await mine(a)).filter((t) => t.kind === "record").map((t) => t.recordId).sort();

let admin: StaffUser, manager: StaffUser, gagan: StaffUser, shilpi: StaffUser, editor: StaffUser, gaganId: string, shilpiId: string;
beforeEach(async () => {
  await db.$executeRawUnsafe(`TRUNCATE content_posts, content_approvers, content_media, content_speakers, content_shoots, content_campaigns, content_members, content_rules, work_items, notifications, staff_profiles, leads, payment_cases CASCADE`);
  await db.staffUser.updateMany({ data: { is_active: false } });
  [admin, manager, gagan, shilpi, editor] = [await staff("ADMIN"), await staff("COUNSELOR"), await staff("VIEWER"), await staff("VIEWER"), await staff("VIEWER")];
  await plan(admin, { op: "speaker.save", name: "Gagan Victor", staff_id: gagan.id, active: true });
  await plan(admin, { op: "speaker.save", name: "Shilpi Verma", staff_id: shilpi.id, active: true });
  [gaganId, shilpiId] = (await db.contentSpeaker.findMany({ orderBy: { name: "asc" } })).map((s) => s.id);
  await plan(admin, { op: "member.set", staff_id: editor.id, role: "editor" });
  await cal(admin, { op: "approver.set", staff: admin.id, approved: true });
});

const file = async (actor: StaffUser, type = "video/mp4") => {
  const id = randomUUID();
  await db.contentMedia.create({ data: { id, storage_key: id, type, name: "take.mov", size: 10, ready: true, actor_id: actor.id } });
  return { id };
};
async function reel(speaker: string | null = gaganId, over: object = {}) {
  const id = `p${randomUUID().slice(0, 8)}`;
  await plan(manager, { op: "item.create", id, changes: { title: "Two hospital jobs", platform: "Instagram", format: "Reel", date: "2027-01-10", time: "19:30", script: "Which call would you take?", caption_pick: "A", captions: [{ id: "A", text: "Which one?" }], owner_id: manager.id, editor_id: editor.id, speaker_id: speaker, ...over } });
  await plan(admin, { op: "idea.decide", items: [await v(id)], decision: "approved" });
  return id;
}
async function approved(speaker: string | null = gaganId, over: object = {}) {
  const id = await reel(speaker, over);
  await plan(manager, { op: "script.submit", ...(await v(id)) });
  await plan(admin, { op: "script.decide", ...(await v(id)), decision: "approved" });
  return id;
}
const book = (items: string[], speaker = gaganId, starts_at = "2027-01-05T10:00") => plan(manager, { op: "shoot.save", speaker_id: speaker, starts_at, minutes: 60, items });
const scriptAt = async (id: string) => (await post(id)).script_at!.toISOString();
const submit = async (a: StaffUser, id: string, media?: { id: string }[], at?: string) => run(a, { op: "footage.submit", id, media: media ?? [await file(a)], scriptAt: at ?? (await scriptAt(id)) });
const finalDecision = async (id: string, decision: string, note = "", content?: string) => {
  const p = (await planState(admin)).items.find((x) => x.id === id)!;
  return cal(admin, { op: "post.decide", ...(await v(id)), decision, note, content: content ?? contentKey(p) });
};

describe("1. speaker assignment", () => {
  it("shows each founder only their own recordings, and management all five", async () => {
    const g = [await approved(), await approved(), await approved()], s = [await approved(shilpiId), await approved(shilpiId)];
    await book(g); await book(s, shilpiId);
    expect(await recordings(gagan)).toEqual([...g].sort());
    expect(await recordings(shilpi)).toEqual([...s].sort());
    const team = await teamWork(admin, NOW);
    expect(team.people.find((p) => p.id === gagan.id)!.open).toBe(3);
    expect(team.people.find((p) => p.id === shilpi.id)!.open).toBe(2);
    expect(team.people.flatMap((p) => p.tasks).filter((t) => t.kind === "record")).toHaveLength(5);
  });
  it("does not let someone without a wider scope read anyone else’s work", async () => {
    await book([await approved()]);
    const seen = await teamWork(shilpi, NOW);
    expect(seen.people.map((p) => p.id)).toEqual([shilpi.id]);
    expect(seen.unassigned).toEqual([]);
  });
});

describe("2. script approval", () => {
  it("asks the approver, then the owner, then the speaker, and notifies each once", async () => {
    const id = await reel();
    await plan(manager, { op: "script.submit", ...(await v(id)) });
    expect((await myWork(admin, NOW)).approvals.map((t) => t.stage)).toContain("Script review");
    expect(await recordings(gagan)).toEqual([]);
    await plan(admin, { op: "script.decide", ...(await v(id)), decision: "approved" });
    expect((await myWork(admin, NOW)).approvals).toEqual([]);
    await book([id]);
    expect(await recordings(gagan)).toEqual([id]);
    for (let i = 0; i < 3; i++) await syncNotices(gagan, NOW);
    expect((await listNotices(gagan.id)).filter((n) => n.kind === "assigned")).toHaveLength(1);
  });
  it("lets the speaker ask for a script change once, and tells them when it is dealt with", async () => {
    const id = await approved(); await book([id]);
    await run(gagan, { op: "request", id, kind: "script_change", note: "Line two is wrong" });
    await run(gagan, { op: "request", id, kind: "script_change", note: "Line two is wrong, and so is three" });
    const asks = await db.workItem.findMany({ where: { kind: "script_change", completed_at: null } });
    expect(asks).toHaveLength(1);
    expect(asks[0]).toMatchObject({ owner_id: manager.id, notes: "Line two is wrong, and so is three" });
    // The content automations must not close a request that is not theirs.
    await plan(manager, { op: "item.save", ...(await v(id)), changes: { cta: "Join" } });
    expect(await db.workItem.count({ where: { id: asks[0].id, completed_at: null } })).toBe(1);
    await expect(run(shilpi, { op: "request", id, kind: "reschedule", note: "x" })).rejects.toThrow(/not found/i);
  });
});

describe("3. video upload", () => {
  it("completes the recording, keeps the script version, and makes exactly one editing task", async () => {
    const id = await approved(); await book([id]);
    const media = [await file(gagan)], at = await scriptAt(id);
    await Promise.all([submit(gagan, id, media, at), submit(gagan, id, media, at), submit(gagan, id, media, at)]);
    const p = await post(id);
    expect(p.recorded_at).not.toBeNull();
    expect(p.raw_media).toHaveLength(1);
    expect(await openEdits(id)).toBe(1);
    expect(await recordings(gagan)).toEqual([]);
    expect((await mine(editor)).filter((t) => t.kind === "edit").map((t) => t.recordId)).toEqual([id]);
    const takes = await db.contentTake.findMany({ where: { post_id: id } });
    expect(takes).toMatchObject([{ state: "used", kind: "raw", actor_id: gagan.id }]);
    const version = await db.contentVersion.findFirstOrThrow({ where: { post_id: id, number: takes[0].version } });
    expect((version.snapshot as { script: string }).script).toBe("Which call would you take?");
  });
  it("counts a hand-over once, and the same, in the speaker's own list and the team view", async () => {
    const id = await approved(); await book([id]);
    await submit(gagan, id);
    expect((await myWork(gagan, NOW)).done.map((d) => d.what)).toEqual(["Recording handed over"]);
    expect((await teamWork(admin, NOW)).people.find((p) => p.id === gagan.id)!.done).toBe(1);
    expect((await teamWork(admin, NOW)).people.find((p) => p.id === admin.id)!.done).toBe((await myWork(admin, NOW)).done.length);
  });
  it("adds more takes without a second editing task", async () => {
    const id = await approved(); await book([id]);
    await submit(gagan, id); await submit(gagan, id);
    expect((await post(id)).raw_media).toHaveLength(2);
    expect(await openEdits(id)).toBe(1);
  });
  it("shows a video with no editor to managers as unassigned instead of losing it", async () => {
    const id = await approved(gaganId, { editor_id: null }); await book([id]);
    await submit(gagan, id);
    expect((await teamWork(admin, NOW)).unassigned.map((t) => [t.recordId, t.kind])).toEqual([[id, "edit"]]);
    const other = await approved(); await book([other], gaganId, "2027-01-06T10:00"); await submit(gagan, other);
    await db.staffUser.update({ where: { id: editor.id }, data: { is_active: false } });
    expect((await teamWork(admin, NOW)).unassigned.map((t) => t.recordId).sort()).toEqual([id, other].sort());
  });
  it("accepts a recording made without a booked shoot", async () => {
    const id = await approved();
    await submit(gagan, id);
    expect((await post(id)).shoot_id).not.toBeNull();
    expect(await openEdits(id)).toBe(1);
  });
  it("lets the editor ask for a retake, which gives the speaker the video back and then one new editing task", async () => {
    const id = await approved(); await book([id]); await submit(gagan, id);
    await run(editor, { op: "retake", id, note: "Sound is muffled" });
    const t = (await mine(gagan)).find((x) => x.recordId === id)!;
    expect(t.next).toContain("Sound is muffled");
    expect(await openEdits(id)).toBe(0);
    await run(gagan, { op: "footage.submit", id, media: [await file(gagan)], scriptAt: await scriptAt(id) }, new Date(NOW.getTime() + 60_000));
    expect(await openEdits(id)).toBe(1);
    expect(await db.contentTake.count({ where: { post_id: id } })).toBe(2);
  });
});

describe("4. reassignment", () => {
  it("moves a recording from Gagan to Shilpi, with no trace left in the old queue", async () => {
    const [id, stays] = [await approved(), await approved()]; await book([id, stays]);
    await syncNotices(gagan, NOW);
    await run(manager, { op: "speaker.reassign", items: [await v(id)], speaker_id: shilpiId, keepTime: true });
    expect(await recordings(gagan)).toEqual([stays]);
    expect(await recordings(shilpi)).toEqual([id]);
    await syncNotices(gagan, NOW); await syncNotices(shilpi, NOW);
    expect((await listNotices(gagan.id)).some((n) => n.kind === "update" && /Shilpi/.test(n.title))).toBe(true);
    expect((await listNotices(gagan.id)).filter((n) => n.kind === "assigned")).toHaveLength(1);
    expect((await listNotices(shilpi.id)).filter((n) => n.kind === "assigned")).toHaveLength(1);
    await expect(submit(gagan, id)).resolves.toMatchObject({ held: true });
    expect((await post(id)).recorded_at).toBeNull();
    await expect(run(gagan, { op: "speaker.reassign", items: [await v(id)], speaker_id: gaganId, keepTime: false })).rejects.toThrow();
  });
  it("holds a file that finishes uploading after the move, and lets the owner use it", async () => {
    const id = await approved(); await book([id]);
    const at = await scriptAt(id), media = [await file(gagan)];
    await run(manager, { op: "speaker.reassign", items: [await v(id)], speaker_id: shilpiId, keepTime: false });
    expect(await submit(gagan, id, media, at)).toMatchObject({ held: true });
    const held = (await mine(manager)).find((t) => t.kind === "held")!;
    expect(held.recordId).toBe(id);
    const take = await db.contentTake.findFirstOrThrow({ where: { post_id: id } });
    await run(manager, { op: "take.decide", id: take.id, use: true });
    expect(await openEdits(id)).toBe(1);
    expect((await mine(manager)).some((t) => t.kind === "held")).toBe(false);
  });
  it("holds a recording of an older script", async () => {
    const id = await approved(); await book([id]);
    const old = await scriptAt(id);
    await plan(manager, { op: "script.reopen", ...(await v(id)) });
    expect(await submit(gagan, id, [await file(gagan)], old)).toMatchObject({ held: true });
  });
});

describe("5. creative revision", () => {
  const cut = async (id: string) => run(editor, { op: "final.submit", id, media: [await file(editor)] });
  it("sends the cut to review, returns it with feedback, and never lets an old approval cover a new cut", async () => {
    const id = await approved(); await book([id]); await submit(gagan, id);
    expect(await cut(id)).toMatchObject({ sent: true });
    expect((await myWork(admin, NOW)).approvals.map((t) => t.stage)).toEqual(["Final review"]);
    await finalDecision(id, "changes", "Trim the intro");
    const fix = (await mine(editor)).find((t) => t.recordId === id)!;
    expect(fix.next).toContain("Trim the intro");
    await cut(id);
    const first = contentKey((await planState(admin)).items.find((x) => x.id === id)!);
    await finalDecision(id, "approved");
    expect((await planState(admin)).items.find((x) => x.id === id)!.step).toBe("ready");
    await cut(id);
    expect((await planState(admin)).items.find((x) => x.id === id)!.step).toBe("final_review");
    await expect(finalDecision(id, "approved", "", first)).rejects.toThrow(/changed/);
    await expect(cal(manager, { op: "post.scheduled", ...(await v(id)) })).rejects.toThrow(/approved/);
  });
  it("refuses a cut from someone who is not editing it, or before it is recorded", async () => {
    const id = await approved(); await book([id]);
    await expect(cut(id)).rejects.toThrow(/record/i);
    await submit(gagan, id);
    await expect(run(shilpi, { op: "final.submit", id, media: [await file(shilpi)] })).rejects.toThrow(/not found/i);
  });
});

describe("9. failure and recovery", () => {
  it("changes nothing when a file never finished uploading", async () => {
    const id = await approved(); await book([id]);
    const m = await file(gagan); await db.contentMedia.update({ where: { id: m.id }, data: { ready: false } });
    await expect(submit(gagan, id, [m])).rejects.toThrow(/missing/);
    expect((await post(id)).recorded_at).toBeNull();
    expect(await db.contentTake.count()).toBe(0);
  });
  it("cancels an unread notice when its reason goes away", async () => {
    const id = await approved(); await book([id]);
    await syncNotices(gagan, NOW);
    await plan(manager, { op: "record.done", ...(await v(id)), media: [], link: "https://example.com/take" });
    await syncNotices(gagan, NOW);
    expect((await listNotices(gagan.id)).filter((n) => n.kind === "assigned")).toEqual([]);
  });
  it("keeps raw footage away from speakers it is not for, and lets the confirmation lapse when a shoot moves", async () => {
    const id = await approved(); await book([id]);
    const m = await file(gagan); await submit(gagan, id, [m]);
    expect([await canOpenMedia(gagan, m.id), await canOpenMedia(shilpi, m.id), await canOpenMedia(editor, m.id)]).toEqual([true, false, true]);
    const two = await approved(); await book([two], gaganId, "2027-01-06T10:00");
    const shoot = (await db.contentShoot.findFirstOrThrow({ where: { posts: { some: { id: two } } } }));
    await run(gagan, { op: "shoot.confirm", id: shoot.id });
    await expect(run(shilpi, { op: "shoot.confirm", id: shoot.id })).rejects.toThrow(/not found/i);
    const asked = async () => (await mine(gagan)).find((t) => t.recordId === two)!.next;
    expect(await asked()).not.toMatch(/Confirm/);
    await plan(manager, { op: "shoot.save", id: shoot.id, version: shoot.version, speaker_id: gaganId, starts_at: "2027-01-07T10:00", minutes: 60, items: [two] });
    expect(await asked()).toMatch(/Confirm/);
  });
  it("lets a speaker book their own approved videos and nobody else’s", async () => {
    const [a, b] = [await approved(), await approved(shilpiId)];
    await expect(run(gagan, { op: "shoot.book", items: [a, b], starts_at: "2027-01-05T10:00", minutes: 60, location: "" })).rejects.toThrow(/not found/i);
    await run(gagan, { op: "shoot.book", items: [a], starts_at: "2027-01-05T10:00", minutes: 60, location: "Studio" });
    expect(await recordings(gagan)).toEqual([a]);
  });
});
