import sharp from "sharp";
import fs from "node:fs";
// Archived first version. Keep it away from the current campaign artwork.
const out = "output/january-legacy/";
fs.mkdirSync(out, { recursive: true });
const font = (name) => process.cwd() + "/assets/fonts/brand/" + name + ".ttf";
const device = async (name, w) =>
  sharp("public/workshop/" + name + ".svg", { density: 200 })
    .resize(w)
    .png()
    .toBuffer();
const logo = await sharp("public/brand/logo/MedSkills-Catalyst_Logo.png")
  .resize(152)
  .png()
  .toBuffer();
fs.writeFileSync(out + "seal.png", logo);
const ink = "#0A2A43",
  blue = "#00589E",
  ice = "#E8F2FB",
  cyan = "#4AD0FF";
const cards = [
  [
    "welcome",
    "JANUARY   /   2027",
    "MedTech",
    "Foundations",
    "23 + 24 JAN    ·    LIVE ON ZOOM",
    "monitor",
  ],
  [
    "roles",
    "FIELD NOTE    01",
    "One monitor.",
    "Two careers.",
    "SALES    /    CLINICAL APPLICATIONS",
    "monitor",
  ],
  [
    "prep",
    "FIELD NOTE    02",
    "Who chooses",
    "the device?",
    "A TWO-MINUTE HOSPITAL CASE",
    "monitor",
  ],
  [
    "saturday",
    "SATURDAY    /    23 JAN",
    "Inside a",
    "hospital ward",
    "DAY 01     ·     6 PM IST     ·     ZOOM",
    "monitor",
  ],
  [
    "sunday",
    "SUNDAY    /    24 JAN",
    "Find your",
    "first role",
    "DAY 02     ·     6 PM IST     ·     ZOOM",
    "stent",
  ],
];
for (const [id, tag, a, b, bottom, object] of cards) {
  const dark = id==="welcome" || id==="saturday",
    bg = dark ? ink : ice,
    fg = dark ? "white" : ink,
    ac = dark ? cyan : blue;
  const layers = [];
  const label = async (text, x, y, size, color, italic = false) => {
    const buf = await sharp({
      text: {
        text: '<span foreground="' + color + '">' + text + "</span>",
        font: italic
          ? "Fraunces Black Italic " + size
          : "Plus Jakarta Sans ExtraBold " + size,
        fontfile: font(italic ? "Fraunces-Italic" : "PlusJakartaSans"),
        rgba: true,
      },
    })
      .png()
      .toBuffer();
    const { width } = await sharp(buf).metadata();
    layers.push({
      input: width > 655 ? await sharp(buf).resize(655).png().toBuffer() : buf,
      left: x,
      top: y,
    });
  };
  layers.push({
    input: Buffer.from(
      `<svg width="1200" height="628" xmlns="http://www.w3.org/2000/svg"><defs><pattern id="g" width="35" height="35" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.6" fill="${ac}" opacity=".43"/></pattern></defs><path d="M754 0h446v628H754z" fill="url(#g)"/><g fill="none" stroke="${ac}" opacity=".35">${[225, 270, 315, 360].map((r) => '<circle cx="1000" cy="301" r="' + r + '"/>').join("")}<path d="M65 478H619"/></g></svg>`,
    ),
  });
  layers.push({input:await sharp(logo).resize(94).png().toBuffer(),left:60,top:26});
  await label("MedSkills Catalyst", 169, 56, 30, fg);
  await label(tag, 66, 164, 25, ac);
  await label(a, 64, 233, 84, fg);
  await label(b, 60, 336, 92, ac, true);
  await label(bottom, 66, 518, 25, fg);
  layers.push({ input: await device(object, 515), left: 682, top: 127 });
  await sharp({
    create: { width: 1200, height: 628, channels: 3, background: bg },
  })
    .composite(layers)
    .jpeg({ quality: 92 })
    .toFile(out + id + ".jpg");
}
