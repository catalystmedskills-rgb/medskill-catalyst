import { NextResponse } from "next/server";
import { Permission } from "@/src/lib/permissions";
import { adminHandler, readJson } from "@/src/modules/credentials/api";
import { startFootage } from "@/src/modules/workspace/production";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Step 1 of a recording or final-cut upload. The file goes straight to storage; POST /api/admin/content/media/[id] then checks it. */
export const POST = adminHandler(Permission.ContentView, { mutating: true }, async (req, _ctx, actor) => NextResponse.json(await startFootage(actor, await readJson(req)), { status: 201 }));
