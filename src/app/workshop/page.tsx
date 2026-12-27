import { notFound } from "next/navigation";
import { whatsappReady } from "@/src/modules/workshop/whatsapp";
import { Directory } from "@/src/modules/workshop/directory";
import { mode } from "@/src/modules/workshop/event";
import Booking from "./booking";
import "./workshop.css";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "MedTech Foundations | Live workshop, 23–24 January 2027",
  description:
    "Explore medical devices and careers in MedTech over two live evenings with MedSkills Catalyst. ₹2,500 for both days.",
  robots: { index: false, follow: false },
};
export default function Workshop() {
  // Not announced yet: the page stays a 404 until the workshop is switched on.
  if (
    process.env.WORKSHOP_PROTOTYPE !== "true" &&
    process.env.FOUNDATION_ENABLED !== "true"
  )
    notFound();
  const state = process.env.WORKSHOP_PROTOTYPE === "true" ? "preview" : mode();
  return (
    <main className="foundation">
      <header>
        <a className="wordmark" href="/">
          <img
            src="/brand/logo/MedSkills-Catalyst_Logo-01.svg"
            alt=""
            width="44"
          />
          MedSkills Catalyst
        </a>
        <nav>
          <a href="#agenda">What you’ll learn</a>
          <a href="#alumni">Alumni</a>
          <a href="#questions">FAQ</a>
        </nav>
        <a className="book" href="#book">
          {state === "closed" ? "Closed" : "Join for ₹2,500"} ↗
        </a>
      </header>
      <section className="opening">
        <div>
          <small>Live online workshop · 23–24 Jan 2027</small>
          <h1>
            Which <em>MedTech</em> role fits your pharma degree?
          </h1>
          <p>
            Follow a patient monitor from the factory to a hospital. Meet the
            roles along the way and find two you’d like to explore.
          </p>
          <div className="when">
            Saturday &amp; Sunday <i /> 6 PM IST both days
          </div>
          <a href="#book" className="book">
            {state === "closed"
              ? "Booking closed"
              : "Join both days for ₹2,500"}{" "}
            →
          </a>
          <p className="note">
            First New Year offer · Regular Foundation module fee ₹20,000
          </p>
        </div>
        <figure>
          <img
            src="/workshop/device-theatre.webp"
            alt="Illustration of a patient monitor in an operating theatre"
          />
          <figcaption>Patient monitoring · Operating theatre</figcaption>
        </figure>
      </section>
      <div className="blue">
        <section id="agenda">
          <small>MedTech Foundation Orientation</small>
          <h2>One device, two evenings.</h2>
          <div className="days">
            {[
              [
                "maker",
                "Sat 23 Jan",
                "What kind of device is it?",
                "Compare a monitor, a stent and a diagnostic test. Explore device categories, specialties and Class A–D risk levels. Build a map of the devices you’d like to work with.",
              ],
              [
                "hospital",
                "Sun 24 Jan",
                "Who gets it into a hospital?",
                "Trace Indian manufacturing, imports and distribution. Compare roles in product sales, clinical applications and supply chain. Pick two job titles and a skill to practise for each.",
              ],
            ].map(([img, date, title, desc]) => (
              <article key={img}>
                <img src={"/workshop/device-" + img + ".webp"} alt="" />
                <div>
                  <small>{date} · 6 PM IST</small>
                  <h3>{title}</h3>
                  <p>{desc}</p>
                </div>
              </article>
            ))}
          </div>
        </section>
      </div>
      <section>
        <small>From the MedTech Immersion Program</small>
        <h2>What earlier learners discovered</h2>
        <div className="voices">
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
        </div>
      </section>
      <section id="alumni">
        <small>Certificate directory</small>
        <h2>Meet our learners and interns</h2>
        <p>
          MedSkills has offered internships in previous cohorts. This workshop
          does not guarantee an internship or a job.
        </p>
        <Directory />
      </section>
      <section id="questions">
        <small>Before you register</small>
        <h2>Common questions</h2>
        {[
          [
            "Can I join if I’m still in college?",
            "Yes. The workshop is designed for pharmacy and life science students, recent graduates and people exploring a move into MedTech.",
          ],
          [
            "What does ₹2,500 cover?",
            "One payment covers both live sessions of our Foundation module. The regular module fee is ₹20,000. This first New Year offer is for the January 23–24 workshop only.",
          ],
          [
            "How will I join?",
            "Once your payment is confirmed, we’ll email both private Zoom links. Each session starts at 6 PM India time.",
          ],
          [
            "Do I have to join the Immersion Program?",
            "No. You can take this workshop on its own. The ₹25,000 MedTech Immersion Program is a separate, optional course.",
          ],
        ].map(([q, a]) => (
          <details key={q}>
            <summary>{q}</summary>
            <p>{a}</p>
          </details>
        ))}
      </section>
      <div className="blue">
        <section id="book">
          <div>
            <small>23 &amp; 24 January 2027 · 6 PM IST</small>
            <h2>Join the Foundation workshop</h2>
            <h3>₹2,500 total for both days</h3>
            <p>Live on Zoom · One payment</p>
            <a href="mailto:info@medskillscatalyst.com">
              info@medskillscatalyst.com
            </a>
          </div>
          <Booking state={state} wa={state === "preview" || whatsappReady()} />
        </section>
      </div>
    </main>
  );
}
