import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { db, staff } from "../helpers";
import { sweep } from "@/src/modules/content/automations";
import { planState, runPlanOperation, type PlanItem } from "@/src/modules/content/plan";
import { datePresets, dayOn, seconds, withinDates } from "@/src/modules/content/plan-rules";
import { contentKey } from "@/src/modules/content/rules";
import { contentState, runContentOperation } from "@/src/modules/content/service";
import type { StaffUser } from "@/src/generated/prisma/client";

const NOW = new Date("2027-01-02T06:00:00Z");
const run = (a: StaffUser, op: object, now = NOW) => runPlanOperation(a, op, now);
const cal = (a: StaffUser, op: object, now = NOW) => runContentOperation(a, op, now);
const get = async (a: StaffUser, id: string) => (await planState(a)).items.find((p) => p.id === id) as PlanItem;
const v = async (id: string) => ({ id, version: (await db.contentPost.findUniqueOrThrow({ where: { id } })).version });
const inbox = () => db.workItem.findMany({ where: { completed_at: null }, orderBy: { created_at: "asc" } });

let founder: StaffUser, manager: StaffUser, viewer: StaffUser, rohan: string, tara: string;
beforeEach(async () => {
  await db.$executeRawUnsafe(`TRUNCATE content_posts, content_approvers, content_ideas, content_tasks, content_media, content_speakers, content_shoots, content_campaigns, content_members, content_rules, work_items CASCADE`);
  [founder, manager, viewer] = [await staff("ADMIN"), await staff("COUNSELOR"), await staff("VIEWER")];
  await cal(founder, { op: "approver.set", staff: founder.id, approved: true });
  await run(founder, { op: "campaign.save", id: "jan", name: "January", starts_on: "2027-01-01", ends_on: "2027-01-31", event_starts: "2027-01-23", event_ends: "2027-01-24", utm_campaign: "foundations_jan27" });
  await run(founder, { op: "speaker.save", name: "Rohan Speaker", staff_id: null, active: true });
  await run(founder, { op: "speaker.save", name: "Tara Speaker", staff_id: null, active: true });
  [rohan, tara] = (await db.contentSpeaker.findMany({ orderBy: { name: "asc" } })).map((s) => s.id);
});

const file = async (type = "video/mp4") => {
  const id = randomUUID();
  await db.contentMedia.create({ data: { id, storage_key: id, type, name: "file", size: 10, ready: true } });
  return { id };
};
async function propose(over: object = {}) {
  const id = `p${randomUUID().slice(0, 8)}`;
  await run(manager, { op: "item.create", id, changes: { title: "Two hospital jobs", platform: "Instagram", format: "Reel", date: "2027-01-10", time: "19:30", script: "Which call would you take?", campaign_id: "jan", captions: [{ id: "A", text: "First" }, { id: "B", text: "Second" }], ...over } });
  return id;
}
const idea = async (id: string, decision = "approved", note = "") => run(founder, { op: "idea.decide", items: [await v(id)], decision, note });
const script = async (id: string) => {
  await run(manager, { op: "script.submit", ...(await v(id)) });
  await run(founder, { op: "script.decide", ...(await v(id)), decision: "approved" });
};
const shoot = (items: string[], speaker = rohan, starts_at = "2027-01-05T10:00", over: object = {}) => run(manager, { op: "shoot.save", speaker_id: speaker, starts_at, minutes: 60, items, ...over });
const recorded = async (id: string) => run(manager, { op: "record.done", ...(await v(id)), media: [await file()], link: "" });
const save = async (a: StaffUser, id: string, changes: object) => run(a, { op: "item.save", ...(await v(id)), changes });
const final = async (id: string, decision = "approved", note = "") => cal(founder, { op: "post.decide", ...(await v(id)), decision, note, content: contentKey(await get(founder, id)) });
/** A reel taken all the way to an approved final version. */
async function approvedReel() {
  const id = await propose();
  await idea(id);
  await script(id);
  await shoot([id]);
  await recorded(id);
  await save(manager, id, { media: [await file()], caption_pick: "B" });
  await run(manager, { op: "final.send", ...(await v(id)) });
  await final(id);
  return id;
}

