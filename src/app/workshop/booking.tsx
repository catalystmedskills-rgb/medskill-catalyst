"use client";
import { useState } from "react";
type Checkout = new (options: Record<string, unknown>) => { open: () => void };
export default function Booking({ state, wa }: { state: string; wa: boolean }) {
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const demo = state === "preview";
  if (state === "closed") return <p>Bookings for this workshop have closed.</p>;
  return (
    <form
      method="post"
      onSubmit={async (e) => {
        e.preventDefault();
        if (demo) {
          setNotice("Preview complete. No details saved or payment taken.");
          return;
        }
        const fields = Object.fromEntries(new FormData(e.currentTarget));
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
            handler: () =>
              setNotice(
                "Payment submitted. Look for your confirmation email before trying again.",
              ),
            modal: {
              ondismiss: () => {
                setBusy(false);
                setNotice(
                  "Checkout closed. If you were charged, contact us before retrying.",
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
      {demo && <strong>Preview only · No payment or data collection</strong>}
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
        Email for the joining links
        <input required type="email" name="email" autoComplete="email" />
      </label>
      <label>
        Indian mobile number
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
        Current stage
        <select name="stage">
          <option>Student</option>
          <option>Graduate</option>
          <option>Working professional</option>
        </select>
      </label>
      <label>
        <input type="checkbox" required name="consent" /> I agree to the{" "}
        <a href="/terms-of-use.html">terms</a>,{" "}
        <a href="/refund-policy.html">refund policy</a> and{" "}
        <a href="/privacy-policy.html">privacy policy</a>. Email me workshop
        updates.
      </label>
      {wa && (
        <label>
          <input type="checkbox" name="whatsapp" /> Send me workshop reminders
          on WhatsApp. Reply STOP to opt out.
        </label>
      )}
      <label>
        <input type="checkbox" name="followup" /> Email me about the optional
        Immersion Program.
      </label>
      <button className="book" disabled={busy}>
        {demo
          ? "Preview booking"
          : state === "test"
            ? "Test payment"
            : "Pay ₹2,500"}{" "}
        →
      </button>
      <p role="status">{notice}</p>
    </form>
  );
}
