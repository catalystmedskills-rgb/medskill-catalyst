import "server-only";
import { cache } from "react";
import type { StaffRole } from "@/src/generated/prisma/enums";
import { syncNotices, unreadCount } from "./notices";
import type { Actor } from "./people";

// The menu and the page both need this; React runs it once per request.
const once = cache((id: string, role: StaffRole) => syncNotices({ id, role }));
export const freshWork = (a: Actor) => once(a.id, a.role);

/** For the badge in the menu. A problem here must not take every admin page down with it. */
export async function freshUnread(a: Actor) {
  try {
    await freshWork(a);
    return await unreadCount(a.id);
  } catch (err) {
    console.error("[workspace] notices", err);
    return 0;
  }
}
