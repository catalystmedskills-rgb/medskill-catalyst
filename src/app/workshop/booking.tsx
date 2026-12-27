"use client";
import { record } from "./events";
import { useEffect, useState, useRef } from "react";
type Checkout = new (options: Record<string, unknown>) => { open: () => void };
type Receipt = { orderId: string; paymentId: string; signature?: string };
type Step = "form" | "payment" | "pending" | "confirmed";
export default function Booking({ state, wa }: { state: string; wa: boolean }) {
  const demo = state === "preview";
  const [group, setGroup] = useState<string>();
  const [step, setStep] = useState<Step>("form"),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [email, setEmail] = useState(""),
    [method, setMethod] = useState("UPI"),
    [receipt, setReceipt] = useState<Receipt | null>(null),
    [attempt, setAttempt] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [step]);
  useEffect(() => {
    if (step !== "pending" || demo || !receipt) return;
    let stopped = false,
      timer: number,
      count = 0;
    async function check() {
      let ok = false;
      try {
        const res = await fetch("/api/workshop/status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(receipt),
          signal: AbortSignal.timeout(8000),
        });
        const result = res.ok ? await res.json() : null;
        ok = result?.confirmed === true;
        if (ok && !stopped) setGroup(result.group);
      } catch {}
      if (stopped) return;
      if (ok) {
        setStep("confirmed");
        return;
      }
      if (++count < 12) timer = window.setTimeout(check, 2500);
      else
        setNotice(
          "This is taking longer than usual. Check your email or contact us before trying another payment.",
        );
    }
    check();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [step, receipt, demo, attempt]);
  const closed = state === "closed";
  const title = closed
    ? "Registration closed"
    : step === "form"
      ? "Registration"
      : step === "payment"
        ? "Payment"
        : step === "pending"
          ? "Checking your payment"
          : "You’re in!";
  return (
    <div className="sheet">
      <a
        href="/workshop"
        aria-label="Close and return to workshop"
        className="dismiss"
      >
        ×
      </a>
      {state !== "live" && !closed && (
        <div className="preview">
          {demo ? "Preview only · No charge or booking" : "Razorpay test mode"}
        </div>
      )}
      {step === "confirmed" && (
        <div className="tick" aria-hidden="true">
          ✓
        </div>
      )}
      <h1 ref={heading} tabIndex={-1}>
        {title}
      </h1>
      {step === "confirmed" && (
        <p className="thanks">
          {demo
            ? "This is a sample confirmation. No email was sent."
            : "Your place is confirmed for both days. Look for the Zoom links in your email."}
        </p>
      )}
      <div className="eventrow">
        <div className="mini" aria-hidden="true">
          MedTech
          <br />
          <i>Foundations</i>
        </div>
        <div>
          <b>MedTech jobs for your degree</b>
          <small>23 &amp; 24 Jan 2027 · 6 PM IST</small>
          <small>Live on Zoom</small>
        </div>
      </div>
      {closed ? (
        <a href="/workshop">Back to workshop</a>
      ) : (
        <>
          <div hidden={step !== "form"}>
            <form
              method="post"
              onSubmit={async (e) => {
                e.preventDefault();
                if (busy) return;
                const fields = Object.fromEntries(
                  new FormData(e.currentTarget),
                );
                setEmail(String(fields.email));
                setNotice("");
                if (demo) {
                  setStep("payment");
                  return;
                }
                if (state === "live") record("checkout_start");

                const attribution = Object.fromEntries(
                  [...new URLSearchParams(location.search)].filter(([k]) =>
                    /^utm_(source|medium|campaign|content)$/.test(k),
                  ),
                );
                setBusy(true);
                setNotice("Opening secure checkout…");
                try {
                  const r = await fetch("/api/workshop/order", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ ...fields, attribution }),
                  });
                  const order = await r.json();
                  if (!r.ok) {
                    setNotice(order.error);
                    setBusy(false);
                    return;
                  }
                  if (state === "live") record("order_ready");
                  const win = window as Window & { Razorpay?: Checkout };
                  if (!win.Razorpay)
                    await new Promise<void>((resolve, reject) => {
                      const s = document.createElement("script");
                      s.src = "https://checkout.razorpay.com/v1/checkout.js";
                      s.onload = () => resolve();
                      s.onerror = reject;
                      document.head.append(s);
                    });
                  new win.Razorpay!({
                    ...order,
                    name: "MedSkills Catalyst",
                    description: "Foundation workshop · 23–24 Jan 2027",
                    prefill: {
                      email: fields.email,
                      contact: fields.phone,
                      name: fields.name,
                    },
                    handler: (result: {
                      razorpay_payment_id: string;
                      razorpay_signature: string;
                    }) => {
                      setReceipt({
                        orderId: order.order_id,
                        paymentId: result.razorpay_payment_id,
                        signature: result.razorpay_signature,
                      });
                      setNotice("");
                      setStep("pending");
                    },
                    modal: {
                      ondismiss: () => {
                        if (state === "live") record("checkout_dismiss");
                        setBusy(false);
                        setNotice(
                          "If your bank shows a charge, email info@medskillscatalyst.com before you try again.",
                        );
                      },
                    },
                  }).open();
                } catch {
                  setBusy(false);
                  setNotice(
                    "Checkout is unavailable. Contact info@medskillscatalyst.com.",
                  );
                }
              }}
            >
              <h2>Your details</h2>{" "}
              <label>
                Full name
                <input
                  required
                  name="name"
                  autoComplete="name"
                  minLength={2}
                  maxLength={100}
                />
              </label>
              <label>
                Email address
                <input
                  required
                  type="email"
                  name="email"
                  autoComplete="email"
                />
                <small>Use the email where you want your Zoom links.</small>
              </label>
              <label>
                Mobile number (+91)
                <input
                  required
                  type="tel"
                  name="phone"
                  autoComplete="tel"
                  pattern="(\+91)?[6-9][0-9]{9}"
                  placeholder="10 digits"
                />
              </label>
              <label>
                Which best describes you?
                <select name="stage">
                  <option>Student</option>
                  <option>Graduate</option>
                  <option>Working professional</option>
                </select>
              </label>
              <label>
                <input type="checkbox" required name="consent" /> I agree to the{" "}
                <a target="_blank" rel="noreferrer" href="/terms-of-use.html">
                  terms
                </a>
                ,{" "}
                <a target="_blank" rel="noreferrer" href="/refund-policy.html">
                  refund policy
                </a>{" "}
                and{" "}
                <a target="_blank" rel="noreferrer" href="/privacy-policy.html">
                  privacy policy
                </a>
                . Email me workshop updates.
              </label>
              {wa && (
                <label>
                  <input type="checkbox" name="whatsapp" /> Also send me up
                  to two MedTech career exercises and two session reminders from
                  MedSkills Catalyst on WhatsApp. Reply STOP to end WhatsApp
                  updates. Emails will continue.
                </label>
              )}
              <label>
                <input type="checkbox" name="followup" /> Email me about the
                Immersion Program.
              </label>
              <div className="action">
                <button className="book" disabled={busy}>
                  {busy
                    ? "Opening checkout…"
                    : state === "test"
                      ? "Test payment · ₹2,500"
                      : "Continue to payment · ₹2,500"}
                </button>
              </div>
              <p role="status">{notice}</p>
            </form>
          </div>
          {step === "payment" && demo && (
            <>
              <div className="line">
                <span>Workshop fee · Both days</span>
                <strong>₹2,500</strong>
              </div>
              <p className="buyer">{email}</p>
              <fieldset>
                <legend>Choose a payment method</legend>
                {["UPI", "Debit or credit card", "Net banking"].map((m) => (
                  <label key={m}>
                    <input
                      type="radio"
                      name="method"
                      checked={method === m}
                      onChange={() => setMethod(m)}
                    />
                    {m}
                  </label>
                ))}
              </fieldset>
              <p className="hint">
                This simulates checkout. No bank details are needed.
              </p>
              <button className="book" onClick={() => setStep("confirmed")}>
                Simulate ₹2,500 payment
              </button>
              <button className="edit" onClick={() => setStep("form")}>
                Edit registration
              </button>
            </>
          )}
          {step === "pending" && (
            <div role="status">
              <p>Keep this window open. Please don’t pay again.</p>
              {notice && (
                <>
                  <p>{notice}</p>
                  <button
                    className="book"
                    onClick={() => {
                      setNotice("");
                      setAttempt((a) => a + 1);
                    }}
                  >
                    Check payment status
                  </button>
                </>
              )}
              <a href="mailto:info@medskillscatalyst.com">
                Contact MedSkills Catalyst
              </a>
            </div>
          )}
          {step === "confirmed" && (
            <div className="receipt">
              <div className="line">
                <span>
                  {demo ? "Simulated payment · " + method : "Amount paid"}
                </span>
                <strong>₹2,500</strong>
              </div>
              <p className="buyer">{email}</p>
              {group ? (
                <>
                  <p>
                    Optional. Get case notes and ask questions. Other members
                    may see your phone number.
                  </p>
                  <a
                    className="book"
                    href={group}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Join the January WhatsApp group
                  </a>
                  <a href="/workshop">Back to workshop</a>
                </>
              ) : (
                <a className="book" href="/workshop">
                  Back to workshop
                </a>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
