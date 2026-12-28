import { describe, it, expect, vi, afterEach } from "vitest";
import { createHmac } from "node:crypto";
import { existsSync } from "node:fs";
import { db } from "@/src/lib/db";
import { POST as status } from "@/src/app/api/workshop/status/route";
import { POST as order } from "@/src/app/api/workshop/order/route";
import { POST as hook } from "@/src/app/api/webhooks/razorpay/route";
import { CONSENT, EVENT, mode, pageState, START } from "@/src/modules/workshop/event";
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
    "day2",
    "recap",
  ]);
  expect(schedule(START - 10 * 86400000, true).map((x) => x.kind)).toEqual([
    "confirmation",
    "listing",
    "tomorrow",
    "day1",
    "day2",
    "recap",
    "immersion",
  ]);
});
it("never shows the simulated checkout in production", () => {
  const before = START - 10 * 86400000;
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("FOUNDATION_ENABLED", "");
  vi.stubEnv("WORKSHOP_PROTOTYPE", "");
  expect(pageState(before)).toBe("soon");
  vi.stubEnv("WORKSHOP_PROTOTYPE", "true");
  expect(pageState(before)).toBe("soon");
  expect(pageState(START)).toBe("closed");
  vi.stubEnv("VERCEL_ENV", "");
  expect(pageState(before)).toBe("preview");
  for (const [k, v] of Object.entries({
    WORKSHOP_PROTOTYPE: "",
    VERCEL_ENV: "production",
    FOUNDATION_ENABLED: "true",
    FOUNDATION_OPEN: "true",
    FOUNDATION_DAY1_URL: "https://zoom.us/j/12345678",
    FOUNDATION_DAY2_URL: "https://zoom.us/j/87654321",
    DATABASE_URL: "local",
    CRON_SECRET: "local",
    RAZORPAY_KEY_ID: "rzp_live_sample",
    RAZORPAY_KEY_SECRET: "local",
    RAZORPAY_WEBHOOK_SECRET: "local",
    RESEND_API_KEY: "local",
  }))
    vi.stubEnv(k, v);
  expect(pageState(before)).toBe("live");
  vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_sample");
  expect(pageState(before)).toBe("soon");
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
        id: "order_jan2027",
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
  const confirmed = async (paymentId = "pay_jan2027") => {
    const response = await status(
      new Request("https://local.test/api/workshop/status", {
        method: "POST",
        headers: { origin: "https://local.test" },
        body: JSON.stringify({ orderId: "order_jan2027", paymentId }),
      }),
    );
    return response.json();
  };
  expect(await confirmed()).toEqual({ confirmed: false });
  const post = (
    id: string,
    amount: number,
    secret = "local",
    refund = false,
  ) => {
    const body = JSON.stringify({
      event: refund ? "refund.processed" : "payment.captured",
      payload: refund
        ? { refund: { entity: { id: "rfnd_jan2027", payment_id: "pay_jan2027", amount: 250000, currency: "INR" } } }
        : {
            payment: {
              entity: {
                order_id: "order_jan2027",
                id: "pay_jan2027",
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
  expect(await confirmed()).toEqual({ confirmed: true });
  expect(await confirmed("pay_another")).toEqual({ confirmed: false });
  await db.workshopMessage.updateMany({
    where: { kind: "confirmation" },
    data: { due: new Date(0) },
  });
  await deliver();
  await deliver();
  expect(mails).toBe(2);
  expect((await book()).status).toBe(409);
  expect((await post("refund", 250000, "local", true)).status).toBe(200);
  expect(await confirmed()).toEqual({ confirmed: false });
  expect(
    await db.workshopBooking.count({ where: { refunded: { not: null } } }),
  ).toBe(1);
});

it("queues WhatsApp messages only with opt-in and honors signed STOP", async () => {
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

it("reconciles signed test checkout once and puts each Zoom link on its own day", async () => {
  vi.spyOn(Date, "now").mockReturnValue(START - 86400000);
  const urls = [
    "https://zoom.us/j/12345678?pwd=first&lang=en",
    "https://zoom.us/j/87654321?pwd=second",
  ];
  for (const [key, value] of Object.entries({
    FOUNDATION_ENABLED: "true",
    FOUNDATION_OPEN: "true",
    FOUNDATION_DAY1_URL: urls[0],
    FOUNDATION_DAY2_URL: urls[1],
    RAZORPAY_KEY_ID: "rzp_test_sample",
    RAZORPAY_KEY_SECRET: "local",
    RAZORPAY_WEBHOOK_SECRET: "local",
    CRON_SECRET: "local",
    RESEND_API_KEY: "local",
    VERCEL_ENV: "preview",
  }))
    vi.stubEnv(key, value);
  const orderId = "order_testlocal",
    paymentId = "pay_testlocal";
  const b = await db.workshopBooking.create({
    data: {
      orderId,
      event: "foundation-2027-01-23",
      amount: 250000,
      name: "Test Student",
      email: "workshop@example.org",
      phone: "+919000000011",
      stage: "Student",
      attribution: {},
      consentVersion: "foundation-v1",
    },
  });
  const signature = createHmac("sha256", "local")
    .update(orderId + "|" + paymentId)
    .digest("hex");
  let captured = false,
    lookups = 0;
  const mail: { html: string; text: string; subject: string }[] = [];
  vi.stubGlobal("fetch", async (url: string, opts: RequestInit) => {
    if (url.endsWith("/emails")) {
      mail.push(JSON.parse(String(opts.body)));
      return Response.json({ id: "test" });
    }
    if (url.endsWith("/payments/" + paymentId)) {
      lookups++;
      return Response.json({
        id: paymentId,
        order_id: orderId,
        amount: 250000,
        currency: "INR",
        amount_refunded: 0,
        captured,
        status: captured ? "captured" : "authorized",
      });
    }
    throw Error("Unexpected request");
  });
  async function check(sig: string) {
    const result = await status(
      new Request("https://local.test/api/workshop/status", {
        method: "POST",
        headers: { origin: "https://local.test" },
        body: JSON.stringify({ orderId, paymentId, signature: sig }),
      }),
    );
    return (await result.json()).confirmed;
  }
  expect(await check("0".repeat(64))).toBe(false);
  expect(lookups).toBe(0);
  expect(await check(signature)).toBe(false);
  expect(mail).toHaveLength(0);
  captured = true;
  expect(await check(signature)).toBe(true);
  expect(await check(signature)).toBe(true);
  expect(mail).toHaveLength(1);
  expect(mail[0].subject).toContain("[TEST]");
  expect(
    [...mail[0].html.matchAll(/href="(https:[^"]+)"/g)]
      .map((m) => m[1].replaceAll("&amp;", "&"))
      .filter((url) => !url.startsWith("https://calendar.google.com/")),
  ).toEqual(urls);
  urls.forEach((url) => expect(mail[0].text).toContain(url));
  expect(await db.workshopMessage.count({ where: { bookingId: b.id } })).toBe(
    1,
  );
});

import {
  confirmationEmail,
  groupInvite,
  noteEmail,
  notes,
  type Note,
} from "@/src/modules/workshop/confirmation";
import {
  templatePayload,
  templateSpec,
  waNotes,
  type WaNote,
} from "@/src/modules/workshop/templates";
import { sendReminder, whatsappReady } from "@/src/modules/workshop/whatsapp";
const h = 3600000;
const ist = (d: Date) =>
  new Date(+d + 5.5 * h).toISOString().slice(5, 16).replace("T", " ");
it("sends everyone the emails and adds WhatsApp without replacing them", () => {
  const early = START - 500 * h;
  const emails = schedule(early, false);
  expect(emails.slice(1).map((m) => [m.kind, ist(m.due)])).toEqual([
    ["people", "01-05 18:00"],
    ["jobs", "01-12 18:00"],
    ["listing", "01-17 11:00"],
    ["tomorrow", "01-22 18:00"],
    ["day1", "01-23 17:00"],
    ["day2", "01-24 17:00"],
    ["recap", "01-25 12:00"],
  ]);
  const both = schedule(early, false, true);
  expect(both.filter((m) => !m.kind.startsWith("wa_"))).toEqual(emails);
  expect(
    both
      .filter((m) => m.kind.startsWith("wa_"))
      .map((m) => [m.kind, ist(m.due)]),
  ).toEqual([
    ["wa_jobs", "01-13 18:00"],
    ["wa_listing", "01-19 18:00"],
    ["wa_day1", "01-23 17:15"],
    ["wa_day2", "01-24 17:15"],
  ]);
  // Bought the evening before: no pile-up on top of the confirmation.
  expect(schedule(START - 20 * h, false, true).map((m) => m.kind)).toEqual([
    "confirmation",
    "day1",
    "wa_day1",
    "day2",
    "wa_day2",
    "recap",
  ]);
});
it("builds every email with the right links, no dashes and a readable text version", () => {
  const urls = ["https://zoom.us/j/12345678?a=1&b=2", "https://zoom.us/j/87654321"];
  const links = { tomorrow: [0, 1], day1: [0], day2: [1] } as Partial<
    Record<Note, number[]>
  >;
  const all = (Object.keys(notes) as Note[]).map(
    (kind) => [links[kind] ?? [], noteEmail(kind, urls, "<b>Asha</b>")] as const,
  );
  all.push([[0, 1], confirmationEmail(urls, false, "<b>Asha</b>")]);
  for (const [expected, mail] of all) {
    urls.forEach((url, i) =>
      expect(mail.text.includes(url)).toBe(expected.includes(i)),
    );
    expect(mail.html).not.toContain("<b>Asha");
    expect(mail.text.replaceAll("<b>Asha</b>", "")).not.toMatch(/<\/?(p|b|td|a|div|table)\b|&(amp|nbsp|lt);/);
    expect(mail.subject + mail.text).not.toMatch(/[—–]|undefined/);
    for (const [, file] of mail.html.matchAll(
      /medskillscatalyst\.com\/((?:workshop|assets)\/[^"')]+)/g,
    ))
      expect(existsSync("public/" + file), file).toBe(true);
  }
  for (const kind of Object.keys(waNotes) as WaNote[]) {
    const { image, name } = templateSpec(kind);
    expect(name).toBe(`msc_jan27_${kind}_v2`);
    expect(existsSync("public/" + image.split(".com/")[1])).toBe(true);
  }
});
it("hides untrusted or missing groups and escapes learner names", () => {
  const urls = ["https://zoom.us/j/12345678", "https://zoom.us/j/87654321"];
  vi.stubEnv(
    "FOUNDATION_JAN27_GROUP_URL",
    "https://chat.whatsapp.com.example.org/not-a-group",
  );
  expect(groupInvite()).toBeUndefined();
  const link = "https://chat.whatsapp.com/ExampleTokenForTestsOnly";
  vi.stubEnv("FOUNDATION_JAN27_GROUP_URL", link);
  const mail = confirmationEmail(urls, false, "<script> Tester");
  expect(mail.html).not.toContain("<script>");
  expect(mail.html).toContain(link);
  expect(mail.text).toContain(link);
  expect(confirmationEmail(urls, true).html).not.toContain(link);
  expect(noteEmail("day2", urls).html).not.toContain(urls[0]);
  expect(noteEmail("day1", urls).text).not.toContain(urls[1]);
});
it("requires approval before using WhatsApp and only supplies the matching session link", async () => {
  const urls = ["https://zoom.us/j/12345678", "https://zoom.us/j/87654321"];
  const fetcher = vi
    .fn()
    .mockResolvedValue(Response.json({ messages: [{ id: "sample" }] }));
  vi.stubGlobal("fetch", fetcher);
  for (const [k, v] of Object.entries({
    FOUNDATION_WA_ENABLED: "true",
    WA_TOKEN: "sample",
    WA_VERIFY_TOKEN: "test",
    WA_APP_SECRET: "sample",
    WA_PHONE_ID: "1234",
    WA_VERSION: "v23.0",
    FOUNDATION_JAN27_TEMPLATES_APPROVED: "false",
  }))
    vi.stubEnv(k, v);
  expect(whatsappReady()).toBe(false);
  expect(await sendReminder("+919000000010", "wa_jobs", urls)).toBe(false);
  expect(fetcher).not.toHaveBeenCalled();
  vi.stubEnv("FOUNDATION_JAN27_TEMPLATES_APPROVED", "true");
  expect(await sendReminder("+919000000010", "wa_people", urls)).toBe(false);
  expect(await sendReminder("+919000000010", "wa_day2", urls)).toBe(true);
  const msg = JSON.parse(fetcher.mock.calls[0][1].body);
  expect(msg.template.components[0].parameters[0].image.link).toContain(
    "wa-day2.jpg",
  );
  expect(msg.template.components[1].parameters[0].text).toBe(urls[1]);
  expect(templatePayload("jobs", urls).components).toHaveLength(1);
});

it("limits cohort access to signed paid bookings, stops WhatsApp on opt-out and keeps emails going", async () => {
  const now = Date.now(),
    orderId = "order_access2027",
    paymentId = "pay_access2027";
  const group = "https://chat.whatsapp.com/ExampleTokenForTestsOnly";
  for (const [key, value] of Object.entries({
    FOUNDATION_JAN27_GROUP_URL: group,
    FOUNDATION_ENABLED: "true",
    FOUNDATION_OPEN: "true",
    WORKSHOP_PROTOTYPE: "false",
    VERCEL_ENV: "production",
    RAZORPAY_KEY_ID: "rzp_live_mock",
    RAZORPAY_KEY_SECRET: "local",
    RAZORPAY_WEBHOOK_SECRET: "local",
    CRON_SECRET: "local",
    RESEND_API_KEY: "local",
    FOUNDATION_DAY1_URL: "https://zoom.us/j/11112222",
    FOUNDATION_DAY2_URL: "https://zoom.us/j/33334444",
    FOUNDATION_WA_ENABLED: "true",
    WA_TOKEN: "mock",
    WA_APP_SECRET: "mock",
    WA_VERIFY_TOKEN: "mock",
    WA_PHONE_ID: "1234",
    WA_VERSION: "v23.0",
    FOUNDATION_JAN27_TEMPLATES_APPROVED: "true",
  }))
    vi.stubEnv(key, value);
  vi.spyOn(Date, "now").mockReturnValue(START - 12 * 86400000);
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string, opts: RequestInit) => {
    calls.push(url + " " + opts.body);
    return Response.json({ id: "mock" });
  });
  const b = await db.workshopBooking.create({
    data: {
      event: "foundation-2027-01-23",
      name: "Mock Learner",
      amount: 250000,
      orderId,
      phone: "+919000000012",
      email: "case@example.com",
      stage: "Student",
      whatsapp: true,
      attribution: {},
      consentVersion: CONSENT,
    },
  });
  const signature = createHmac("sha256", "local")
    .update(orderId + "|" + paymentId)
    .digest("hex");
  const check = async (sig: string) =>
    (
      await status(
        new Request("https://local.test/api/workshop/status", {
          method: "POST",
          headers: { origin: "https://local.test" },
          body: JSON.stringify({ orderId, paymentId, signature: sig }),
        }),
      )
    ).json();
  expect(await check(signature)).toEqual({ confirmed: false });
  const { capture } = await import("@/src/modules/workshop/mail");
  const payment = {
    id: paymentId,
    order_id: orderId,
    status: "captured",
    amount: 250000,
    currency: "INR",
  };
  await capture(payment);
  await capture(payment);
  expect(calls).toHaveLength(1);
  expect(calls[0]).toContain(group);
  expect((await check("0".repeat(64))).group).toBeUndefined();
  expect(await check(signature)).toEqual({ confirmed: true, group });
  const due = async (kind: string) =>
    db.workshopMessage.updateMany({
      where: { bookingId: b.id, kind },
      data: { due: new Date(now - 5000) },
    });
  vi.stubEnv("FOUNDATION_WA_ENABLED", "false");
  await due("wa_jobs");
  await deliver(b.id);
  expect(calls).toHaveLength(1); // Waits while WhatsApp is off.
  vi.stubEnv("FOUNDATION_WA_ENABLED", "true");
  await deliver(b.id);
  await deliver(b.id);
  expect(calls).toHaveLength(2);
  expect(calls[1]).toContain("msc_jan27_jobs_v2");
  await db.workshopBooking.update({
    where: { id: b.id },
    data: { whatsapp: false },
  });
  await due("wa_day1");
  await due("day1");
  await deliver(b.id);
  await deliver(b.id);
  expect(calls).toHaveLength(3);
  expect(calls[2]).toContain("api.resend.com");
  expect(calls[2]).toContain("11112222");
  expect(calls[2]).not.toContain("33334444");
  await db.workshopBooking.update({
    where: { id: b.id },
    data: { refunded: new Date() },
  });
  await due("day2");
  await deliver(b.id);
  expect(calls).toHaveLength(3);
  expect(await check(signature)).toEqual({ confirmed: false });
});

it("keeps calendar and group actions hidden while pending and uses only confirmed minutes",()=>{
 const urls=["https://zoom.us/j/11112222","https://zoom.us/j/33334444"];
 vi.stubEnv("FOUNDATION_JAN27_GROUP_URL","");
 for(const duration of ["","0","invalid","-10","900"]){
   vi.stubEnv("FOUNDATION_JAN27_DURATION_MINUTES",duration);
   for(const msg of [confirmationEmail(urls,false),noteEmail("tomorrow",urls)]){
     expect(msg.html+msg.text).not.toMatch(/calendar.google.com|Join the January group/);
   }
 }
 vi.stubEnv("FOUNDATION_JAN27_DURATION_MINUTES","90");
 const msg=confirmationEmail(urls,false);
 const links=[...msg.text.matchAll(/https:\/\/calendar.google.com\/\S+/g)].map(m=>new URL(m[0]));
 expect(links.map(u=>u.searchParams.get("dates"))).toEqual(["20270123T123000Z/20270123T140000Z","20270124T123000Z/20270124T140000Z"]);
 for(const u of links)expect(decodeURIComponent(u.href)).not.toContain("zoom.us");
 for(const k of ["day1","day2"] as const)expect(noteEmail(k,urls).text).toContain("6 PM IST");
});

it("drains a cohort across the 30-message boundary without duplicate or expired reminders", async () => {
  const { EVENT } = await import("@/src/modules/workshop/event");
  const due = new Date(START - 3600000);
  vi.useFakeTimers({toFake:["Date"]});
  vi.setSystemTime(+due + 1000);
  const ids = Array.from({length:31},(_,i)=>"jan27_batch_"+i);
  try {
    vi.stubEnv("RAZORPAY_KEY_ID","rzp_live_mock");
    vi.stubEnv("RESEND_API_KEY","mock");
    vi.stubEnv("FOUNDATION_DAY1_URL","https://zoom.us/j/11112222");
    vi.stubEnv("FOUNDATION_DAY2_URL","https://zoom.us/j/33334444");
    const recipients:string[]=[];
    vi.stubGlobal("fetch",async (url:string,opts:RequestInit)=>{
      expect(url).toContain("api.resend.com");
      const data=JSON.parse(String(opts.body));
      expect(data.text).toContain("11112222");
      recipients.push(String(data.to));
      return Response.json({id:"mock"});
    });
    await db.workshopBooking.createMany({data:ids.map((id,i)=>({
      id,event:EVENT,name:"Batch Learner",email:id+"@example.com",
      phone:"+9191000000"+String(i).padStart(2,"0"),stage:"Student",
      consentVersion:CONSENT,attribution:{},amount:250000,paid:due
    }))});
    await db.workshopMessage.createMany({data:ids.map(bookingId=>({bookingId,kind:"day1",due}))});
    expect((await deliver()).delivered).toBe(30);
    expect((await deliver()).delivered).toBe(1);
    await db.workshopMessage.create({data:{bookingId:ids[0],kind:"tomorrow",due}});
    expect((await deliver()).delivered).toBe(0);
    expect(recipients).toHaveLength(31);
    expect(new Set(recipients).size).toBe(31);
  } finally {
    vi.useRealTimers();
    await db.workshopMessage.deleteMany({where:{bookingId:{in:ids}}});
    await db.workshopBooking.deleteMany({where:{id:{in:ids}}});
  }
},45000);

describe("refunds do not depend on the workshop switch", () => {
  const people = ["9000000001", "9000000002", "9000000003", "9000000004", "9000000005", "9000000006", "9000000007", "9000000008", "9000000009", "9000000010", "9000000011", "9000000012", "9000000013", "9000000014"];
  afterEach(async () => {
    await db.workshopMessage.deleteMany({ where: { booking: { phone: { in: people } } } });
    await db.workshopBooking.deleteMany({ where: { phone: { in: people } } });
    await forget();
  });
  // Refund totals come from stored messages, so each case starts with none of its own.
  const forget = () =>
    db.webhookEvent.deleteMany({ where: { payload: { path: ["payload", "payment", "entity", "id"], string_starts_with: "pay_refund" } } });
  const setup = (on: boolean) => {
    vi.spyOn(Date, "now").mockReturnValue(START - 10 * 86400000);
    for (const [k, v] of Object.entries({
      FOUNDATION_ENABLED: on ? "true" : "",
      FOUNDATION_DAY1_URL: "https://zoom.us/j/12345678",
      FOUNDATION_DAY2_URL: "https://zoom.us/j/87654321",
      RAZORPAY_KEY_ID: "rzp_test_sample",
      RAZORPAY_KEY_SECRET: "local",
      RAZORPAY_WEBHOOK_SECRET: "local",
      RESEND_API_KEY: "local",
    }))
      vi.stubEnv(k, v);
    const mails: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      if (!url.endsWith("/emails")) throw Error("No external requests");
      mails.push(url);
      return Response.json({ id: "resend" });
    });
    return mails;
  };
  const booking = (n: number, data: { paid?: Date; paymentId?: string } = {}) =>
    db.workshopBooking.create({
      data: {
        event: EVENT, name: "Sample Learner", email: `refund${n}@example.org`, phone: people[n - 1],
        stage: "Student", attribution: {}, consentVersion: CONSENT, amount: 250000, orderId: `order_refund${n}`, ...data,
      },
    });
  const send = (event: string, n: number, change: object = {}, { id = `evt_${crypto.randomUUID()}` as string | null, refund = {} as object, sign = (body: string): string | null => createHmac("sha256", "local").update(body).digest("hex") } = {}) => {
    const payment = { id: `pay_refund${n}`, order_id: `order_refund${n}`, amount: 250000, currency: "INR", status: "captured", captured: true, ...change };
    const body = JSON.stringify({
      event,
      payload: { payment: { entity: payment }, ...(event === "refund.processed" && { refund: { entity: { id: `rfnd_${n}`, payment_id: payment.id, amount: 250000, currency: "INR", status: "processed", ...refund } } }) },
    });
    return hook(new Request("https://local.test", {
      method: "POST",
      body,
      headers: { ...(sign(body) !== null && { "x-razorpay-signature": sign(body)! }), ...(id !== null && { "x-razorpay-event-id": id }) },
    }));
  };
  const row = (id: string) => db.workshopBooking.findUniqueOrThrow({ where: { id }, include: { messages: true } });

  it("records a refund while the workshop is off", async () => {
    setup(false);
    const { id } = await booking(1, { paid: new Date(), paymentId: "pay_refund1" });
    expect((await send("refund.processed", 1)).status).toBe(200);
    expect((await row(id)).refunded).not.toBeNull();
    // A late repeat of the capture is already dealt with, so Razorpay can stop sending it.
    expect((await send("payment.captured", 1)).status).toBe(200);
  });
  it("a refund that arrives before the capture is recorded stops the later confirmation", async () => {
    const off = setup(false);
    const { id } = await booking(2);
    expect((await send("payment.captured", 2)).status).toBe(500);
    expect((await send("refund.processed", 2)).status).toBe(200);
    expect(await row(id)).toMatchObject({ paymentId: "pay_refund2", refunded: expect.any(Date), messages: [] });
    vi.unstubAllGlobals();
    const on = setup(true);
    expect((await send("payment.captured", 2)).status).toBe(200);
    expect((await row(id)).messages).toEqual([]);
    expect([...off, ...on]).toEqual([]);
  });
  it("an automatic refund of an uncaptured attempt leaves the booking payable", async () => {
    const mails = setup(true);
    const { id } = await booking(3);
    expect((await send("refund.processed", 3, { id: "pay_attempt", status: "refunded", captured: false })).status).toBe(200);
    expect(await row(id)).toMatchObject({ paid: null, refunded: null, paymentId: null });
    expect((await send("payment.captured", 3)).status).toBe(200);
    expect(await row(id)).toMatchObject({ paid: expect.any(Date), refunded: null });
    expect(mails.length).toBe(1);
  });
  it("a refund of a different payment does not touch a paid booking", async () => {
    setup(true);
    const { id } = await booking(4, { paid: new Date(), paymentId: "pay_refund4" });
    expect((await send("refund.processed", 4, { id: "pay_other" })).status).toBe(200);
    expect((await row(id)).refunded).toBeNull();
  });
  it("ignores a refund that is unsigned, signed with another secret, or altered after signing", async () => {
    setup(true);
    const { id } = await booking(5, { paid: new Date(), paymentId: "pay_refund5" });
    const hmac = (secret: string, body: string) => createHmac("sha256", secret).update(body).digest("hex");
    const event = `evt_${crypto.randomUUID()}`;
    for (const sign of [() => null, () => "", (b: string) => hmac("other", b), (b: string) => hmac("local", b + " ")])
      expect((await send("refund.processed", 5, {}, { id: event, sign })).status).toBe(400);
    expect((await row(id)).refunded).toBeNull();
    // A rejected request must not use up the event id of the real one.
    expect(await db.webhookEvent.count({ where: { event_id: event } })).toBe(0);
    vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", "");
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await send("refund.processed", 5)).status).toBe(500);
  });
  it("records a repeated full refund once, keeping the first date", async () => {
    setup(true);
    const { id } = await booking(6, { paid: new Date(), paymentId: "pay_refund6" });
    const event = `evt_${crypto.randomUUID()}`;
    expect((await send("refund.processed", 6, {}, { id: event })).status).toBe(200);
    const first = new Date("2027-01-01T00:00:00Z");
    await db.workshopBooking.update({ where: { id }, data: { refunded: first } });
    expect(await (await send("refund.processed", 6, {}, { id: event })).json()).toMatchObject({ deduped: true });
    expect((await send("refund.processed", 6)).status).toBe(200);
    expect((await row(id)).refunded).toEqual(first);
  });
  it("never loses a refund that races the capture", async () => {
    setup(true);
    for (let i = 0; i < 10; i++) {
      const { id } = await booking(7);
      const replies = await Promise.all([send("payment.captured", 7), send("refund.processed", 7), send("order.paid", 7)]);
      expect(replies.map((r) => r.status)).toEqual([200, 200, 200]);
      expect((await row(id)).refunded).not.toBeNull();
      await db.workshopMessage.deleteMany({ where: { bookingId: id } });
      await db.workshopBooking.delete({ where: { id } });
      await forget();
    }
  });

  // Owner decision, 28 Dec 2026: the place is kept until the full payment is refunded.
  describe("partial refunds", () => {
    const paid = (n: number) => booking(n, { paid: new Date(), paymentId: `pay_refund${n}` });
    const part = (n: number, name: string, amount: number, reported = amount, id?: string) =>
      send("refund.processed", n, { amount_refunded: reported }, { id, refund: { id: `rfnd_${n}${name}`, amount } });
    const quiet = () => vi.spyOn(console, "error").mockImplementation(() => {});

    it("keeps the place and its emails until the refunds add up to the full payment", async () => {
      const mails = setup(true);
      const { id } = await paid(8);
      await db.workshopMessage.create({ data: { bookingId: id, kind: "confirmation", due: new Date(0) } });
      expect((await part(8, "a", 100000)).status).toBe(200);
      expect((await row(id)).refunded).toBeNull();
      await deliver(id);
      expect(mails.length).toBe(1);
      expect((await part(8, "b", 149999, 249999)).status).toBe(200);
      expect((await row(id)).refunded).toBeNull();
      expect((await part(8, "c", 1, 250000)).status).toBe(200);
      expect((await row(id)).refunded).not.toBeNull();
    });
    it("counts one refund once, whether the message or only the refund is repeated", async () => {
      setup(true);
      const { id } = await paid(9);
      const event = `evt_${crypto.randomUUID()}`;
      for (let i = 0; i < 3; i++) expect((await part(9, "a", 100000, 100000, event)).status).toBe(200);
      for (let i = 0; i < 3; i++) expect((await part(9, "a", 100000)).status).toBe(200);
      expect((await row(id)).refunded).toBeNull();
    });
    it("reaches the same result when refund messages arrive in the wrong order", async () => {
      setup(true);
      const log = quiet();
      const { id } = await paid(10);
      // The later refund arrives first and reports the full total. The earlier one is still unconfirmed here.
      await part(10, "b", 150000, 250000);
      expect((await row(id)).refunded).toBeNull();
      expect(log.mock.calls.flat().join(" ")).toContain("manual check");
      await part(10, "a", 100000, 100000);
      expect((await row(id)).refunded).not.toBeNull();
    });
    it("a partial refund before the capture still confirms the place; a full one does not", async () => {
      const mails = setup(true);
      const { id } = await booking(11);
      await part(11, "a", 100000);
      expect(await row(id)).toMatchObject({ paid: null, refunded: null });
      await send("payment.captured", 11);
      expect(await row(id)).toMatchObject({ paid: expect.any(Date), refunded: null });
      expect(mails.length).toBe(1);
      await part(11, "b", 150000, 250000);
      expect((await row(id)).refunded).not.toBeNull();

      const other = await booking(12);
      await part(12, "a", 100000);
      await part(12, "b", 150000, 250000);
      await send("payment.captured", 12);
      expect(await row(other.id)).toMatchObject({ refunded: expect.any(Date), messages: [] });
      expect(mails.length).toBe(1);
    });
    it("handles the same messages arriving many times at the same moment", async () => {
      setup(true);
      quiet();
      for (let i = 0; i < 10; i++) {
        const { id } = await paid(13);
        const [first, second] = [`evt_${crypto.randomUUID()}`, `evt_${crypto.randomUUID()}`];
        const copies = await Promise.all(Array.from({ length: 6 }, () => part(13, "a", 100000, 100000, first)));
        expect(copies.map((r) => r.status)).toEqual(Array(6).fill(200));
        expect((await row(id)).refunded).toBeNull();
        expect(await db.webhookEvent.count({ where: { event_id: first } })).toBe(1);
        await db.webhookEvent.deleteMany({ where: { event_id: first } });
        // Two different refunds complete the total together, each delivered three times.
        const both = await Promise.all(
          Array.from({ length: 6 }, (_, k) => (k % 2 ? part(13, "a", 100000, 100000, first) : part(13, "b", 150000, 250000, second))),
        );
        expect(both.map((r) => r.status)).toEqual(Array(6).fill(200));
        expect((await row(id)).refunded).not.toBeNull();
        await db.workshopBooking.delete({ where: { id } });
        await forget();
      }
    });
    it("keeps the place and asks for a manual check when the amounts are unclear", async () => {
      setup(true);
      const log = quiet();
      const { id } = await paid(14);
      const cases = [{ amount: undefined }, { id: undefined }, { amount: "250000" }, { amount: -250000 }, { currency: "USD" }];
      for (const refund of cases) {
        log.mockClear();
        expect((await send("refund.processed", 14, {}, { refund })).status).toBe(200);
        expect(log.mock.calls.flat().join(" ")).toContain("manual check");
      }
      await forget();
      // The same refund reported with two amounts counts as the smaller one.
      await part(14, "x", 100000);
      log.mockClear();
      await part(14, "x", 250000);
      expect(log.mock.calls.flat().join(" ")).toContain("manual check");
      expect((await row(id)).refunded).toBeNull();
    });
    it("does not drop a second refund when Razorpay's message id is missing", async () => {
      setup(true);
      const { id } = await paid(8);
      const bare = (name: string, amount: number) => send("refund.processed", 8, {}, { id: null, refund: { id: `rfnd_8${name}`, amount } });
      await bare("a", 100000);
      await bare("b", 150000);
      expect((await row(id)).refunded).not.toBeNull();
    });
  });
});
