import { randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/src/lib/db";
import type { StaffUser } from "@/src/generated/prisma/client";
import { finishUpload, localPath, startUpload } from "@/src/modules/content/media";
import { runPlanOperation } from "@/src/modules/content/plan";
import { startFootage } from "@/src/modules/workspace/production";
import { createWork } from "@/src/modules/hub/work";
import { setDetails } from "@/src/modules/workspace/work";

process.env.CREDENTIAL_STORAGE = "local";
const made: string[] = [];
const staff = (role: StaffUser["role"], name: string) => db.staffUser.create({ data: { clerk_user_id: randomUUID(), email: `${randomUUID()}@example.test`, name, role } });
let admin: StaffUser, speaker: StaffUser, other: StaffUser, post: string;
const mov = { name: "IMG_1.MOV", type: "video/quicktime", size: 24 };

beforeEach(async () => {
  await db.$executeRawUnsafe(`TRUNCATE content_posts, content_media, content_speakers, content_shoots, content_members, work_items CASCADE`);
  [admin, speaker, other] = [await staff("ADMIN", "Admin"), await staff("VIEWER", "Speaker"), await staff("VIEWER", "Other")];
  for (const s of [speaker, other]) await runPlanOperation(admin, { op: "speaker.save", name: s.name, staff_id: s.id, active: true });
  const sp = await db.contentSpeaker.findUniqueOrThrow({ where: { staff_id: speaker.id } });
  post = `p${randomUUID().slice(0, 8)}`;
  await runPlanOperation(admin, { op: "item.create", id: post, changes: { title: "Reel", platform: "Instagram", format: "Reel", date: "2027-01-10", time: "19:30", speaker_id: sp.id, owner_id: admin.id } });
});
afterAll(async () => { for (const id of made) await rm(id, { force: true }); });

describe("footage uploads", () => {
  it("takes a recording only from the speaker it belongs to, and remembers who started it", async () => {
    await expect(startFootage(other, { post, kind: "raw", file: mov })).rejects.toThrow(/not found/i);
    const t = await startFootage(speaker, { post, kind: "raw", file: mov });
    expect(await db.auditLog.count({ where: { action: "content.upload_started", entity_id: post, actor_id: speaker.id } })).toBe(1);
    expect((await db.contentMedia.findUniqueOrThrow({ where: { id: t.id } })).ready).toBe(false);
    await expect(startFootage(speaker, { post, kind: "final", file: { ...mov, type: "video/mp4" } })).rejects.toThrow(/not found/i);
  });
  it("counts a file only when all of it arrived and it is what it says", async () => {
    const t = await startFootage(speaker, { post, kind: "raw", file: mov });
    const m = await db.contentMedia.findUniqueOrThrow({ where: { id: t.id } });
    const at = localPath(m.storage_key);
    made.push(at);
    await expect(finishUpload(speaker, t.id)).rejects.toThrow(/arrive/);
    await mkdir(path.dirname(at), { recursive: true });
    const whole = Buffer.concat([Buffer.from([0, 0, 0, 20]), Buffer.from("ftypqt  "), Buffer.alloc(12)]);
    await writeFile(at, whole.subarray(0, 18));
    await expect(finishUpload(speaker, t.id)).rejects.toThrow(/incomplete/);
    await writeFile(at, whole);
    await expect(finishUpload(other, t.id)).rejects.toThrow(/not found/i);
    expect((await finishUpload(speaker, t.id)).id).toBe(t.id);
  });
  it("explains the size limit, and keeps MOV out of what gets published", async () => {
    await expect(startFootage(speaker, { post, kind: "raw", file: { ...mov, size: 400 * 1024 * 1024 } })).rejects.toThrow(/400 MB.*50 MB.*Drive/);
    await expect(startFootage(admin, { post, kind: "final", file: mov })).rejects.toThrow(/MP4/);
    await expect(startUpload(admin, mov)).rejects.toThrow(/MP4/);
  });
});

describe("task details", () => {
  it("refuses a circle of tasks waiting for each other", async () => {
    const add = (title: string) => createWork(admin, { area: "CONTENT", title, nextStep: "x", dueOn: "2027-01-10", ownerId: admin.id, notes: null });
    const [a, b] = [await add("A"), await add("B")];
    await setDetails(admin, { id: a.id, version: 1, priority: "high", helpers: [other.id], dependsOn: b.id });
    await expect(setDetails(admin, { id: b.id, version: 1, priority: "normal", helpers: [], dependsOn: a.id })).rejects.toThrow(/already waiting/);
    expect((await db.workItem.findUniqueOrThrow({ where: { id: a.id } })).collaborator_ids).toEqual([other.id]);
  });
});