describe("ideas", () => {
  it("keeps proposals out of the calendar until a founder approves, then makes exactly one draft", async () => {
    const id = await propose();
    expect((await contentState(founder)).posts).toHaveLength(0);
    await expect(run(manager, { op: "idea.decide", items: [await v(id)], decision: "approved" })).rejects.toThrow(/approver/);
    const stale = await v(id);
    const both = await Promise.allSettled([run(founder, { op: "idea.decide", items: [stale], decision: "approved" }), run(founder, { op: "idea.decide", items: [stale], decision: "approved" })]);
    expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await contentState(founder)).posts.map((p) => p.id)).toEqual([id]);
    await expect(idea(id)).rejects.toThrow(/already in the calendar/);
    expect((await get(founder, id)).decisions).toHaveLength(1);
  });

  it("hides unapproved ideas from every calendar operation, and the database refuses to schedule one", async () => {
    const id = await propose({ format: "Text", platform: "LinkedIn" });
    await expect(cal(manager, { op: "post.stage", ...(await v(id)), stage: "review" })).rejects.toThrow(/not found/);
    await expect(cal(manager, { op: "post.scheduled", ...(await v(id)) })).rejects.toThrow(/not found/);
    await expect(db.contentPost.update({ where: { id }, data: { stage: "scheduled" } })).rejects.toThrow();
  });

  it("asks for a reason, and lets an idea be revised, parked and brought back", async () => {
    const id = await propose();
    await expect(idea(id, "changes")).rejects.toThrow(/what should change/);
    await idea(id, "changes", "Shorter hook");
    expect((await get(founder, id)).step).toBe("revise_idea");
    await expect(idea(id)).rejects.toThrow(/hasn’t been proposed/);
    await save(manager, id, { title: "One hospital job" });
    await run(manager, { op: "idea.propose", ...(await v(id)) });
    await run(manager, { op: "idea.park", items: [await v(id)] });
    expect((await get(founder, id)).step).toBe("backlog");
    await run(manager, { op: "idea.propose", ...(await v(id)) });
    await idea(id, "rejected", "Off topic");
    expect((await get(founder, id)).step).toBe("rejected");
  });

  it("approves a batch together or not at all, and numbers codes inside a campaign", async () => {
    const [a, b] = [await propose(), await propose()];
    expect([(await get(founder, a)).code, (await get(founder, b)).code]).toEqual(["R01", "R02"]);
    await expect(run(founder, { op: "idea.decide", items: [await v(a), { id: b, version: 99 }], decision: "approved" })).rejects.toThrow(/Someone else/);
    expect((await get(founder, a)).step).toBe("proposed");
    await run(founder, { op: "idea.decide", items: [await v(a), await v(b)], decision: "approved" });
    expect((await contentState(founder)).posts).toHaveLength(2);
  });
});

