"use client";

import { useEffect, useRef } from "react";
import type { ContentState } from "@/src/modules/content/service";
import { mountCalendar } from "./calendar-view";

/** Hosts the calendar in a shadow root, so it looks the same whatever the admin's own styles do. */
export function ContentCalendar({ initial, claudeUrl }: { initial: ContentState; claudeUrl: string }) {
  const host = useRef<HTMLDivElement>(null);
  const first = useRef(initial);
  useEffect(() => {
    const el = host.current!;
    return mountCalendar(el.shadowRoot ?? el.attachShadow({ mode: "open" }), first.current, claudeUrl);
  }, [claudeUrl]);
  return <div ref={host} className="calendar min-h-[60vh]" />;
}
