import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { db } from "@/src/lib/db";
import { sweep } from "@/src/modules/content/automations";
import { calendarReady } from "@/src/modules/content/service";

export const maxDuration = 60;
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Daily pass over the content automations, so a shoot reminder or a missed
 * deadline shows up even when nobody opened the workspace. Vercel Cron calls
 * this with `Authorization: Bearer $CRON_SECRET`; anything else is refused.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not configured" }, { status: 503 });
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await calendarReady())) return NextResponse.json({ paused: true });
  // Follow-ups need an author: the longest-standing admin.
  const admin = await db.staffUser.findFirst({ where: { role: "ADMIN", is_active: true }, orderBy: { created_at: "asc" }, select: { id: true } });
  if (!admin) return NextResponse.json({ paused: true });
  return NextResponse.json({ ok: true, ...(await sweep(admin.id)) });
}
