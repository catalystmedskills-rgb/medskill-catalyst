import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { db, staff } from "../helpers";
import { mediaMatches } from "@/src/modules/content/media";
import { contentKey, isApproved } from "@/src/modules/content/rules";
import { awaitingApproval, contentState, runContentOperation } from "@/src/modules/content/service";
import type { StaffUser } from "@/src/generated/prisma/client";

const NOW = new Date("2027-01-02T06:00:00Z");
const post = (over: object = {}) => ({ title: "Hello", platform: "LinkedIn", format: "Text", date: "2027-01-10", time: "09:10", caption: "Words", ...over });
const run = (a: StaffUser, op: object) => runContentOperation(a, op, NOW);
const get = async (a: StaffUser, id: string) => (await contentState(a)).posts.find((p) => p.id === id)!;
const at = async (a: StaffUser, id: string) => ({ id, version: (await get(a, id)).version });

let admin: StaffUser, editor: StaffUser, viewer: StaffUser;
beforeEach(async () => {
  await db.$executeRawUnsafe(`TRUNCATE content_posts, content_approvers, content_ideas, content_tasks, content_media, content_speakers, content_shoots, content_campaigns, content_members, content_rules, work_items CASCADE`);
  [admin, editor, viewer] = [await staff("ADMIN"), await staff("COUNSELOR"), await staff("VIEWER")];
  await run(admin, { op: "approver.set", staff: admin.id, approved: true });
});
async function make(over: object = {}, stage?: string) {
  const id = `p${randomUUID().slice(0, 8)}`;
  await run(editor, { op: "post.create", id, post: post(over) });
  if (stage) await run(editor, { op: "post.stage", ...(await at(editor, id)), stage });
  return id;
}
const decide = async (a: StaffUser, id: string, decision = "approved", note = "") =>
  run(a, { op: "post.decide", ...(await at(a, id)), decision, note, content: contentKey(await get(a, id)) });
const approved = async (id: string) => {
  const s = await contentState(admin);
  return isApproved(contentKey(s.posts.find((p) => p.id === id)!), s.approvals.filter((x) => x.post === id && s.team.approvers.includes(x.by)));
};

