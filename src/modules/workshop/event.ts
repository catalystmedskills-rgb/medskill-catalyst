import { parseZoomUrl } from "@/src/modules/masterclass/config";
export const EVENT = "foundation-2027-01-23";
export const PRICE = 250000;
/** Change this whenever the consent wording on the registration form changes. */
export const CONSENT = "foundation-jan27-v3";
export const START = Date.parse("2027-01-23T18:00:00+05:30");
/** Empty until the organiser confirms how long each evening runs. */
export function durationMinutes() {
  const mins = Number(process.env.FOUNDATION_JAN27_DURATION_MINUTES);
  return Number.isInteger(mins) && mins >= 1 && mins <= 360 ? mins : null;
}
export function finishTime() {
  const mins = durationMinutes();
  if (!mins) return null;
  return new Date(START + mins * 60000)
    .toLocaleTimeString("en-US", {
      timeZone: "Asia/Kolkata",
      hour: "numeric",
      minute: "2-digit",
    })
    .replace(":00", "");
}
export function meetings() {
  const one = parseZoomUrl(process.env.FOUNDATION_DAY1_URL);
  const two = parseZoomUrl(process.env.FOUNDATION_DAY2_URL);
  return one && two ? [one, two] : null;
}
export function mode(now = Date.now()) {
  if (now >= START) return "closed";
  const e = process.env;
  if (
    e.WORKSHOP_PROTOTYPE === "true" ||
    e.FOUNDATION_ENABLED !== "true" ||
    e.FOUNDATION_OPEN !== "true" ||
    !meetings() ||
    !e.DATABASE_URL ||
    !e.CRON_SECRET ||
    !e.RAZORPAY_KEY_SECRET ||
    !e.RAZORPAY_WEBHOOK_SECRET ||
    !(e.RESEND_API_KEY || e.Resend_Api_key)
  )
    return "preview";
  if (
    e.RAZORPAY_KEY_ID?.startsWith("rzp_test_") &&
    e.VERCEL_ENV !== "production"
  )
    return "test";
  return e.RAZORPAY_KEY_ID?.startsWith("rzp_live_") &&
    e.VERCEL_ENV === "production"
    ? "live"
    : "preview";
}
/**
 * What visitors see. The simulated checkout is for local and staging review
 * only, so production without working payments says "soon" instead.
 */
export function pageState(now = Date.now()) {
  const state = mode(now);
  if (state !== "preview") return state;
  return process.env.WORKSHOP_PROTOTYPE === "true" &&
    process.env.VERCEL_ENV !== "production"
    ? "preview"
    : "soon";
}
