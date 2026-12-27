import { durationMinutes, START } from "./event";

const site = "https://www.medskillscatalyst.com";
export const artRoot = site + "/workshop/january/";
export const groupLabel = "Join the January group";
export const groupNote =
  "We’ve set up a WhatsApp group for the January batch. Joining is optional, and other members will be able to see your number.";
export function groupInvite() {
  const value = process.env.FOUNDATION_JAN27_GROUP_URL?.trim();
  return value &&
    /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9_-]{16,64}$/.test(value)
    ? value
    : undefined;
}

const hour = 3600000;
/** Hours from the Day 1 start. `until` is when a late copy stops being useful. */
export const notes = {
  people: { at: -432, until: -360 }, // Tue 5 Jan, 6 PM IST
  jobs: { at: -264, until: -192 }, // Tue 12 Jan, 6 PM
  listing: { at: -151, until: -79 }, // Sun 17 Jan, 11 AM
  tomorrow: { at: -24, until: -18 }, // Fri 22 Jan, 6 PM
  day1: { at: -1, until: 0 }, // Sat 23 Jan, 5 PM
  day2: { at: 23, until: 24 }, // Sun 24 Jan, 5 PM
};
export type Note = keyof typeof notes;
export const isNote = (key: string): key is Note => Object.hasOwn(notes, key);
export const noteUntil = (key: Note) => START + notes[key].until * hour;

const blue = "#00589e",
  navy = "#092647",
  ice = "#eaf5fb",
  line = "#c7dce8",
  muted = "#455e75";
const F = "font-family:'Instrument Sans',Helvetica,Arial,sans-serif;";
const support = "info@medskillscatalyst.com";

function esc(s: string) {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}
const strong = (t: string) => `<b style="font-weight:600">${t}</b>`;
const p = (t: string, x = "") =>
  `<p style="margin:0 0 16px;${F}font-size:17px;line-height:1.5;color:${navy};${x}">${t}</p>`;
const h = (t: string) =>
  `<h1 class="t" style="margin:0 0 16px;${F}font-size:33px;line-height:1.1;letter-spacing:-1.2px;font-weight:600;color:${navy}">${t}</h1>`;
const small = (t: string) => p(t, `font-size:15px;color:${muted}`);
const gap = (n: number) =>
  `<div style="height:${n}px;line-height:${n}px;font-size:1px">&nbsp;</div>`;
// Some mail apps drop CSS backgrounds, so tables also carry the bgcolor attribute.
const table = (inner: string, x = "") => {
  const color = /background:(#[0-9a-f]{6})/.exec(x)?.[1];
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"${color ? ` bgcolor="${color}"` : ""} style="${x}">${inner}</table>`;
};
const button = (label: string, url: string, main = true) =>
  table(
    `<tr><td align="center" bgcolor="${main ? blue : "#ffffff"}" style="border-radius:10px;border:1px solid ${blue}"><a href="${esc(url)}" style="display:block;padding:14px 10px;${F}font-size:17px;font-weight:600;line-height:21px;color:${main ? "#ffffff" : blue};text-decoration:none">${label}</a></td></tr>`,
  );
const quote = (img: string, name: string, text: string) =>
  table(
    `<tr><td colspan="2" height="22"></td></tr><tr><td width="64" valign="top" style="padding-top:3px"><img src="${site}/assets/face-${img}.jpg" width="48" height="48" alt="" style="display:block;border-radius:24px;object-fit:cover"></td><td>${p("“" + text + "”", "margin:0 0 5px;font-size:16px")}${small(name + ", MedTech Immersion Program")}</td></tr>`,
    `border-top:1px solid ${line};margin-top:26px;`,
  );

// Only reserve time once the organiser has confirmed the duration.
function calendarCell(d: number) {
  const mins = durationMinutes();
  if (!mins) return "";
  const start = START + (d - 1) * 24 * hour;
  const stamp = (ms: number) =>
    new Date(ms).toISOString().replace(/[-:]/g, "").replace(".000Z", "Z");
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: `MedTech Foundations, Day ${d} (live on Zoom)`,
    dates: stamp(start) + "/" + stamp(start + mins * 60000),
    details: "Your private Zoom link is in your MedSkills Catalyst confirmation email.",
  });
  const url = "https://calendar.google.com/calendar/render?" + params;
  return `<td align="right" valign="top" style="${F}font-size:15px;line-height:1.4"><a href="${esc(url)}" style="color:${blue};font-weight:600">Add to<br>calendar</a></td>`;
}
const stub = (d: number, url: string) =>
  `<tr><td style="border-top:2px dashed #a9c9dc;padding:22px 24px 24px">${table(`<tr><td width="82" valign="top" style="${F}font-size:54px;line-height:50px;letter-spacing:-3px;font-weight:600;color:${blue}">${22 + d}</td><td valign="top" style="${F}font-size:17px;line-height:1.4;color:${navy}">${strong(d === 1 ? "Saturday, January 2027" : "Sunday, January 2027")}<br><span style="color:${muted}">6 PM IST</span></td>${calendarCell(d)}</tr>`)}${gap(16)}${button(`Join Day ${d} on Zoom`, url)}</td></tr>`;
