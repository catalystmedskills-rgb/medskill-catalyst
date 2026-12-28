/**
 * Import a campaign plan as proposals. Nothing is approved, scheduled or
 * assigned, and an item the team has already touched is never overwritten.
 * Safe to repeat.
 *
 *   npx tsx --conditions=react-server scripts/import-content-campaign.ts <plan.json> <owner email>
 *
 * The plan file is private content: keep it out of this repository.
 */
import { readFile } from "node:fs/promises";
import { config } from "dotenv";
import { z } from "zod";
config({ path: ".env.local", quiet: true });

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const plan = z.object({
  campaign: z.object({ id: z.string(), name: z.string(), event_name: z.string(), starts_on: day, ends_on: day, event_starts: day.nullable(), event_ends: day.nullable(), utm_campaign: z.string(), goal: z.string() }),
  speakers: z.array(z.string()),
  items: z.array(
    z.object({
      code: z.string(), title: z.string(), platform: z.string(), format: z.string(), date: day, time: z.string(), due: day.nullable(), audience: z.string(), maker: z.string(), measure: z.string(), link: z.string(), cta: z.string(),
      brief: z.string(), script: z.string(), direction: z.string(), captions: z.array(z.object({ id: z.string(), text: z.string() })),
    }),
  ),
});

async function main() {
  const [file, email] = process.argv.slice(2);
  if (!file || !email) throw new Error("Usage: import-content-campaign.ts <plan.json> <owner email>");
  const { campaign, speakers, items } = plan.parse(JSON.parse(await readFile(file, "utf8")));
  const { db } = await import("../src/lib/db");
  const { saveVersion } = await import("../src/modules/content/store");
  const owner = await db.staffUser.findUnique({ where: { email } });
  if (!owner?.is_active || owner.role !== "ADMIN") throw new Error("The owner must be an active admin.");
  const at = (d: string) => new Date(`${d}T00:00:00Z`);

  const { id: campaignId, starts_on, ends_on, event_starts, event_ends, ...rest } = campaign;
  const dates = { starts_on: at(starts_on), ends_on: at(ends_on), event_starts: event_starts ? at(event_starts) : null, event_ends: event_ends ? at(event_ends) : null };
  await db.contentCampaign.upsert({ where: { id: campaignId }, create: { id: campaignId, ...rest, ...dates }, update: {} });
  for (const name of speakers) await db.contentSpeaker.upsert({ where: { name }, create: { name }, update: {} });

  const report = { added: 0, kept: 0 };
  for (const { due, date, captions, ...p } of items) {
    const id = `${campaignId}-${p.code}`;
    await db.$transaction(async (tx) => {
      if (await tx.contentPost.findUnique({ where: { id }, select: { id: true } })) return void report.kept++;
      await tx.contentPost.create({ data: { ...p, id, date: at(date), due: due ? at(due) : null, captions, caption: captions[0]?.text ?? "", campaign_id: campaignId, idea: "proposed", stage: "draft" } });
      await tx.contentEvent.create({ data: { post_id: id, actor_id: owner.id, text: `Proposed for ${campaign.name}` } });
      await saveVersion(tx, owner.id, id);
      report.added++;
    });
  }
  console.log(report);
  await db.$disconnect();
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
