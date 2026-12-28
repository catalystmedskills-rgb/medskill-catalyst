"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

export type Reply = { ok: boolean; message: string; [k: string]: unknown };

export async function send(url: string, body: object): Promise<Reply> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (res.ok) return { message: "Saved.", ...data, ok: true };
    return { ...data, ok: false, message: data.issues?.[0]?.message ?? data.error ?? "That didn’t save. Try again." };
  } catch {
    return { ok: false, message: "No connection. Nothing was changed. Try again when you’re back online." };
  }
}

/** One action at a time: a second tap while the first is on its way does nothing. */
export function useOp(url = "/api/admin/workspace") {
  const router = useRouter();
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Reply | null>(null);
  const run = async (body: object, success?: string) => {
    if (running.current) return null;
    running.current = true;
    setBusy(true);
    const r = await send(url, body);
    setSaid(r.ok && success ? { ...r, message: success } : r);
    running.current = false;
    setBusy(false);
    if (r.ok) router.refresh();
    return r;
  };
  return { run, busy, said, setSaid };
}
