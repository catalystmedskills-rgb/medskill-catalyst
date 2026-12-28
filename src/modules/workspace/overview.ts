import "server-only";
import { db } from "@/src/lib/db";
import { can, Permission } from "@/src/lib/permissions";
import { leadWhere } from "@/src/modules/leads/scope";
import { istDay } from "@/src/modules/hub/work";
import type { Actor } from "./people";

const DAY = 864e5;
export type Figure = { label: string; value: string; hint: string; href: string; warn?: boolean };

/** The business in a few numbers, each counted from its own table and shown only to roles that can open the list behind it. */
export async function figures(actor: Actor, now = new Date()): Promise<Figure[]> {
  const today = new Date(`${istDay(now)}T00:00:00Z`), week = new Date(now.getTime() - 7 * DAY);
  const mine = await leadWhere(actor);
  const see = (p: Permission) => can(actor.role, p);
  const out: Figure[] = [];
  const [newLeads, openLeads, nextPosts, waiting] = await Promise.all([
    db.lead.count({ where: { AND: [mine, { created_at: { gte: week } }] } }),
    db.lead.count({ where: { AND: [mine, { status: { notIn: ["CONVERTED", "LOST"] } }] } }),
    db.contentPost.count({ where: { archived: false, idea: "approved", stage: { not: "published" }, date: { gte: today, lt: new Date(today.getTime() + 7 * DAY) } } }),
    db.contentPost.count({ where: { archived: false, OR: [{ idea: "proposed" }, { idea: "approved", script_state: "review" }, { idea: "approved", stage: "review" }] } }),
  ]);
  out.push({ label: "New leads", value: String(newLeads), hint: `in seven days, ${openLeads} open in all`, href: "/admin/leads" });
  if (see(Permission.WorkshopView)) {
    const [paid, unpaid] = await Promise.all([db.workshopBooking.aggregate({ where: { paid: { not: null }, refunded: null }, _count: { _all: true }, _sum: { amount: true } }), db.workshopBooking.count({ where: { paid: null } })]);
    out.push({ label: "Workshop seats paid", value: String(paid._count._all), hint: `₹${((paid._sum.amount ?? 0) / 100).toLocaleString("en-IN")} received, ${unpaid} not paid`, href: "/admin/workshop" });
  }
  if (see(Permission.MasterclassView)) out.push({ label: "Masterclass registrations", value: String(await db.masterclassRegistration.count({ where: { created_at: { gte: week } } })), hint: "in seven days", href: "/admin/masterclass" });
  out.push({ label: "Posts this week", value: String(nextPosts), hint: "going out in the next seven days", href: "/admin/content" });
  out.push({ label: "Content decisions", value: String(waiting), hint: "ideas, scripts and final versions waiting for approval", href: "/admin/content/plan", warn: waiting > 0 });
  if (see(Permission.PaymentsManage)) {
    const open = await db.paymentCase.count({ where: { state: { in: ["open", "refund_requested"] } } });
    out.push({ label: "Payments to check", value: String(open), hint: "unmatched, or waiting for a refund", href: "/admin/finance", warn: open > 0 });
  }
  return out;
}