describe("content calendar", () => {
  it("lets readers comment but not change posts", async () => {
    const id = await make();
    await expect(run(viewer, { op: "post.stage", ...(await at(viewer, id)), stage: "draft" })).rejects.toThrow(/Your role/);
    await expect(run(viewer, { op: "post.create", id: "x1", post: post() })).rejects.toThrow(/Your role/);
    await run(viewer, { op: "comment.add", post: id, text: "Looks good" });
    expect((await contentState(viewer)).comments).toMatchObject([{ text: "Looks good", by: viewer.id }]);
  });

  it("only lets approvers approve, and only an admin choose them", async () => {
    const id = await make({}, "review");
    await expect(decide(editor, id)).rejects.toThrow(/approver/);
    await expect(run(editor, { op: "approver.set", staff: editor.id, approved: true })).rejects.toThrow(/admin/);
    await run(editor, { op: "approver.ask" });
    expect((await contentState(admin)).people).toEqual([{ id: editor.id }]);
    await expect(decide(editor, id)).rejects.toThrow(/approver/);
    await run(admin, { op: "approver.set", staff: editor.id, approved: true });
    await decide(editor, id);
    expect(await approved(id)).toBe(true);
  });

  it("asking again never demotes or promotes anyone", async () => {
    await run(admin, { op: "approver.ask" });
    expect((await contentState(admin)).team.approvers).toEqual([admin.id]);
  });

  it("cancels the approval on any change to what was approved, but not on details", async () => {
    for (const change of [{ caption: "New" }, { date: "2027-01-11" }, { time: "10:00" }, { link: "https://example.test/a" }, { brief: "Slides" }, { format: "Link" }]) {
      const id = await make({}, "review");
      await decide(admin, id);
      await run(editor, { op: "post.edit", ...(await at(editor, id)), post: post({ owner: "Asha", measure: "Votes" }) });
      expect(await approved(id)).toBe(true);
      await run(editor, { op: "post.edit", ...(await at(editor, id)), post: post(change) });
      expect(await approved(id), JSON.stringify(change)).toBe(false);
    }
  });

  it("refuses to approve something other than what was on screen", async () => {
    const id = await make({}, "review");
    const seen = { ...(await at(admin, id)), content: contentKey(await get(admin, id)) };
    await run(editor, { op: "post.edit", ...(await at(editor, id)), post: post({ caption: "Swapped" }) });
    await expect(run(admin, { op: "post.decide", ...seen, decision: "approved" })).rejects.toThrow(/Someone else changed/);
    await expect(run(admin, { op: "post.decide", ...seen, ...(await at(admin, id)), decision: "approved" })).rejects.toThrow(/Someone else changed/);
  });

  it("needs a caption and a creative before review, and approval before scheduling", async () => {
    const bare = await make({ caption: " " });
    await expect(run(editor, { op: "post.stage", ...(await at(editor, bare)), stage: "review" })).rejects.toThrow(/caption/);
    const image = await make({ format: "Image" });
    await expect(run(editor, { op: "post.stage", ...(await at(editor, image)), stage: "review" })).rejects.toThrow(/creative/);
    const draft = await make();
    await expect(decide(admin, draft)).rejects.toThrow(/sent for approval/);
    const id = await make({}, "review");
    await expect(run(editor, { op: "post.scheduled", ...(await at(editor, id)) })).rejects.toThrow(/approved/);
    await expect(run(editor, { op: "post.live", ...(await at(editor, id)), url: "https://example.test/p" })).rejects.toThrow(/approval/);
    await decide(admin, id);
    await run(editor, { op: "post.scheduled", ...(await at(editor, id)) });
    expect(await get(editor, id)).toMatchObject({ stage: "scheduled" });
  });

  it("locks scheduled posts, and leaves Buffer's posts to Buffer", async () => {
    const id = await make({}, "review");
    await decide(admin, id);
    await run(editor, { op: "post.scheduled", ...(await at(editor, id)) });
    for (const op of [{ op: "post.edit", post: post({ title: "No" }) }, { op: "post.move", date: "2027-01-12" }, { op: "post.stage", stage: "draft" }, { op: "post.archive", archived: true }]) {
      await expect(run(editor, { ...op, ...(await at(editor, id)) }), op.op).rejects.toThrow(/locked/);
    }
    await db.contentPost.update({ where: { id }, data: { scheduled_id: "buffer1" } });
    await expect(run(editor, { op: "post.unlock", ...(await at(editor, id)) })).rejects.toThrow(/Buffer/);
    await db.contentPost.update({ where: { id }, data: { scheduled_id: null } });
    await run(editor, { op: "post.unlock", ...(await at(editor, id)) });
    expect((await get(editor, id)).stage).toBe("review");
  });

  it("records a withdrawn approval on the live history", async () => {
    const id = await make({}, "review");
    await decide(admin, id);
    await run(editor, { op: "post.scheduled", ...(await at(editor, id)) });
    await decide(admin, id, "changes", "Wrong price");
    await run(editor, { op: "post.live", ...(await at(editor, id)), url: "https://example.test/p" });
    expect((await get(editor, id)).log.map((l) => l.text)).toEqual(["Created", "Sent for approval", "Approved", "Marked as scheduled in LinkedIn", "Requested changes: Wrong price", "Published WITHOUT an approval on record"]);
  });

  it("refuses stale edits, past days and bad input", async () => {
    const id = await make();
    const old = await at(editor, id);
    await run(editor, { op: "post.move", ...old, date: "2027-01-12" });
    await expect(run(editor, { op: "post.move", ...old, date: "2027-01-13" })).rejects.toThrow(/Someone else changed/);
    await expect(run(editor, { op: "post.move", ...(await at(editor, id)), date: "2027-01-01" })).rejects.toThrow(/passed/);
    for (const over of [{ format: "Reel" }, { date: "2027-02-30" }, { time: "25:00" }, { title: " " }, { link: "javascript:alert(1)" }, { platform: "constructor" }]) {
      await expect(run(editor, { op: "post.create", id: "bad", post: post(over) }), JSON.stringify(over)).rejects.toThrow();
    }
    await expect(run(editor, { op: "post.create", id: "bad", post: post({ media: [{ id: "ghost" }] }) })).rejects.toThrow(/missing/);
  });

  it("lets only one of two simultaneous edits win", async () => {
    const id = await make();
    const v = await at(editor, id);
    const r = await Promise.allSettled(["2027-01-12", "2027-01-13"].map((date) => run(editor, { op: "post.move", ...v, date })));
    expect(r.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
  });

  it("turns an idea into one post, once", async () => {
    await run(editor, { op: "idea.add", title: "Idea", platform: "LinkedIn" });
    const [idea] = (await contentState(editor)).ideas;
    await run(editor, { op: "post.create", id: "one", idea: idea.id, post: post() });
    await expect(run(editor, { op: "post.create", id: "two", idea: idea.id, post: post() })).rejects.toThrow(/already planned/);
    expect(await get(editor, "two")).toBeUndefined();
  });

  it("counts posts waiting for approval, and stops counting a leaver's approval", async () => {
    const id = await make({}, "review");
    expect(await awaitingApproval()).toBe(1);
    await decide(admin, id);
    expect(await awaitingApproval()).toBe(0);
    await db.staffUser.update({ where: { id: admin.id }, data: { is_active: false } });
    expect(await awaitingApproval()).toBe(1);
  });

  it("checks a file's real type", () => {
    expect(mediaMatches("image/jpeg", Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe(true);
    expect(mediaMatches("image/png", Buffer.from("<svg onload=x>"))).toBe(false);
    expect(mediaMatches("image/svg+xml", Buffer.from("<svg>"))).toBe(false);
  });
});
