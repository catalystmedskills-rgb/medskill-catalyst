import { db } from "@/src/lib/db";
import { requireStaff } from "@/src/lib/auth";
import { revalidatePath } from "next/cache";
import initial from "@/src/modules/workshop/initial.json";
import { z } from "zod";

export const dynamic = "force-dynamic";
const field = z.string().trim().max(130);
async function save(data: FormData) {
  "use server";
  const staff = await requireStaff("ADMIN");
  const id = field.parse(data.get("id"));
  const org = field.parse(data.get("org"));
  const linkedin = z
    .union([
      z.literal(""),
      z
        .string()
        .max(250)
        .regex(/^https:\/\/(www\.)?linkedin\.com\/in\/[\w%-]+\/?$/i),
    ])
    .parse(data.get("linkedin"));
  const visible = data.has("visible");
  const directory = JSON.stringify({
    org,
    linkedin,
    visible,
    updatedAt: new Date(),
    by: staff.id,
  });
  await db.$executeRaw`UPDATE students SET extra=jsonb_set(extra,'{directory}',${directory}::jsonb), updated_at=now() WHERE id=${id}`;
  revalidatePath("/admin/alumni");
}
export default async function AlumniAdmin() {
  await requireStaff("ADMIN");
  const students = await db.student.findMany({
    where: {
      credentials: {
        some: { status: "VALID", credential_type: { not: "OFFER_LETTER" } },
      },
    },
    select: {
      id: true,
      full_name: true,
      extra: true,
      credentials: { select: { certificate_id: true } },
    },
    orderBy: { full_name: "asc" },
  });
  return (
    <section>
      <h1 className="text-2xl font-bold">Alumni directory</h1>
      <p>
        Check permission before listing a learner. This applies to all their
        valid completion certificates, including future ones. Clear the checkbox
        and save to withdraw.
      </p>
      {students
        .filter((s) => !/^test$/i.test(s.full_name.trim()))
        .map((s) => {
          const profile = (
            s.extra as {
              directory?: { visible: boolean; org: string; linkedin: string };
            }
          )?.directory;
          const match = s.credentials.find((c) =>
            Object.hasOwn(initial, c.certificate_id),
          );
          return (
            <form
              key={s.id}
              action={save}
              className="my-3 flex flex-wrap items-center gap-3 border-b py-3"
            >
              <input type="hidden" name="id" value={s.id} />
              <strong>{s.full_name}</strong>
              <input
                aria-label="College or company"
                name="org"
                placeholder="College or company"
                defaultValue={
                  profile?.org ??
                  (match
                    ? initial[match.certificate_id as keyof typeof initial]
                    : "")
                }
              />
              <input
                aria-label="LinkedIn"
                name="linkedin"
                type="url"
                placeholder="LinkedIn profile URL"
                defaultValue={profile?.linkedin}
              />
              <label>
                <input
                  type="checkbox"
                  name="visible"
                  defaultChecked={profile?.visible ?? !!match}
                />{" "}
                Permission recorded
              </label>
              <button className="rounded bg-brand-navy px-4 py-2 text-white">
                Save
              </button>
            </form>
          );
        })}
    </section>
  );
}
