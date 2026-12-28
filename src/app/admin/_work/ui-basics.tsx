/** Pieces used on both sides, server and browser. */
export const btn = "inline-flex min-h-11 items-center justify-center rounded-pill px-5 text-sm font-semibold transition disabled:cursor-default disabled:opacity-50 sm:min-h-10";
export const primary = `${btn} bg-brand-blue text-white hover:bg-emerald-dark`;
export const quiet = `${btn} border border-brand-navy/15 bg-surface text-brand-navy hover:border-brand-blue`;
export const field = "min-h-11 w-full rounded-msc border border-brand-navy/15 bg-surface px-3 text-base outline-none focus:border-brand-blue sm:min-h-10 sm:text-sm";

export const Said = ({ said }: { said: { ok: boolean; message: string } | null }) =>
  said && <p role={said.ok ? "status" : "alert"} className={`rounded-msc px-3 py-2 text-sm ${said.ok ? "bg-brand-pale text-brand-navy" : "bg-red-50 text-danger"}`}>{said.message}</p>;