const ticket = (name: string, urls: string[], test: boolean) =>
  table(
    `<tr><td style="padding:20px 24px">${table(`<tr><td style="${F}font-size:14px;line-height:1.45;color:${muted}">Seat reserved for<br><b style="font-size:21px;font-weight:600;overflow-wrap:anywhere;word-break:break-word;letter-spacing:-.4px;color:${navy}">${esc(name.trim() || "You")}</b></td><td align="right" valign="top" style="${F}font-size:14px;line-height:1.45;color:${muted}">Paid<br><b style="font-size:21px;font-weight:600;color:${navy}">${test ? "Test" : "₹2,500"}</b></td></tr>`)}</td></tr>${stub(1, urls[0])}${stub(2, urls[1])}`,
    `background:${ice};border:1px solid ${line};border-radius:16px;border-collapse:separate;`,
  );
const bubble = (who: string, text: string, side: string, bg: string) =>
  `<tr><td align="${side}" style="padding:0 0 10px"><table role="presentation" cellpadding="0" cellspacing="0" width="86%"><tr><td align="left" bgcolor="${bg}" style="border-radius:14px;padding:11px 15px 12px;${F}font-size:16px;line-height:1.42;color:${navy}"><b style="font-weight:600;font-size:14px;color:${blue}">${who}</b><br>${text}</td></tr></table></td></tr>`;
const job = (
  n: string,
  title: string,
  does: string,
  fits: string,
  find: string,
) =>
  `<tr><td style="border-top:1px solid ${line};padding:18px 0 4px">${table(`<tr><td width="40" valign="top" style="font-family:'Inter Tight','Instrument Sans',Arial;font-style:italic;font-size:28px;line-height:28px;color:${blue}">${n}</td><td>${p(`<b style="font-weight:600;font-size:19px;letter-spacing:-.3px">${title}</b><br>${does}`, "margin-bottom:8px")}${small(`<b style="font-weight:600;color:${navy}">Could suit you if</b> ${fits}<br><b style="font-weight:600;color:${navy}">Search for</b> “${find}”`)}</td></tr>`)}</td></tr>`;
const mark = (t: string, n: number) =>
  `<span style="background-color:#bfe9fb;border-bottom:3px solid ${blue};padding:1px 2px">${t}</span><sup style="${F}font-size:12px;font-weight:600;color:${blue}">${n}</sup>`;
const step = (n: number, t: string, b: string) =>
  `<tr><td width="34" valign="top" style="${F}font-size:17px;font-weight:600;color:${blue};padding-top:1px">${n}</td><td>${p(`${strong(t)} ${b}`)}</td></tr>`;

