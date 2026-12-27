/**
 * Copies the earlier calendar page's posts, files, tasks and the owner's real
 * approvals into the admin.
 *
 *   npx tsx --conditions=react-server scripts/import-content-calendar.ts <export folder> <owner email>
 *
 * The folder holds posts.txt, tasks.txt and approvals.txt (one JSON document per
 * line) and media/<file id>.jpg. Safe to repeat: a post nobody has touched in the
 * admin is brought up to date, and any other post is left alone and listed.
 */
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { db } from "@/src/lib/db";
import { Prisma } from "@/src/generated/prisma/client";
import { importMedia } from "@/src/modules/content/media";
import { contentKey, type MediaRef } from "@/src/modules/content/rules";

type Doc = { id: string; data: Record<string, any> };

async function docs(file: string): Promise<Doc[]> {
  const text = await readFile(file, "utf8");
  return text.split("\n").flatMap((l) => {
    const at = l.indexOf('{"');
    if (at < 0) return [];
    const d = JSON.parse(l.slice(at));
    return d.id && d.data ? [d as Doc] : [];
  });
}
const day = (d: string) => new Date(`${d}T00:00:00Z`);

async function main() {
  const [dir, email] = process.argv.slice(2);
  if (!dir || !email) throw new Error("Usage: import-content-calendar.ts <export folder> <owner email>");
  const owner = await db.staffUser.findUnique({ where: { email } });
  if (!owner?.is_active || owner.role !== "ADMIN") throw new Error("The owner must be an active admin.");

  const posts = await docs(path.join(dir, "posts.txt"));
  const approvals = new Map((await docs(path.join(dir, "approvals.txt"))).map((a) => [a.id, a.data]));
  const tasks = await docs(path.join(dir, "tasks.txt"));
  const stored = await readdir(path.join(dir, "media"));

  // Files first: a post must never point at one that isn't there.
  const media = new Map<string, MediaRef>(posts.flatMap((p) => (p.data.media ?? []).map((m: MediaRef) => [m.id, m] as const)));
  const lost = [...media.keys()].filter((id) => !stored.some((f) => f.startsWith(id)));
  if (lost.length) throw new Error(`Missing files: ${lost.join(", ")}`);
  for (const m of media.values()) {
    const file = stored.find((f) => f.startsWith(m.id))!;
    await importMedia({ ...m, bytes: await readFile(path.join(dir, "media", file)) });
  }

  const report = { added: 0, updated: 0, approvals: 0, tasks: 0, left: [] as string[] };
  await db.contentApprover.upsert({ where: { staff_id: owner.id }, create: { staff_id: owner.id, approved: true }, update: {} });

  for (const { id, data: p } of posts) {
    const refs = (p.media ?? []).map((m: MediaRef) => ({ id: m.id, type: m.type, name: m.name }));
    const row = {
      code: p.code ?? "", title: p.title, platform: p.platform, format: p.format, date: day(p.date), time: p.time,
      caption: p.caption ?? "", brief: p.brief ?? "", link: p.link ?? "", audience: p.audience ?? "", maker: p.owner ?? "",
      due: p.due ? day(p.due) : null, measure: p.measure ?? "", media: refs, media_urls: p.mediaUrls ?? [],
      stage: p.stage, archived: !!p.archived, publish_url: p.publishUrl || null, outcome: p.outcome ?? "",
      scheduled_id: p.scheduledId || null, queue_problem: p.queueProblem ?? "", buffer_files: p.bufferFiles ?? Prisma.DbNull,
    };
    await db.$transaction(async (tx) => {
      const old = await tx.contentPost.findUnique({ where: { id } });
      if (old && old.version > 1) return void report.left.push(id);
      await tx.contentPost.upsert({ where: { id }, create: { id, ...row }, update: row });
      await tx.contentEvent.deleteMany({ where: { post_id: id } });
      await tx.contentEvent.createMany({
        data: (p.log ?? []).map((l: { at: number; by: string; text: string }) => ({ post_id: id, actor_id: l.by ? owner.id : null, text: l.text, at: new Date(l.at) })),
      });
      await tx.contentApproval.deleteMany({ where: { post_id: id } });
      const a = approvals.get(id);
      // Only a decision on exactly this version carries over.
      if (a && a.content === contentKey(p as Parameters<typeof contentKey>[0])) {
        await tx.contentApproval.create({ data: { post_id: id, staff_id: owner.id, decision: a.decision, note: a.note ?? "", content: a.content, at: new Date(a.at) } });
        report.approvals++;
      }
      if (old) report.updated++;
      else report.added++;
    });
  }
  for (const { id, data: t } of tasks) {
    if (await db.contentTask.findUnique({ where: { id } })) continue;
    await db.contentTask.create({ data: { id, title: t.title, detail: t.detail ?? "", sort_order: t.order ?? null, done: !!t.done, at: new Date(t.at) } });
    report.tasks++;
  }
  console.log({ files: media.size, ...report });
}

main().then(() => db.$disconnect()).catch(async (e) => {
  console.error(e instanceof Error ? e.message : e);
  await db.$disconnect();
  process.exit(1);
});
