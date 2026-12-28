import { db } from "@/src/lib/db";
import type { Prisma, StaffUser } from "@/src/generated/prisma/client";
import { LeadStatus, LeadSource } from "@/src/generated/prisma/enums";
import type { ListFilters } from "./schemas";
import { leadWhere } from "./scope";

type Actor = Pick<StaffUser, "id" | "role">;

export const PAGE_SIZE = 25;

/** One filter for the list and the export, so both always show the same people. */
export async function leadsWhere(actor: Actor, filters: Omit<ListFilters, "page">): Promise<Prisma.LeadWhereInput> {
  const where: Prisma.LeadWhereInput = { AND: [await leadWhere(actor)] };
  if (filters.owner) where.assigned_to_id = filters.owner === "none" ? null : filters.owner;
  if (filters.status) where.status = filters.status;
  if (filters.source) where.source = filters.source;
  if (filters.q) {
    where.OR = [
      { full_name: { contains: filters.q, mode: "insensitive" } },
      { email: { contains: filters.q, mode: "insensitive" } },
      { mobile: { contains: filters.q } },
    ];
  }
  return where;
}

export async function listLeads(actor: Actor, filters: ListFilters) {
  const where = await leadsWhere(actor, filters);
  const [total, leads] = await Promise.all([
    db.lead.count({ where }),
    db.lead.findMany({
      where,
      orderBy: { created_at: "desc" },
      skip: (filters.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { assigned_to: { select: { name: true } } },
    }),
  ]);

  return { total, leads, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

export async function getLead(actor: Actor, id: bigint) {
  return db.lead.findFirst({
    where: { AND: [{ id }, await leadWhere(actor)] },
    include: {
      assigned_to: { select: { id: true, name: true } },
      course_interest: { select: { id: true, name: true } },
      activities: {
        orderBy: { created_at: "desc" },
        take: 50,
        include: { actor: { select: { name: true } } },
      },
      invoices: { select: { id: true, invoice_no: true, total: true, status: true } },
    },
  });
}

export async function listActiveStaff() {
  return db.staffUser.findMany({
    where: { is_active: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true, role: true },
  });
}

export async function dashboardStats(actor: Actor) {
  const mine = await leadWhere(actor);
  const weekAgo = new Date(Date.now() - 7 * 24 * 3600 * 1000);

  const [total, byStatus, bySource, newThisWeek, recent] = await Promise.all([
    db.lead.count({ where: mine }),
    db.lead.groupBy({ by: ["status"], where: mine, _count: { _all: true } }),
    db.lead.groupBy({ by: ["source"], where: mine, _count: { _all: true } }),
    db.lead.count({ where: { AND: [mine, { created_at: { gte: weekAgo } }] } }),
    db.lead.findMany({
      where: mine,
      orderBy: { created_at: "desc" },
      take: 5,
      select: { id: true, full_name: true, email: true, status: true, created_at: true },
    }),
  ]);

  const statusCounts = Object.fromEntries(
    Object.values(LeadStatus).map((s) => [s, 0]),
  ) as Record<LeadStatus, number>;
  for (const row of byStatus) statusCounts[row.status] = row._count._all;

  const sourceCounts = Object.fromEntries(
    Object.values(LeadSource).map((s) => [s, 0]),
  ) as Record<LeadSource, number>;
  for (const row of bySource) sourceCounts[row.source] = row._count._all;

  return { total, statusCounts, sourceCounts, newThisWeek, recent };
}

export type Money = { what: string; amountPaise: number; /** Confirmed by Razorpay's signed notice, never by hand. */ paid: boolean; refunded: boolean; at: Date; ref: string };
const phones = (m: string | null) => {
  const ten = m?.replace(/\D/g, "").slice(-10) ?? "";
  return ten.length === 10 ? [ten, `91${ten}`, `+91${ten}`] : [];
};

/**
 * What each lead registered for and whether it is paid, read from the
 * registration tables. Matched on email or phone, as people type them.
 */
export async function moneyFor(leads: { id: bigint; email: string; mobile: string | null }[]): Promise<Map<bigint, Money[]>> {
  const out = new Map<bigint, Money[]>();
  if (!leads.length) return out;
  const emails = [...new Set(leads.map((l) => l.email.toLowerCase()))], numbers = [...new Set(leads.flatMap((l) => phones(l.mobile)))];
  const ids = leads.map((l) => l.id);
  const [bookings, registrations, enrollments] = await Promise.all([
    db.workshopBooking.findMany({ where: { OR: [{ email: { in: emails, mode: "insensitive" } }, { phone: { in: numbers } }] } }),
    db.masterclassRegistration.findMany({ where: { OR: [{ lead_id: { in: ids } }, { email: { in: emails } }] } }),
    db.enrollment.findMany({ where: { source_lead_id: { in: ids } }, include: { transactions: true, batch: { include: { course: { select: { name: true } } } } } }),
  ]);
  for (const l of leads) {
    const same = (email: string, phone?: string) => email.toLowerCase() === l.email.toLowerCase() || (!!phone && phones(l.mobile).includes(phone));
    const rows: Money[] = [
      ...bookings.filter((b) => same(b.email, b.phone)).map((b) => ({ what: "Workshop", amountPaise: b.amount, paid: !!b.paid && !!b.paymentId && !b.refunded, refunded: !!b.refunded, at: b.paid ?? b.created, ref: b.paymentId ?? "" })),
      ...registrations.filter((r) => r.lead_id === l.id || same(r.email)).map((r) => ({ what: "Masterclass", amountPaise: r.amount_paise, paid: !!r.paid_at && !!r.razorpay_payment_id, refunded: false, at: r.paid_at ?? r.created_at, ref: r.razorpay_payment_id ?? "" })),
      ...enrollments.filter((e) => e.source_lead_id === l.id).map((e) => {
        const t = e.transactions.find((x) => x.status === "CAPTURED" && x.provider === "RAZORPAY" && x.provider_payment_id);
        return { what: e.batch.course.name, amountPaise: e.price_paise, paid: !!t, refunded: false, at: t?.updated_at ?? e.created_at, ref: t?.provider_payment_id ?? "" };
      }),
    ];
    if (rows.length) out.set(l.id, rows);
  }
  return out;
}
export const leadMoney = async (l: { id: bigint; email: string; mobile: string | null }) => (await moneyFor([l])).get(l.id) ?? [];

/** How each person's leads stand, for whoever assigns them. */
export async function salesSummary(actor: Actor) {
  const mine = await leadWhere(actor);
  const today = new Date(`${new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10)}T00:00:00Z`);
  const [groups, late, staff] = await Promise.all([
    db.lead.groupBy({ by: ["assigned_to_id", "status"], where: mine, _count: { _all: true } }),
    db.workItem.groupBy({ by: ["owner_id"], where: { completed_at: null, due_on: { lt: today }, lead_id: { not: null }, ...(Object.keys(mine).length ? { lead: mine } : {}) }, _count: { _all: true } }),
    db.staffUser.findMany({ select: { id: true, name: true } }),
  ]);
  return [...new Set(groups.map((g) => g.assigned_to_id))]
    .map((id) => {
      const own = groups.filter((g) => g.assigned_to_id === id);
      const n = (keep: (s: LeadStatus) => boolean) => own.filter((g) => keep(g.status)).reduce((a, g) => a + g._count._all, 0);
      return { id, name: staff.find((s) => s.id === id)?.name ?? "No owner", open: n((s) => s !== "CONVERTED" && s !== "LOST"), fresh: n((s) => s === "NEW"), won: n((s) => s === "CONVERTED"), late: late.find((l) => l.owner_id === id)?._count._all ?? 0 };
    })
    .sort((a, b) => (a.id ? 1 : 0) - (b.id ? 1 : 0) || a.name.localeCompare(b.name));
}