function frame(art: string, alt: string, title: string, pre: string, body: string) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(title)}</title><style>@font-face{font-family:'Instrument Sans';src:url(${site}/workshop/is-400.woff2) format('woff2');font-weight:400}@font-face{font-family:'Instrument Sans';src:url(${site}/workshop/is-600.woff2) format('woff2');font-weight:600}@font-face{font-family:'Inter Tight';font-style:italic;src:url(${site}/workshop/it-400i.woff2) format('woff2')}@media(max-width:480px){.pad{padding:26px 20px 30px!important}.t{font-size:29px!important}}</style></head><body style="margin:0;background:#dff0f9"><div style="display:none;max-height:0;overflow:hidden">${esc(pre)}</div>${table(`<tr><td align="center"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff" bgcolor="#ffffff"><tr><td bgcolor="#00408a"><img src="${artRoot}${art}.jpg" width="600" alt="${esc(alt)}" style="display:block;width:100%;height:auto;color:#ffffff;font:600 28px Arial"></td></tr><tr><td class="pad" align="left" style="padding:34px 40px 38px">${body}</td></tr><tr><td style="border-top:1px solid ${line};padding:20px 24px 26px;${F}font-size:14px;line-height:1.6;text-align:center;color:${muted}">MedSkills Catalyst<br>Questions? Reply here or write to <a href="mailto:${support}" style="color:${blue}">${support}</a></td></tr></table></td></tr>`, "background:#dff0f9")}</body></html>`;
}
/** Plain-text version built from the same copy, so the two can't drift apart. */
function plain(body: string) {
  return (
    body
      .replace(/<a href="([^"]*)"[^>]*>(.*?)<\/a>/g, (_, url, label) =>
        `${label.replace(/<br>/g, " ")}:\n${url}\n`,
      )
      .replace(/<sup[^>]*>(\d)<\/sup>/g, " ($1)")
      .replace(/<br>/g, "\n")
      .replace(/<\/(p|h1|div|tr|table)>/g, "\n\n")
      .replace(/<\/td>/g, " ")
      .replace(/<[^>]+>/g, "")
      .replaceAll("&nbsp;", " ")
      .replaceAll("&lt;", "<")
      .replaceAll("&gt;", ">")
      .replaceAll("&quot;", '"')
      .replaceAll("&amp;", "&")
      .replace(/[ \t]+/g, " ")
      .replace(/ ?\n ?/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim() + `\n\nMedSkills Catalyst\n${support}`
  );
}

export function confirmationEmail(
  urls: string[],
  test: boolean,
  name = "",
  group = test ? undefined : groupInvite(),
) {
  const first = name.trim().split(/\s+/)[0];
  const title =
    first && first.length <= 24
      ? `${first}, your seat is booked.`
      : "Your seat is booked.";
  const subject =
    (test ? "[TEST] " : "") + "You’re in. Here are your two Zoom links";
  const body =
    h(esc(title)) +
    (test ? p(strong("Test registration only. No money was charged.")) : "") +
    p(
      "Two evenings, one question: where could you fit in MedTech? This is your ticket. Your Zoom links are private, so please don’t forward it.",
    ) +
    gap(6) +
    ticket(name, urls, test) +
    gap(30) +
    (group
      ? p(`${strong("Meet the others before Saturday")}<br>${groupNote}`) +
        button(groupLabel, group, false) +
        gap(28)
      : "") +
    p(
      `${strong("One thing to do now")}<br>Hit reply and tell us what you’re studying or working on. We’ll use the answers to choose examples for the two evenings.`,
      "margin:0",
    );
  return {
    subject,
    text: plain(body),
    html: frame(
      "welcome",
      "MedTech Foundations, 23 and 24 January 2027",
      subject,
      "Saturday 23 and Sunday 24 January, 6 PM IST. Keep this email.",
      body,
    ),
  };
}

const content: Record<
  Note,
  {
    subject: string;
    pre: string;
    alt: string;
    body: (urls: string[], name: string) => string;
  }
> = {
  people: {
    subject: "Four people argue over one hospital monitor",
    pre: "The one you’d side with says something about the job you’d enjoy.",
    alt: "Six monitors. Four opinions.",
    body: () =>
      h("Who would you answer first?") +
      p(
        "A hospital wants six new patient monitors. You work for the company that makes them. Here’s an imagined version of the group chat you never get to see.",
      ) +
      table(
        `<tr><td align="center" style="${F}font-size:13px;color:${muted};padding:0 0 12px">Ward 4 monitors · 4 members</td></tr>` +
          bubble("Nurse in charge", "The alarm on the demo unit was hard to hear from the desk. Can someone show us how to change it?", "left", "#ffffff") +
          bubble("Biomedical engineer", "If it stops working on a Sunday, who comes? And how long do spare parts take?", "right", "#cfeafa") +
          bubble("Consultant", "I need the readings to be reliable when the patient moves. Has it been tested for that?", "left", "#ffffff") +
          bubble("Purchase manager", "Two other companies have quoted. Why does yours cost more?", "right", "#cfeafa"),
        `background:${ice};border-radius:16px;border-collapse:separate;padding:18px 16px 8px;`,
      ) +
      gap(24) +
      p("Nobody here is being difficult. Each of them has to live with a different part of the decision, and there are people at the MedTech company whose whole job is to answer one of these questions.") +
      p(`${strong("Your turn.")} Pick one person and write the first sentence you’d say to them. Reply with it if you like. We’d love to read it.`) +
      quote("gursheen", "Gursheen", "I got a better understanding of how hospitals and healthcare organizations purchase devices, and how regulatory compliance connects with the actual commercialization of a product."),
  },
  jobs: {
    subject: "Four MedTech jobs behind the same device",
    pre: "You may have only heard of the first one.",
    alt: "One device. Four jobs.",
    body: () =>
      h("“MedTech” isn’t one job.") +
      p("Most students type “MedTech jobs” into a search bar and see sales. Sales is a good career. It’s also only one of the desks around the same device.") +
      gap(4) +
      table(
        job("1", "Product sales", "Finds out what a hospital needs, gives the demo and works out the quote.", "you like meeting people and don’t mind hearing no.", "MedTech sales executive") +
          job("2", "Clinical applications", "Teaches doctors and nurses to use the device, often standing next to them while they do.", "you enjoy explaining things and want to stay close to patient care.", "clinical application specialist") +
          job("3", "Regulatory affairs", "Prepares the documents a device needs before it can be sold, and keeps them up to date.", "you read the fine print and notice what’s missing.", "MedTech regulatory affairs") +
          job("4", "Supply chain", "Gets the right device to the right hospital on time, with the right paperwork.", "you’re the one who plans the group trip.", "MedTech supply chain"),
      ) +
      gap(8) +
      p(`${strong("Five-minute exercise.")} Search for two of these on LinkedIn or Naukri. Save one listing for each. Requirements vary a lot between companies, so check the qualification line first. You’ll need both listings on Sunday the 24th.`) +
      quote("simar", "Simarpreet", "I gained a wider view of Medtech not only from sales, marketing but also newer options like Clinical applications specialist, Supply Chain…"),
  },
  listing: {
    subject: "How to read a MedTech job listing",
    pre: "Three lines matter more than the job title.",
    alt: "Read the job, not the title.",
    body: () =>
      h("Three lines worth circling.") +
      p("Job titles in this industry are a mess. The same work can be called “specialist”, “executive” or “associate”. So skip the title and look here.") +
      table(
        `<tr><td style="padding:22px 24px 8px">${small("Sample listing, written for this exercise")}${p(`<b style="font-weight:600;font-size:21px;letter-spacing:-.4px">Associate, Clinical Applications</b>`, "margin-bottom:10px")}${p(`You will ${mark("train hospital staff on patient monitors", 1)} and support product demonstrations across North India.`)}${p(`${mark("B.Pharm, B.Sc Life Sciences or Biomedical Engineering", 2)}. Freshers may apply.`)}${p(`Comfortable presenting to clinicians. ${mark("Willing to travel up to 60%", 3)}.`)}</td></tr>`,
        `background:#ffffff;border:1px solid ${line};border-left:6px solid ${blue};border-radius:10px;border-collapse:separate;`,
      ) +
      gap(24) +
      table(
        step(1, "The verb.", "Train, sell, file, repair, deliver. That’s how you’ll spend your days, whatever the title says.") +
          step(2, "The degree line.", "Look for yours. If it isn’t there but “or equivalent” is, it’s still worth asking.") +
          step(3, "The catch.", "Travel, night cover, targets. Better to find out now than in the second interview."),
      ) +
      p(`${strong("Try it")} on one listing you’ve saved. Which of the three made you hesitate? Reply and tell us. We’ll take up the common ones in the workshop.`, "margin:0"),
  },
  tomorrow: {
    subject: "Tomorrow, 6 PM: your Zoom link and what to bring",
    pre: "Takes two minutes tonight. Saves ten tomorrow.",
    alt: "Tomorrow, 6 PM IST",
    body: (urls, name) =>
      h("Two minutes tonight.") +
      p("We start at 6 PM IST tomorrow. Do these now and you can walk straight in.") +
      table(
        step(1, "Open Zoom once.", "Check that it’s updated and your name shows properly.") +
          step(2, "Think of one device", "you’ve seen in a clinic, a hospital or at home. A glucose meter is fine.") +
          step(3, "Keep a notebook nearby.", "You’ll use it on both evenings."),
      ) +
      gap(6) +
      ticket(name, urls, false) +
      gap(24) +
      p("Something came up on Saturday? Come on Sunday anyway. We’ll help you catch up at the start.", "margin:0"),
  },
  day1: {
    subject: "Day 1 starts at 6 PM IST. Your Zoom link is inside",
    pre: "6 PM IST on Zoom. Bring one device you’re curious about.",
    alt: "Day 1. Pick your device.",
    body: (urls) =>
      h("See you at 6 PM IST.") +
      p("Tonight we compare a stent, a patient monitor and a diagnostic test. By the end you’ll pick one device to follow tomorrow.") +
      button("Join Day 1 on Zoom", urls[0]) +
      gap(22) +
      p("While you wait: which of those three carries the most risk if it fails? Have an answer ready. We’ll ask.") +
      small("Trouble joining? Reply to this email and we’ll help."),
  },
  day2: {
    subject: "Tonight you leave with two jobs to aim for",
    pre: "Day 2 starts at 6 PM IST. This is a different Zoom link.",
    alt: "Day 2. Find your two jobs.",
    body: (urls) =>
      h("Bring your device back.") +
      p("At 6 PM IST we’ll trace who makes it, who sells it and who trains the hospital staff. Then you’ll shortlist two jobs and one skill to work on for each.") +
      button("Join Day 2 on Zoom", urls[1]) +
      gap(22) +
      p("If you saved any job listings, keep them open. Missed last night? Come anyway and pick any device you know.") +
      small("Today’s link is different from yesterday’s.") +
      quote("khushi", "Khushi", "Before joining MedSkills Catalyst, I had a limited understanding of MedTech. Now, I understand that it is a collaborative ecosystem involving patients, doctors, biomedical engineers, hospitals, manufacturers, distributors, and regulators."),
  },
};
export function noteEmail(kind: Note, urls: string[], name = "") {
  const { subject, pre, alt, body: build } = content[kind];
  const body = build(urls, name);
  return {
    subject,
    text: plain(body),
    html: frame(kind, alt, subject, pre, body),
  };
}
