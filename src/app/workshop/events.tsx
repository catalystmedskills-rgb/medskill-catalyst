"use client";
import { useEffect, useState } from "react";

export function record(action: string) {
  const tracker = window as Window & {
    gtag?: (cmd: string, event: string, fields: Record<string, string>) => void;
  };
  tracker.gtag?.("event", "workshop_" + action, {
    workshop_id: "foundation-2027-01-23",
    design: "event-v4",
  });
}

export function WorkshopEvents({ live }: { live: boolean }) {
  useEffect(() => {
    const main = document.querySelector("main.foundation");
    if (!main) return;
    if (!live) return;
    function click(e: Event) {
      const link = (e.target as Element).closest("a");
      if (link?.pathname === "/workshop/register") record("book_click");
      if (link?.closest("#alumni")) record("directory_open");
    }
    main.addEventListener("click", click);
    return () => main.removeEventListener("click", click);
  }, [live]);
  return null;
}

/** Phone only. Shows while neither of the page's own Register buttons is on screen. */
export function StickyRegister({ href }: { href: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const visible = new Set<Element>();
    const watch = new IntersectionObserver((entries) => {
      for (const e of entries)
        if (e.isIntersecting) visible.add(e.target);
        else visible.delete(e.target);
      setShow(visible.size === 0);
    });
    document
      .querySelectorAll("main.foundation article .book")
      .forEach((b) => watch.observe(b));
    return () => watch.disconnect();
  }, []);
  return (
    <div className="stickybar" hidden={!show}>
      <a className="book" href={href}>
        Register · ₹2,500
      </a>
    </div>
  );
}
