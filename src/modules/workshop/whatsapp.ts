import "server-only";
export function whatsappReady() {
  const env = process.env;
  return Boolean(
    env.FOUNDATION_WA_ENABLED === "true" &&
    env.WA_TOKEN &&
    env.WA_APP_SECRET &&
    env.WA_VERIFY_TOKEN &&
    /^\d+$/.test(env.WA_PHONE_ID || "") &&
    /^v\d+\.\d+$/.test(env.WA_VERSION || ""),
  );
}
export async function sendReminder(phone: string, kind: string) {
  if (!whatsappReady() || !["wa_saturday", "wa_sunday"].includes(kind))
    return false;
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
        template: {
          name: "msc_foundation_" + kind.slice(3),
          language: { code: "en" },
        },
      }),
    },
  );
  return result.ok;
}
