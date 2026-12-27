import { isWaNote, templatePayload } from "./templates";
import "server-only";
export function whatsappReady() {
  const env = process.env;
  return Boolean(
    env.FOUNDATION_WA_ENABLED === "true" &&
    env.FOUNDATION_JAN27_TEMPLATES_APPROVED === "true" &&
    env.WA_TOKEN &&
    env.WA_APP_SECRET &&
    env.WA_VERIFY_TOKEN &&
    /^\d+$/.test(env.WA_PHONE_ID || "") &&
    /^v\d+\.\d+$/.test(env.WA_VERSION || ""),
  );
}
export async function sendReminder(
  phone: string,
  kind: string,
  urls: string[],
) {
  const note = kind.replace(/^wa_/, "");
  if (!whatsappReady() || note === kind || !isWaNote(note)) return false;
  const env = process.env;
  const result = await fetch(
    "https://graph.facebook.com/" +
      env.WA_VERSION +
      "/" +
      env.WA_PHONE_ID +
      "/messages",
    {
      method: "POST",
      signal: AbortSignal.timeout(7000),
      headers: {
        Authorization: "Bearer " + env.WA_TOKEN,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: phone.replace(/^\+/, ""),
        type: "template",
        template: templatePayload(note, urls),
      }),
    },
  );
  return result.ok;
}