describe("reel production", () => {
  it("runs in order and refuses to skip a step", async () => {
    const id = await propose();
    await expect(run(manager, { op: "script.submit", ...(await v(id)) })).rejects.toThrow(/Approve the idea/);
    await idea(id);
    await expect(shoot([id])).rejects.toThrow(/hasn’t been approved/);
    await expect(recorded(id)).rejects.toThrow(/script/);
    await script(id);
    expect((await get(founder, id)).step).toBe("assign_speaker");
    await expect(save(manager, id, { media: [await file()] })).rejects.toThrow(/recording/);
    await expect(shoot([id], rohan, "2027-01-10T20:00")).rejects.toThrow(/goes out before/);
    await shoot([id]);
    expect(await get(founder, id)).toMatchObject({ step: "record", speakerId: rohan });
    await expect(run(manager, { op: "final.send", ...(await v(id)) })).rejects.toThrow(/recording/i);
    await recorded(id);
    expect((await get(founder, id)).step).toBe("edit");
    await save(manager, id, { media: [await file()] });
    expect((await get(founder, id)).step).toBe("caption");
    await expect(cal(manager, { op: "post.stage", ...(await v(id)), stage: "review" })).rejects.toThrow(/which caption/);
    await save(manager, id, { caption_pick: "B" });
    expect(await get(founder, id)).toMatchObject({ step: "send", caption: "Second" });
    await run(manager, { op: "final.send", ...(await v(id)) });
    await expect(cal(manager, { op: "post.scheduled", ...(await v(id)) })).rejects.toThrow(/no longer approved/);
    await final(id);
    expect((await get(founder, id)).step).toBe("ready");
  });

  it("locks an approved script, and reopening it detaches the recording but keeps the old version", async () => {
    const id = await approvedReel();
    await expect(save(manager, id, { script: "New words" })).rejects.toThrow(/Reopen/);
    await run(manager, { op: "script.reopen", ...(await v(id)) });
    const p = await get(founder, id);
    expect(p).toMatchObject({ step: "write_script", recordedAt: null, media: [], rawMedia: [] });
    const versions = await db.contentVersion.findMany({ where: { post_id: id }, orderBy: { number: "asc" } });
    expect(versions.some((x) => (x.snapshot as { media: unknown[] }).media.length === 1)).toBe(true);
    await expect(db.contentVersion.update({ where: { id: versions[0].id }, data: { number: 99 } })).rejects.toThrow(/append-only/);
  });

  it("sends a video back for a retake", async () => {
    const id = await approvedReel();
    await run(founder, { op: "record.retake", ...(await v(id)), note: "Audio is noisy" });
    expect(await get(founder, id)).toMatchObject({ step: "record", retake: "Audio is noisy", media: [] });
  });

  it("books several videos in one shoot for one speaker, and frees them when it is cancelled", async () => {
    const ids = [await propose(), await propose()];
    for (const id of ids) { await idea(id); await script(id); }
    await save(manager, ids[1], { speaker_id: tara });
    await expect(shoot(ids)).rejects.toThrow(/another speaker/);
    await save(manager, ids[1], { speaker_id: null });
    await shoot(ids);
    const [s] = (await planState(founder)).shoots;
    expect((await planState(founder)).items.filter((p) => p.shootId === s.id)).toHaveLength(2);
    await expect(save(manager, ids[0], { date: "2027-01-04" })).rejects.toThrow(/before the shoot/);
    await expect(save(manager, ids[0], { speaker_id: tara })).rejects.toThrow(/out of the shoot/);
    await run(manager, { op: "shoot.cancel", id: s.id, version: s.version });
    expect((await get(founder, ids[0])).step).toBe("book_shoot");
  });
});

describe("other formats", () => {
  it("need only what they use", async () => {
    const text = await propose({ platform: "LinkedIn", format: "Text", captions: [{ id: "A", text: "Post" }] });
    const slides = await propose({ format: "Carousel", captions: [{ id: "A", text: "Post" }] });
    const story = await propose({ format: "Story", captions: [], brief: "Poll: which call?" });
    await run(founder, { op: "idea.decide", items: [await v(text), await v(slides), await v(story)], decision: "approved" });
    expect((await get(founder, text)).step).toBe("send");
    expect((await get(founder, slides)).step).toBe("design");
    expect((await get(founder, story)).step).toBe("send");
    await save(manager, slides, { media: [await file("image/png")] });
    await expect(run(manager, { op: "final.send", ...(await v(slides)) })).rejects.toThrow(/two slides/);
    await expect(save(manager, slides, { media: [await file()] })).rejects.toThrow(/images/);
    await expect(run(manager, { op: "script.submit", ...(await v(text)) })).rejects.toThrow(/Only videos/);
    for (const id of [text, story]) { await run(manager, { op: "final.send", ...(await v(id)) }); await final(id); }
    expect((await get(founder, story)).step).toBe("ready");
  });
});

describe("final approval", () => {
  it("covers the exact version: any change cancels it", async () => {
    const id = await approvedReel();
    await save(manager, id, { captions: [{ id: "A", text: "First" }, { id: "B", text: "Second, edited" }] });
    expect((await get(founder, id)).step).toBe("final_review");
    await expect(cal(manager, { op: "post.scheduled", ...(await v(id)) })).rejects.toThrow(/no longer approved/);
    expect((await inbox()).map((w) => w.next_step)).toEqual([expect.stringMatching(/changed after it was approved/)]);
    // A change that isn't part of the post itself leaves the approval alone.
    await final(id);
    await save(manager, id, { measure: "Shares" });
    expect((await get(founder, id)).step).toBe("ready");
  });

  it("goes back to production when the cut is removed", async () => {
    const id = await approvedReel();
    await save(manager, id, { media: [] });
    expect((await get(founder, id)).step).toBe("edit");
  });

  it("can only be booked once, even by two people at the same time", async () => {
    const id = await approvedReel();
    const same = await v(id);
    const both = await Promise.allSettled([cal(manager, { op: "post.scheduled", ...same }), cal(founder, { op: "post.scheduled", ...same })]);
    expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await expect(db.contentBooking.create({ data: { post_id: id, provider: "buffer", content: "x" } })).rejects.toThrow();
    await expect(save(manager, id, { title: "Changed" })).rejects.toThrow(/already scheduled/);
    await cal(manager, { op: "post.unlock", ...(await v(id)) });
    await cal(manager, { op: "post.scheduled", ...(await v(id)) });
    expect(await db.contentBooking.count({ where: { post_id: id, active: true } })).toBe(1);
  });

  it("keeps the chosen caption in step when the calendar edits it", async () => {
    const id = await approvedReel();
    const p = (await contentState(founder)).posts.find((x) => x.id === id)!;
    await cal(manager, { op: "post.edit", id, version: p.version, post: { ...p, caption: "From the calendar" } });
    expect((await get(founder, id)).captions).toEqual([{ id: "A", text: "First" }, { id: "B", text: "From the calendar" }]);
  });
});

