import { parseZoomUrl } from "@/src/modules/masterclass/config";
export const EVENT = "foundation-2027-01-23";
export const PRICE = 250000;
export const START = Date.parse("2027-01-23T18:00:00+05:30");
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
