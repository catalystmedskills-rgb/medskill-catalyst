import { db } from "@/src/lib/db";
import { createHmac, timingSafeEqual } from "node:crypto";
import { normalizeIndianMobile } from "@/src/modules/masterclass/schema";
export function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  return process.env.WA_VERIFY_TOKEN &&
    q.get("hub.verify_token") === process.env.WA_VERIFY_TOKEN &&
    q.get("hub.mode") === "subscribe"
    ? new Response(q.get("hub.challenge"))
    : new Response(null, { status: 403 });
}
export async function POST(req: Request) {
  const secret = process.env.WA_APP_SECRET;
  if (!secret) return new Response(null, { status: 503 });
  const raw = await req.text();
  const expected = Buffer.from(
    "sha256=" + createHmac("sha256", secret).update(raw).digest("hex"),
  );
  const given = Buffer.from(req.headers.get("x-hub-signature-256") || "");
  if (given.length !== expected.length || !timingSafeEqual(given, expected))
    return new Response(null, { status: 403 });
  for (const entry of JSON.parse(raw).entry || [])
    for (const change of entry.changes || []) {
      if (
        !process.env.WA_PHONE_ID ||
        change.value?.metadata?.phone_number_id !== process.env.WA_PHONE_ID
      )
        continue;
      for (const message of change.value?.messages || []) {
        const phone = normalizeIndianMobile(message.from);
        if (
          phone &&
          /^(stop|unsubscribe|cancel|opt out)$/i.test(
            message.text?.body?.trim() || message.button?.text || "",
          )
        ) {
          await db.workshopBooking.updateMany({
            where: { phone },
            data: { whatsapp: false },
          });
        }
      }
    }
  return Response.json({ ok: true });
}