describe("access", () => {
  it("limits each job to its part of the work", async () => {
    const id = await propose();
    await idea(id);
    await expect(save(viewer, id, { title: "x" })).rejects.toThrow(/Your role/);
    await run(founder, { op: "member.set", staff_id: viewer.id, role: "writer" });
    await save(viewer, id, { script: "Better words" });
    await run(founder, { op: "member.set", staff_id: viewer.id, role: "editor" });
    await expect(save(viewer, id, { script: "No" })).rejects.toThrow(/Your role/);
    await expect(cal(viewer, { op: "post.create", id: "x1", post: { title: "x", platform: "LinkedIn", format: "Text", date: "2027-01-10", time: "09:00" } })).rejects.toThrow(/Your role/);
    // A job can also take rights away from a staff role that would otherwise have them.
    await run(founder, { op: "member.set", staff_id: manager.id, role: "viewer" });
    await expect(save(manager, id, { title: "x" })).rejects.toThrow(/Your role/);
    await expect(run(manager, { op: "member.set", staff_id: manager.id, role: "manager" })).rejects.toThrow(/admin/);
  });

  it("lets a linked speaker record without any other setup, and keeps the whole plan open to founders who also speak", async () => {
    const [mine] = [await propose({ speaker_id: rohan }), await propose({ speaker_id: tara })];
    await run(founder, { op: "speaker.save", id: rohan, name: "Rohan Speaker", staff_id: viewer.id, active: true });
    expect((await planState(viewer)).items.map((p) => p.id)).toEqual([mine]);
    await idea(mine);
    await script(mine);
    await shoot([mine]);
    await run(viewer, { op: "record.done", ...(await v(mine)), media: [], link: "https://example.com/take" });
    await expect(save(viewer, mine, { title: "Mine now" })).rejects.toThrow(/not change it/);
    await cal(founder, { op: "approver.set", staff: viewer.id, approved: true });
    expect((await planState(viewer)).items).toHaveLength(2);
  });

  it("shows a speaker only their own videos, in both screens", async () => {
    const [mine, other] = [await propose({ speaker_id: rohan }), await propose({ speaker_id: tara })];
    await run(founder, { op: "idea.decide", items: [await v(mine), await v(other)], decision: "approved" });
    await run(founder, { op: "member.set", staff_id: viewer.id, role: "speaker" });
    expect((await planState(viewer)).items).toHaveLength(0);
    await run(founder, { op: "speaker.save", id: rohan, name: "Rohan Speaker", staff_id: viewer.id, active: true });
    expect((await planState(viewer)).items.map((p) => p.id)).toEqual([mine]);
    expect((await contentState(viewer)).posts.map((p) => p.id)).toEqual([mine]);
    await expect(cal(viewer, { op: "comment.add", post: other, text: "hi" })).rejects.toThrow(/not found/);
    await cal(viewer, { op: "comment.add", post: mine, text: "Cut here", at: 12 });
    expect((await get(viewer, mine)).comments).toMatchObject([{ text: "Cut here", seconds: 12 }]);
  });
});

