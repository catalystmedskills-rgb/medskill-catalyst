import { indianDate } from "@/src/modules/credentials/dates";
import { db } from "@/src/lib/db";
import QRCode from "qrcode";
import initial from "./initial.json";
import "./directory.css";

const originals: Record<string, string> = initial;
export async function directory() {
  const today = indianDate(new Date());
  const records = await db.credential.findMany({
    where: {
      status: "VALID",
      credential_type: { in: ["COURSE_COMPLETION", "INTERNSHIP_COMPLETION"] },
      AND: [
        { OR: [{ expires_at: null }, { expires_at: { gt: today } }] },
        {
          OR: [
            { certificate_id: { in: Object.keys(initial) } },
            {
              student: {
                extra: { path: ["directory", "visible"], equals: true },
              },
            },
          ],
        },
      ],
    },
    orderBy: { issued_at: "desc" },
    select: {
      certificate_id: true,
      learner_name: true,
      program_name: true,
      verification_token: true,
      student_id: true,
      student: { select: { extra: true } },
    },
  });
  const dual = new Set(
    records
      .filter((r) =>
        ["MSC-2026-INT-MAXF4Z", "MSC-2026-FND-JX58V7"].includes(
          r.certificate_id,
        ),
      )
      .map((r) => r.student_id),
  );
  const people = new Map<
    string,
    {
      name: string;
      org: string;
      linkedin: string;
      awards: { id: string; url: string; program: string }[];
    }
  >();
  for (const r of records) {
    const profile = (
      r.student.extra as {
        directory?: { visible?: boolean; org?: string; linkedin?: string };
      } | null
    )?.directory;
    if (profile?.visible === false || /^test$/i.test(r.learner_name.trim()))
      continue;
    const key = dual.has(r.student_id) ? "initial-dual" : r.student_id;
    const person = people.get(key) ?? {
      name: r.learner_name,
      org: profile?.org ?? originals[r.certificate_id] ?? "",
      linkedin: /^https:\/\/(www\.)?linkedin\.com\/in\/[\w%-]+\/?$/i.test(
        profile?.linkedin || "",
      )
        ? profile!.linkedin!
        : "",
      awards: [] as { id: string; url: string; program: string }[],
    };
    person.awards.push({
      id: r.certificate_id,
      url:
        "https://www.medskillscatalyst.com/verify/" +
        encodeURIComponent(r.verification_token),
      program: r.program_name,
    });
    people.set(key, person);
  }
  return Array.from(people.values()).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
}

export async function Directory() {
  const people = process.env.DATABASE_URL
    ? await directory().catch(() => [])
    : [];
  if (!people.length)
    return (
      <p>
        Directory unavailable. <a href="/verify">Check a certificate by ID</a>
      </p>
    );
  return (
    <>
      <p>
        {people.length} recipients · Select a certificate number or scan its QR
        code to verify it.
      </p>
      <div
        className="mscDirectory"
        tabIndex={0}
        role="region"
        aria-label="Certificate recipients"
      >
        {await Promise.all(
          people.map(async (p) => (
            <article key={p.awards[0].id}>
              <div>
                <strong>{p.name}</strong>
                <p>{p.org}</p>
                {p.linkedin && (
                  <a
                    href={p.linkedin}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    LinkedIn ↗
                  </a>
                )}
              </div>
              <div>
                {await Promise.all(
                  p.awards.map(async (a) => (
                    <a
                      key={a.id}
                      href={a.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <span>
                        {a.program}
                        <br />
                        <b>{a.id} ↗</b>
                      </span>
                      <img
                        width="100"
                        height="100"
                        alt={"Verify " + a.id}
                        src={await QRCode.toDataURL(a.url, {
                          width: 220,
                          margin: 4,
                        })}
                      />
                    </a>
                  )),
                )}
              </div>
            </article>
          )),
        )}
      </div>
    </>
  );
}
