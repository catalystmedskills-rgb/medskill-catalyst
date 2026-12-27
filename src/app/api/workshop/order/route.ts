import { z } from "zod";
import { db } from "@/src/lib/db";
import { clientKey, consumeRequestAllowance } from "@/src/lib/rate-limit";
import { createRazorpayOrder } from "@/src/lib/razorpay";
import {
  emailField,
  fullNameField,
  normalizeIndianMobile,
} from "@/src/modules/masterclass/schema";
import { CONSENT, EVENT, PRICE, mode } from "@/src/modules/workshop/event";

const schema = z.object({
  name: fullNameField,
  email: emailField,
  phone: z
    .string()
    .max(20)
    .regex(/^[+\d ()-]+$/)
    .transform(normalizeIndianMobile),
  stage: z.enum(["Student", "Graduate", "Working professional"]),
  consent: z.literal("on"),
  whatsapp: z.literal("on").optional(),
  followup: z.literal("on").optional(),
  attribution: z.object({
    utm_source: z.string().max(100).optional(),
    utm_medium: z.string().max(100).optional(),
    utm_campaign: z.string().max(100).optional(),
    utm_content: z.string().max(100).optional(),
  }),
});
function fail(error: string, status: number) {
  return Response.json({ error }, { status });
}
export async function POST(req: Request) {
  const state = mode();
  if (state !== "live" && state !== "test")
    return fail("Booking is closed.", 403);
  if (req.headers.get("origin") !== new URL(req.url).origin)
    return fail("Invalid origin.", 403);
  if (Number(req.headers.get("content-length")) > 6000)
    return fail("Request too large.", 413);
  if (
    (
      await consumeRequestAllowance(clientKey(req.headers, "foundation"), {
        limit: 10,
        windowSeconds: 600,
      })
    ).blocked
  )
    return fail("Please try again in ten minutes.", 429);
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success || !parsed.data.phone)
    return fail("Check your name, email and Indian mobile number.", 400);
  const { name, email, phone, stage, attribution, whatsapp, followup } =
    parsed.data;
  try {
    const result = await db.$transaction(async (tx) => {
      const b = await tx.workshopBooking.upsert({
        where: { event_email: { event: EVENT, email } },
        update: {},
        create: {
          name,
          email,
          phone,
          stage,
          attribution,
          event: EVENT,
          amount: PRICE,
          whatsapp: !!whatsapp,
          followup: !!followup,
          consentVersion: CONSENT,
        },
      });
      if (
        b.phone !== phone ||
        b.paid ||
        b.amount !== PRICE ||
        b.name !== name ||
        b.whatsapp !== !!whatsapp ||
        b.followup !== !!followup
      )
        return null;
      if (b.orderId) return b.orderId;
      const order = await createRazorpayOrder({
        amountPaise: PRICE,
        receipt: b.id,
        notes: { event: EVENT },
      });
      if (order.amount !== PRICE || order.currency !== "INR")
        throw Error("Order mismatch");
      const claim = await tx.workshopBooking.updateMany({
        where: { id: b.id, orderId: null },
        data: { orderId: order.id },
      });
      return claim.count ? order.id : null;
    });
    if (result)
      return Response.json({
        order_id: result,
        key: process.env.RAZORPAY_KEY_ID,
        amount: PRICE,
        currency: "INR",
      });
  } catch (err) {
    if ((err as { code?: string }).code !== "P2002")
      return fail("Checkout unavailable. Please retry shortly.", 503);
  }
  return fail(
    "Please check your previous registration or contact support before paying again.",
    409,
  );
}
