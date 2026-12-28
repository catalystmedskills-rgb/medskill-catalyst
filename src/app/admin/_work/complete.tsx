"use client";

import { useOp } from "./op";

/** The circle in front of a task: tick it and it is finished. */
export function CompleteButton({ id, version, title }: { id: string; version: number; title: string }) {
  const { run, busy, said } = useOp();
  return (
    <button
      type="button" disabled={busy} onClick={() => run({ op: "work.move", id, version, to: "completed" })}
      aria-label={`Finish ${title}`} title={said && !said.ok ? said.message : "Mark as finished"}
      className={`relative z-[1] -m-2.5 grid h-10 w-10 place-items-center`}
    >
      <span className={`h-[18px] w-[18px] rounded-full border-2 border-dashed transition hover:border-solid hover:bg-success/15 ${said && !said.ok ? "border-danger" : "border-muted hover:border-success"} ${busy ? "animate-pulse bg-success/30" : ""}`} />
    </button>
  );
}
