import { it, expect, vi, afterEach } from "vitest";
import { createHmac } from "node:crypto";
import { db } from "@/src/lib/db";
import { POST as order } from "@/src/app/api/workshop/order/route";
import { POST as hook } from "@/src/app/api/webhooks/razorpay/route";
import { mode, START } from "@/src/modules/workshop/event";
import { deliver, schedule } from "@/src/modules/workshop/mail";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
it("closes on time and schedules only eligible dates and follow-ups", () => {
  expect(mode(START)).toBe("closed");
  expect(schedule(START - 500, false).map((x) => x.kind)).toEqual([
    "confirmation",
    "sunday",
    "recap",
  ]);
  expect(schedule(START - 10 * 86400000, true)).toHaveLength(6);
});
it("checks price and origin, reuses orders, handles duplicate captures, retries and refunds", async () => {
  vi.spyOn(Date, "now").mockReturnValue(START - 10 * 86400000);
  for (const [k, v] of Object.entries({
    FOUNDATION_ENABLED: "true",
    FOUNDATION_OPEN: "true",
    FOUNDATION_DAY1_URL: "https://zoom.us/j/12345678",
    FOUNDATION_DAY2_URL: "https://zoom.us/j/87654321",
    RAZORPAY_KEY_ID: "rzp_test_sample",
    RAZORPAY_KEY_SECRET: "local",
    RAZORPAY_WEBHOOK_SECRET: "local",
    CRON_SECRET: "local",
    RESEND_API_KEY: "local",
    VERCEL_ENV: "preview",
  }))
    vi.stubEnv(k, v);
  let mails = 0,
    orders = 0;
  vi.stubGlobal("fetch", async (url: string, o: RequestInit) => {
    if (url.endsWith("/orders")) {
      orders++;
      expect(JSON.parse(String(o.body)).amount).toBe(250000);
      return Response.json({
        id: "order_jan",
        currency: "INR",
        amount: 250000,
      });
    }
    if (url.endsWith("/emails")) {
      mails++;
      return Response.json(
        { id: "resend" },
        { status: mails === 1 ? 503 : 200 },
      );
    }
    throw Error("No external requests");
  });
  const book = (origin = "https://local.test") =>
    order(
      new Request("https://local.test/api/workshop/order", {
        method: "POST",
        headers: { origin },
        body: JSON.stringify({
          name: "Sample Learner",
          email: "sample@example.org",
          phone: "9876543210",
          stage: "Student",
          consent: "on",
          amount: 1,
          attribution: { utm_source: "campus" },
        }),
      }),
    );
  expect((await book("https://other.test")).status).toBe(403);
  expect((await book()).status).toBe(200);
  expect((await book()).status).toBe(200);
  expect(orders).toBe(1);
  const post = (
    id: string,
    amount: number,
    secret = "local",
    refund = false,
  ) => {
    const body = JSON.stringify({
      event: refund ? "refund.processed" : "payment.captured",
      payload: refund
        ? { refund: { entity: { payment_id: "pay_jan" } } }
        : {
            payment: {
              entity: {
                order_id: "order_jan",
                id: "pay_jan",
                amount,
                currency: "INR",
                status: "captured",
              },
            },
          },
    });
    return hook(
      new Request("https://local.test", {
        method: "POST",
        body,
        headers: {
          "x-razorpay-signature": createHmac("sha256", secret)
            .update(body)
            .digest("hex"),
          "x-razorpay-event-id": id,
        },
      }),
    );
  };
  expect((await post("invalid", 250000, "bad")).status).toBe(400);
  expect((await post("low", 1)).status).toBe(500);
  expect(mails).toBe(0);
  expect((await post("ok", 250000)).status).toBe(200);
  expect((await post("ok", 250000)).status).toBe(200);
  expect(mails).toBe(1);
  await db.workshopMessage.updateMany({
    where: { kind: "confirmation" },
    data: { due: new Date(0) },
  });
  await deliver();
  await deliver();
  expect(mails).toBe(2);
  expect((await book()).status).toBe(409);
  expect((await post("refund", 250000, "local", true)).status).toBe(200);
  expect(
    await db.workshopBooking.count({ where: { refunded: { not: null } } }),
  ).toBe(1);
});

it("queues two WhatsApp reminders only with opt-in and honors signed STOP", async () => {
  expect(
    schedule(START - 72 * 3600000, false, true).filter((m) =>
      m.kind.startsWith("wa_"),
    ),
  ).toHaveLength(2);
  expect(
    schedule(START - 72 * 3600000, false).some((m) => m.kind.startsWith("wa_")),
  ).toBe(false);
  const { POST } = await import("@/src/app/api/workshop/whatsapp/route");
  vi.stubEnv("WA_APP_SECRET", "local");
  vi.stubEnv("WA_PHONE_ID", "1234");
  const b = await db.workshopBooking.create({
    data: {
      name: "Second Sample",
      event: "sample",
      amount: 250000,
      email: "other@example.com",
      phone: "+919000000010",
      consentVersion: "test",
      attribution: {},
      stage: "Graduate",
      whatsapp: true,
    },
  });
  const body = JSON.stringify({
    entry: [
      {
        changes: [
          {
            value: {
              metadata: { phone_number_id: "1234" },
              messages: [{ from: "919000000010", text: { body: "Stop" } }],
            },
          },
        ],
      },
    ],
  });
  const post = (secret: string) =>
    POST(
      new Request("https://local.test", {
        method: "POST",
        body,
        headers: {
          "x-hub-signature-256":
            "sha256=" + createHmac("sha256", secret).update(body).digest("hex"),
        },
      }),
    );
  expect((await post("wrong")).status).toBe(403);
  expect((await post("local")).status).toBe(200);
  expect(
    (await db.workshopBooking.findUniqueOrThrow({ where: { id: b.id } }))
      .whatsapp,
  ).toBe(false);
});
