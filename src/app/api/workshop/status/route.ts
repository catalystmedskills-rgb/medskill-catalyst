import { groupInvite } from "@/src/modules/workshop/confirmation";
import { db } from "@/src/lib/db";
import { clientKey, consumeRequestAllowance } from "@/src/lib/rate-limit";
import { EVENT, PRICE, mode } from "@/src/modules/workshop/event";

import { verifyPaymentSignature } from "@/src/lib/razorpay";
import { capture } from "@/src/modules/workshop/mail";

// A local test server cannot receive public webhooks. Verify the signed
// checkout response and retrieve the capture from Razorpay's test account.
// Production still requires the webhook.
async function reconcileTestOrder(
  orderId: string,
  paymentId: string,
  signature: string,
) {
  const booking = await db.workshopBooking.findUnique({
    where: { orderId },
    select: { orderId: true, paid: true, event: true, refunded: true },
  });
  if (
    !booking?.orderId ||
    booking.event !== EVENT ||
    booking.paid ||
    booking.refunded ||
    !verifyPaymentSignature({ orderId: booking.orderId, paymentId, signature })
  )
    return;
  const auth = Buffer.from(
    process.env.RAZORPAY_KEY_ID + ":" + process.env.RAZORPAY_KEY_SECRET,
  ).toString("base64");
  const response = await fetch(
    "https://api.razorpay.com/v1/payments/" + paymentId,
    {
      headers: { Authorization: "Basic " + auth },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    },
  );
  if (!response.ok) return;
  const payment = await response.json();
  if (
    payment.id === paymentId &&
    payment.order_id === booking.orderId &&
    payment.status === "captured" &&
    payment.captured === true &&
    payment.amount_refunded === 0 &&
    payment.amount === PRICE &&
    payment.currency === "INR"
  )
    await capture(payment);
}

export async function POST(req: Request) {
  if (
    !["live", "test"].includes(mode()) ||
    req.headers.get("origin") !== new URL(req.url).origin
  )
    return new Response(null, { status: 403 });
  if (
    Number(req.headers.get("content-length")) > 500 ||
    (
      await consumeRequestAllowance(clientKey(req.headers, "workshop-status"), {
        limit: 90,
        windowSeconds: 60,
      })
    ).blocked
  )
    return new Response(null, { status: 429 });
  const body = await req.json().catch(() => null);
  if (
    typeof body?.orderId !== "string" ||
    !/^order_[a-zA-Z0-9]{6,64}$/.test(body.orderId) ||
    typeof body.paymentId !== "string" ||
    !/^pay_[a-zA-Z0-9]{6,64}$/.test(body.paymentId)
  )
    return new Response(null, { status: 400 });
  if (
    mode() === "test" &&
    typeof body.signature === "string" &&
    /^[a-f0-9]{64}$/.test(body.signature)
  ) {
    await reconcileTestOrder(body.orderId, body.paymentId, body.signature);
  }
  const paid = await db.workshopBooking.findFirst({
    where: {
      event: EVENT,
      amount: PRICE,
      orderId: body.orderId,
      paymentId: body.paymentId,
      paid: { not: null },
      refunded: null,
    },
    select: { paid: true },
  });
  return Response.json(
    {
      confirmed: !!paid,
      group:
        paid &&
        mode() === "live" &&
        typeof body.signature === "string" &&
        /^[a-f0-9]{64}$/.test(body.signature) &&
        verifyPaymentSignature({
          orderId: body.orderId,
          paymentId: body.paymentId,
          signature: body.signature,
        })
          ? groupInvite()
          : undefined,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
