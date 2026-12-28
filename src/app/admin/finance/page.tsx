import Link from "next/link";
import { getStaff } from "@/src/lib/auth";
import { can, Permission } from "@/src/lib/permissions";
import { isAdmin } from "@/src/modules/workspace/people";
import { candidates, listCases, stuckEvents } from "@/src/modules/workspace/payments";
import { OpForm } from "../_work/op-form";
import { at, Empty, quiet, Tabs } from "../_work/ui";

export const dynamic = "force-dynamic";
const money = (paise: number, currency = "INR") => new Intl.NumberFormat("en-IN", { style: "currency", currency, minimumFractionDigits: paise % 100 ? 2 : 0 }).format(paise / 100);
const STATE: Record<string, string> = { open: "Unmatched", refund_requested: "Refund requested", matched: "Matched", refunded: "Refunded" };

/** Payments Razorpay confirmed that nothing here explains. Matching corrects our records; it never moves money. */
export default async function FinancePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await getStaff();
  if (!me) return null;
  if (!can(me.role, Permission.PaymentsManage)) return <Empty title="Payments are for accounts">Ask an admin if you need this page.</Empty>;
  const sp = await searchParams;
  const closed = sp.show === "closed";
  const [cases, stuck] = await Promise.all([listCases(me, closed), stuckEvents(me)]);
  const c = cases.find((x) => x.id === sp.case);
  const options = c?.state === "open" ? await candidates(me, c.amount_paise) : [];
  const on = c && { id: c.id, version: c.version };
  const url = (over: Record<string, string>) => `/admin/finance?${new URLSearchParams({ ...(closed ? { show: "closed" } : {}), ...over })}`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[1.75rem] font-semibold leading-tight text-brand-navy">Payments</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted">Payments Razorpay confirmed that match no order here. Find what each one was for. Nothing on this page moves money or messages a customer.</p>
        </div>
        <a href="/admin-legacy" className={quiet}>Invoices</a>
      </div>
      {stuck.length > 0 && <p className="rounded-msc bg-amber-50 px-4 py-3 text-sm"><strong>{stuck.length} payment {stuck.length === 1 ? "notice" : "notices"} from Razorpay didn’t finish.</strong> The oldest shown arrived {at(stuck[stuck.length - 1].created_at)}. Razorpay sends them again by itself; if this stays for a day, tell whoever looks after the site.</p>}

      <div className={`grid items-start gap-5 ${c ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]" : ""}`}>
        <section className={`overflow-hidden rounded-msc-md border border-brand-navy/10 ${c ? "hidden lg:block" : ""}`}>
          <Tabs label="Payments" items={[{ name: "To check", href: "/admin/finance", on: !closed }, { name: "Closed", href: "/admin/finance?show=closed", on: closed }]} />
          <ul>
            {cases.map((x) => (
              <li key={x.id} className={`relative flex items-center justify-between gap-4 border-t border-brand-navy/10 px-4 py-3 text-sm first:border-t-0 hover:bg-canvas ${x.id === c?.id ? "bg-brand-pale/60" : ""}`}>
                <span className="min-w-0">
                  <Link href={url({ case: x.id })} className="block truncate font-semibold text-ink after:absolute after:inset-0">{x.payer_email || x.payer_phone || x.provider_payment_id}</Link>
                  <span className="block text-muted">{at(x.at)}, {x.owner ? x.owner.name : "nobody on it"}</span>
                </span>
                <span className="shrink-0 text-right"><span className="block font-semibold tabular-nums">{money(x.amount_paise, x.currency)}</span><span className={x.state === "open" || x.state === "refund_requested" ? "text-warning" : "text-muted"}>{STATE[x.state]}</span></span>
              </li>
            ))}
          </ul>
          {!cases.length && <Empty title={closed ? "Nothing closed yet" : "Every payment is accounted for"}>{closed ? "" : "A payment shows here when Razorpay confirms it and no order matches."}</Empty>}
        </section>

        {c && on && (
          <section aria-label="Match payment" className="rounded-msc-md border border-brand-navy/10 p-5">
            <div className="flex items-start justify-between gap-3"><h2 className="text-lg font-semibold text-brand-navy">{c.state === "open" ? "Match payment" : STATE[c.state]}</h2><Link href={closed ? "/admin/finance?show=closed" : "/admin/finance"} className="inline-flex min-h-8 items-center text-sm font-medium text-muted hover:underline">Close</Link></div>
            <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 border-b border-brand-navy/10 pb-5 text-sm sm:grid-cols-3">
              {[["Amount", money(c.amount_paise, c.currency)], ["Date", at(c.at)], ["Method", c.method || "Not given"], ["Email", c.payer_email || "Not given"], ["Phone", c.payer_phone || "Not given"], ["Razorpay payment", c.provider_payment_id]].map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-muted">{k}</dt><dd className="mt-0.5 break-words font-medium text-ink">{v}</dd></div>)}
            </dl>
            {c.state === "open" && (
              <>
                <p className="mt-4 text-sm text-muted">Unpaid records of exactly {money(c.amount_paise)}. Choosing one marks it as paid with this payment. No email or invoice is sent.</p>
                <ul className="mt-3 divide-y divide-brand-navy/10 rounded-msc-md border border-brand-navy/10">
                  {options.map((o) => (
                    <li key={`${o.type}${o.id}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                      <span className="min-w-0"><span className="block font-semibold text-ink">{o.name}</span><span className="block break-words text-muted">{o.detail}, {at(o.at)}</span></span>
                      <OpForm label="Match" body={{ op: "case.match", ...on, type: o.type, target: o.id }} success="Matched." />
                    </li>
                  ))}
                  {!options.length && <li className="px-4 py-6 text-center text-sm text-muted">No unpaid booking or invoice has this amount.</li>}
                </ul>
                <div className="mt-4 flex flex-wrap items-start gap-2">
                  {c.owner_id !== me.id && <OpForm label="I’ll look into it" body={{ op: "case.take", ...on }} />}
                  <OpForm label="It was for something else" submit="Close this payment" body={{ op: "case.explain", ...on }} fields={[{ name: "note", label: "What was it for?", type: "textarea", required: true }]} />
                  <OpForm label="Ask for a refund" submit="Send to an admin" body={{ op: "case.refund", ...on }} fields={[{ name: "note", label: "Why should it be refunded?", type: "textarea", required: true }]} />
                </div>
              </>
            )}
            {c.state === "refund_requested" && (
              <div className="mt-4 space-y-3 text-sm">
                <p><strong>Reason:</strong> {c.note}</p>
                <p className="text-muted">The refund itself is made in the Razorpay dashboard. {isAdmin(me) ? "Record its reference here afterwards." : "An admin does that and records it here."}</p>
                <div className="flex flex-wrap items-start gap-2">
                  {isAdmin(me) && <OpForm label="Record the refund" submit="Record" tone="primary" body={{ op: "case.refunded", ...on }} fields={[{ name: "reference", label: "Razorpay refund reference", required: true, hint: "Starts with rfnd_" }]} />}
                  <OpForm label="Don’t refund it" body={{ op: "case.reopen", ...on }} />
                </div>
              </div>
            )}
            {["matched", "refunded"].includes(c.state) && <p className="mt-4 text-sm">{c.matched_type === "other" ? "For something else. " : c.matched_id ? `Matched to ${c.matched_type} ${c.matched_id}. ` : ""}{c.note} <span className="text-muted">{c.closed_by?.name}{c.closed_at && `, ${at(c.closed_at)}`}</span></p>}
          </section>
        )}
      </div>
    </div>
  );
}
