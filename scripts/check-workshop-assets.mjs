// Read-only preflight. Only public artwork and fonts, never student data or secrets.
import { readFile } from "node:fs/promises";
const paths = [
  ...[
    "welcome",
    "people",
    "jobs",
    "listing",
    "tomorrow",
    "day1",
    "day2",
    "wa-jobs",
    "wa-listing",
    "wa-day1",
    "wa-day2",
  ].map((x) => "workshop/january/" + x + ".jpg"),
  ...["khushi", "simar", "gursheen"].map((x) => "assets/face-" + x + ".jpg"),
  ...["is-400", "is-600", "it-400i"].map((x) => "workshop/" + x + ".woff2"),
];
for (const path of paths) {
  try {
    const expected = await readFile("public/" + path);
    const res = await fetch("https://www.medskillscatalyst.com/" + path, {
      signal: AbortSignal.timeout(8000),
    });
    const ok = res.ok && expected.equals(Buffer.from(await res.arrayBuffer()));
    console.log(ok ? "OK" : res.ok ? "Different" : res.status, path);
    if (!ok) process.exitCode = 1;
  } catch (e) {
    console.error(path, e.message);
    process.exitCode = 1;
  }
}