describe("automations", () => {
  it("create one follow-up per reason and close it when the step is done", async () => {
    const id = await propose({ owner_id: manager.id });
    expect(await inbox()).toHaveLength(0);
    await idea(id);
    expect(await inbox()).toMatchObject([{ owner_id: manager.id, content_step: "write_script" }]);
    await Promise.all([sweep(founder.id, NOW), sweep(founder.id, NOW)]);
    expect(await inbox()).toHaveLength(1);
    await script(id);
    expect((await inbox()).map((w) => w.next_step)).toEqual(expect.arrayContaining([expect.stringMatching(/Script approved/)]));
    expect(await db.workItem.count({ where: { content_step: "write_script", completed_at: null } })).toBe(0);
  });

  it("respect their switch, and flag late or unready posts over time", async () => {
    const id = await propose({ due: "2027-01-06" });
    await run(founder, { op: "rule.set", key: "idea_approved", enabled: false });
    await idea(id);
    expect(await inbox()).toHaveLength(0);
    await sweep(founder.id, new Date("2027-01-07T06:00:00Z"));
    expect((await inbox()).map((w) => w.next_step)).toEqual([expect.stringMatching(/Missed its review deadline/)]);
    await sweep(founder.id, new Date("2027-01-10T06:00:00Z"));
    expect((await inbox()).map((w) => w.next_step)).toEqual(expect.arrayContaining([expect.stringMatching(/still at “Write script”/)]));
    await expect(run(manager, { op: "rule.set", key: "nope", enabled: false })).rejects.toThrow();
  });

  it("record a failure and retry it without repeating the ones that worked", async () => {
    const id = await propose();
    await db.$executeRawUnsafe(`ALTER TABLE work_items ADD CONSTRAINT test_block CHECK (content_post_id IS NULL) NOT VALID`);
    const quiet = console.error; console.error = () => {};
    await idea(id).finally(() => { console.error = quiet; });
    await db.$executeRawUnsafe(`ALTER TABLE work_items DROP CONSTRAINT test_block`);
    expect((await get(founder, id)).step).toBe("write_script");
    const [failed] = (await planState(founder)).runs;
    expect(failed).toMatchObject({ rule: "idea_approved", ok: false });
    await run(founder, { op: "rule.retry", id: failed.id });
    expect(await inbox()).toHaveLength(1);
    expect((await planState(founder)).runs[0].ok).toBe(true);
  });
});

describe("dates and results", () => {
  it("filter by the India day on the chosen basis", () => {
    const p = { date: "2027-01-24", stage: "draft", due: "2027-01-20", shootAt: "2027-01-22T20:00:00Z", createdAt: "2026-12-28T00:00:00Z" };
    expect(dayOn(p, "shoot")).toBe("2027-01-23");
    expect(withinDates(p, "post", "2027-01-23", "2027-01-24")).toBe(true);
    expect(withinDates(p, "due", "2027-01-23", "")).toBe(false);
    expect(withinDates(p, "scheduled", "", "")).toBe(false);
    expect(datePresets("2026-12-28").map((x) => x.slice(1))).toEqual([["2026-12-28", "2026-12-28"], ["2026-12-29", "2026-12-29"], ["2026-12-28", "2027-01-03"], ["2027-01-04", "2027-01-10"], ["2026-12-01", "2026-12-31"], ["2027-01-01", "2027-01-31"]]);
    expect(seconds("one two three four five six seven eight nine ten eleven")).toBe(4);
  });

  it("count bookings by link, and say nothing when there are none", async () => {
    const link = (c: string) => `https://www.medskillscatalyst.com/workshop?utm_campaign=foundations_jan27&utm_content=${c}`;
    const [a, b] = [await propose({ link: link("r01") }), await propose({ link: link("r02") })];
    // Other test files leave bookings with queued messages, which block the delete.
    await db.workshopMessage.deleteMany();
    await db.workshopBooking.deleteMany();
    const book = (n: number, paid: boolean) => db.workshopBooking.create({ data: { event: "e", name: "Test", email: `t${n}@test.test`, phone: `${n}`, stage: "Student", attribution: { utm_campaign: "foundations_jan27", utm_content: "R01" }, consentVersion: "t", amount: 1, paid: paid ? NOW : null } });
    await book(1, true); await book(2, false);
    expect((await get(founder, a)).bookings).toEqual({ bookings: 2, paid: 1, attended: 0 });
    expect((await get(founder, b)).bookings).toBeNull();
    await db.workshopBooking.deleteMany();
    await expect(run(manager, { op: "metric.add", id: a, metric: "reach", value: 5, on: "2027-01-11" })).rejects.toThrow(/live/);
  });
});
