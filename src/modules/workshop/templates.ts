import { artRoot } from "./confirmation";

/**
 * Exact copies of the templates submitted to Meta on 26 December 2026. Meta sends
 * its approved text, so a change here also needs a new template and a new review.
 * `at` and `until` are hours from the Day 1 start.
 */
export const waNotes = {
  jobs: {
    at: -240, // Wed 13 Jan, 6 PM IST
    until: -168,
    day: 0,
    body: "Most people hear “MedTech jobs” and think of sales. Here are four jobs behind the same patient monitor:\n\n*Product sales* gives the demo and works out the quote.\n*Clinical applications* teaches nurses to use it.\n*Regulatory affairs* gets the documents in order.\n*Supply chain* gets it to the hospital on time.\n\nSearch for two of them on LinkedIn or Naukri and save one listing each. You’ll need both on 24 January.\n\nReply STOP to end WhatsApp updates.",
  },
  listing: {
    at: -96, // Tue 19 Jan, 6 PM
    until: -48,
    day: 0,
    body: "Before you apply for a MedTech job, circle three things in the listing:\n\n1. *The verb.* Train, sell, file, deliver. That’s your day.\n2. *The degree line.* Is yours there?\n3. *The catch.* Travel, targets, night cover.\n\nTry it on one listing today. We’ll work with yours at the workshop on 23 and 24 January.\n\nReply STOP to end WhatsApp updates.",
  },
  day1: {
    at: -0.75, // Sat 23 Jan, 5:15 PM
    until: 0,
    day: 1,
    body: "Your MedTech Foundations workshop starts today, 23 January, at 6 PM IST.\n\nYour Day 1 Zoom link is {{1}}\n\nThis link is private. Reply STOP to end WhatsApp updates.",
  },
  day2: {
    at: 23.25, // Sun 24 Jan, 5:15 PM
    until: 24,
    day: 2,
    body: "Day 2 of your MedTech Foundations workshop starts today, 24 January, at 6 PM IST.\n\nYour Day 2 Zoom link is {{1}}\n\nThis is a different link from yesterday. Reply STOP to end WhatsApp updates.",
  },
};
export type WaNote = keyof typeof waNotes;
export const isWaNote = (key: string): key is WaNote =>
  Object.hasOwn(waNotes, key);

export function templateSpec(kind: WaNote) {
  const { day, body } = waNotes[kind];
  return {
    name: `msc_jan27_${kind}_v2`,
    language: "en",
    category: day ? "UTILITY" : "MARKETING",
    image: `${artRoot}wa-${kind}.jpg`,
    body,
    day,
  };
}
export function templatePayload(kind: WaNote, urls: string[]) {
  const t = templateSpec(kind);
  return {
    name: t.name,
    language: { code: t.language },
    components: [
      {
        type: "header",
        parameters: [{ type: "image", image: { link: t.image } }],
      },
      ...(t.day
        ? [
            {
              type: "body",
              parameters: [{ type: "text", text: urls[t.day - 1] }],
            },
          ]
        : []),
    ],
  };
}
