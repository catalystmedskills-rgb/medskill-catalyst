import { NextResponse, type NextRequest } from "next/server";
import { AuthError, requirePermission } from "@/src/lib/auth";
import { Permission } from "@/src/lib/permissions";
import { safeSpreadsheetCell } from "@/src/lib/spreadsheet-export";
import { moduleForArea } from "@/src/modules/hub/modules";
import { exportWork, inboxFiltersSchema, istDay } from "@/src/modules/hub/work";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = ["Area", "ID", "Name", "Owner", "Next step", "Due", "Status"];

export async function GET(req: NextRequest) {
  let actor;
  try {
    actor = await requirePermission(Permission.WorkExport);
  } catch (error) {
    if (error instanceof AuthError) return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json({ error: "Staff authentication unavailable" }, { status: 503 });
  }

  const sp = req.nextUrl.searchParams;
  const get = (k: string) => sp.get(k) || undefined;
  const filters = inboxFiltersSchema.parse({ view: get("view"), area: get("area"), owner: get("owner"), q: get("q"), page: 1 });
  const items = await exportWork(actor, filters);

  const cell = (v: unknown) => `"${safeSpreadsheetCell(v).replace(/"/g, '""')}"`;
  const rows = items.map((w) => [
    moduleForArea(w.area).name,
    w.id,
    w.title,
    w.owner?.name ?? "Unassigned",
    w.next_step,
    w.due_on.toISOString().slice(0, 10),
    w.completed_at ? "Done" : "Open",
  ]);
  const csv = "\uFEFF" + [HEADERS, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Cache-Control": "private, no-store",
      "Content-Disposition": `attachment; filename="medskills-work-${istDay()}.csv"`,
    },
  });
}
