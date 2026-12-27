import { StickyRegister, WorkshopEvents } from "./events";
import { finishTime, pageState } from "@/src/modules/workshop/event";

import "./workshop.css";
export const dynamic = "force-dynamic";
const notify =
  "https://wa.me/918800665154?text=" +
  encodeURIComponent(
    "Hi, please tell me when registration opens for the MedTech Foundations workshop on 23 and 24 January.",
  );
const title = "Find out which MedTech jobs fit your degree";
const description =
  "Two live evenings on Zoom, 23 and 24 January 2027 at 6 PM IST. ₹2,500 for both.";
export const metadata = {
  title: "MedTech Foundations | Live workshop, 23–24 January 2027",
  description,
  openGraph: {
    title,
    description,
    url: "https://www.medskillscatalyst.com/workshop",
    siteName: "MedSkills Catalyst",
    type: "website",
    images: [
      {
        url: "https://www.medskillscatalyst.com/workshop/january/welcome.jpg",
        width: 1200,
        height: 680,
        alt: "MedTech Foundations, 23 and 24 January 2027",
      },
    ],
  },
  twitter: { card: "summary_large_image" },
  robots: { index: false, follow: false },
};
export default async function Workshop({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(await searchParams))
    if (
      /^utm_(source|medium|campaign|content)$/.test(k) &&
      typeof v === "string"
    )
      params.set(k, v.slice(0, 100));
  const register = "/workshop/register" + (params.size ? "?" + params : "");
  const state = pageState();
  const soon = state === "soon";
  const open = state !== "closed" && !soon;
  const finish = finishTime();
  const time = finish ? `6 PM to ${finish} IST` : "6 PM IST";
  return (
    <main className="foundation">
      <WorkshopEvents live={state === "live"} />
      <header>
        <a href="/" className="brand">
          <img
            alt=""
            width="34"
            height="34"
            src="/brand/logo/MedSkills-Catalyst_Logo-01.svg"
          />
          MedSkills Catalyst
        </a>
        <a href="#agenda">Schedule</a>
      </header>
      <div className="layout">
        <aside>
          <div className="poster" aria-hidden="true">
            <div>
              MedSkills Catalyst <span>JAN ’27</span>
            </div>
            MedTech
            <br />
            <em>Foundations</em>
            <img src="/workshop/stent.svg" alt="" width="480" height="330" />
          </div>
          <div className="host">
            <h2>Hosted by</h2>
            <a className="brand" href="/">
              <img
                alt=""
                width="28"
                height="28"
                src="/brand/logo/MedSkills-Catalyst_Logo-01.svg"
              />
              MedSkills Catalyst
            </a>
            <a href="mailto:info@medskillscatalyst.com">
              Contact the organiser ↗
            </a>
          </div>
        </aside>
        <article>
          <div className="intro">Two-day live workshop</div>
          <h1>Find out which MedTech jobs fit your degree</h1>
          <p className="outcome">
            Leave with two jobs to aim for and one skill to work on for each.
          </p>
          <div className="fact">
            <div className="date" aria-hidden="true">
              <span>JAN</span>23
            </div>
            <div>
              23 &amp; 24 January 2027
              <small>Saturday and Sunday, {time}</small>
            </div>
          </div>
          <div className="fact">
            <div className="video">
              <svg
                viewBox="0 0 24 24"
                width="21"
                height="21"
                aria-hidden="true"
                fill="currentColor"
              >
                <path d="M2 6h10a3 3 0 0 1 3 3v9H5a3 3 0 0 1-3-3zm15 4 5-4v12l-5-4z" />
              </svg>
            </div>
            Live on Zoom
          </div>
          <section className="registration">
            <h2>
              {soon
                ? "Registration opens soon"
                : open
                  ? "Registration"
                  : "Registration closed"}
            </h2>
            {soon && (
              <>
                <div className="price">
                  <div>
                    <strong>₹2,500</strong> for both days
                  </div>
                </div>
                <p>
                  Message us on WhatsApp and we’ll tell you when you can
                  register.
                </p>
                <a
                  className="book"
                  href={notify}
                  target="_blank"
                  rel="noreferrer"
                >
                  Message us on WhatsApp
                </a>
                <small>+91 88006 65154</small>
              </>
            )}
            {open && (
              <>
                <div className="price">
                  <div>
                    <strong>₹2,500</strong> for both days
                  </div>
                </div>
                <a id="book" className="book" href={register}>
                  Register
                </a>
              </>
            )}
          </section>
          <section>
            <h2>About the workshop</h2>
            <p>
              What can you do with a pharmacy degree at a MedTech company?
            </p>
            <p>
              When a hospital needs new patient monitors, a sales rep finds out
              what the ward needs and prepares a quote. Once the monitors
              arrive, a clinical applications specialist shows the nurses how to
              use them.
            </p>
            <p>
              Over two evenings, we’ll look at jobs like these and the skills
              each one calls for. You can join while you’re still in college,
              after graduation or if you’re thinking of switching from pharma.
            </p>
          </section>
          <section id="agenda">
            <h2>Workshop schedule</h2>
            <h3>
              Saturday, 23 January <span>{time}</span>
            </h3>
            <p>
              What makes a stent different from a patient monitor or a
              diagnostic test? We’ll compare how hospitals use each one and how
              MedTech products are grouped by risk. You’ll pick one device to
              follow on Sunday.
            </p>
            <h3>
              Sunday, 24 January <span>{time}</span>
            </h3>
            <p>
              Who makes your device, who sells it and who trains the hospital
              staff? Trace its route to an Indian hospital, then shortlist two
              jobs and identify one skill to work on for each.
            </p>
          </section>
          <section>
            <h2>Who runs MedSkills Catalyst</h2>
            <div className="founder">
              <img
                src="/assets/gagan_victor.jpg"
                alt=""
                width="56"
                height="56"
              />
              <div>
                <b>Gagan Victor</b>
                <small>
                  Co-Founder and Program Director. Formerly at Pfizer, BMS,
                  Medtronic and Stryker.
                </small>
              </div>
            </div>
          </section>
          <section id="alumni">
            <h2>From our MedTech Immersion students</h2>
            {[
              [
                "gursheen",
                "Gursheen",
                "I got a better understanding of how hospitals and healthcare organizations purchase devices, and how regulatory compliance connects with the actual commercialization of a product.",
              ],
              [
                "simar",
                "Simarpreet",
                "I gained a wider view of Medtech not only from sales, marketing but also newer options like Clinical applications specialist, Supply Chain…",
              ],
              [
                "khushi",
                "Khushi",
                "Before joining MedSkills Catalyst, I had a limited understanding of MedTech. Now, I understand that it is a collaborative ecosystem involving patients, doctors, biomedical engineers, hospitals, manufacturers, distributors, and regulators.",
              ],
            ].map(([img, name, quote]) => (
              <figure key={img}>
                <blockquote>“{quote}”</blockquote>
                <figcaption>
                  <img src={"/assets/face-" + img + ".jpg"} alt="" />
                  {name}
                </figcaption>
              </figure>
            ))}

            <a
              href="https://www.medskillscatalyst.com/alumni"
              target="_blank"
              rel="noreferrer"
            >
              View the alumni directory ↗
            </a>
          </section>
          <section className="faq">
            <h2>Questions about the workshop</h2>
            <details>
              <summary>Can I join with a life sciences degree?</summary>
              <p>
                Yes. We start with the basics of MedTech. You can also
                join if you’re still studying.
              </p>
            </details>
            <details>
              <summary>Is this part of the Immersion Program?</summary>
              <p>
                You’re signing up for the Foundation module only. The MedTech
                Immersion Program is a separate course and costs ₹25,000 plus GST.
              </p>
            </details>
            <details>
              <summary>Does the workshop include an internship?</summary>
              <p>
                No. Some past students have done internships through MedSkills
                Catalyst, but we don’t promise internships or jobs.
              </p>
            </details>
            <details>
              <summary>Will I get a recording or a certificate?</summary>
              <p>
                No. The workshop is live, and it doesn’t include a recording or
                a certificate. If you miss Saturday, come on Sunday and we’ll
                help you catch up at the start.
              </p>
            </details>
            <details>
              <summary>Can I get a refund?</summary>
              <p>
                Fees are non-refundable. If something goes wrong, write to us
                and we’ll review your request, but we can’t promise a refund.{" "}
                <a href="/refund-policy.html">Read the refund policy</a>
              </p>
            </details>
          </section>
          {open && (
            <a href={register} className="book return">
              Register · ₹2,500
            </a>
          )}
          {soon && (
            <a
              className="book return"
              href={notify}
              target="_blank"
              rel="noreferrer"
            >
              Tell me when registration opens
            </a>
          )}
          <a
            className="chat"
            href="https://wa.me/918800665154"
            target="_blank"
            rel="noreferrer"
          >
            Ask us on WhatsApp: +91 88006 65154 ↗
          </a>
          <a className="contact" href="mailto:info@medskillscatalyst.com">
            Email MedSkills Catalyst ↗
          </a>
        </article>
      </div>
      {open && <StickyRegister href={register} />}
    </main>
  );
}
