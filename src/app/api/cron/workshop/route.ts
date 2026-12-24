import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { deliver } from "@/src/modules/workshop/mail";

export const maxDuration = 60;
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Durable retry for workshop confirmation emails. Vercel Cron calls this
 * with `Authorization: Bearer $CRON_SECRET`; anything else is refused.
 */
function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function GET(req: Request) {
  if (!process.env.CRON_SECRET) {
    return NextResponse.json(
      { error: "CRON_SECRET is not configured" },
      { status: 503 },
    );
  }
  if (!authorized(req))
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    if (process.env.FOUNDATION_ENABLED !== "true")
      return NextResponse.json({ paused: true });
    const result = await deliver();
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    console.error("[cron] workshop email sweep failed:", err);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
