import { NextResponse } from "next/server";
import { Permission } from "@/src/lib/permissions";
import { startUpload } from "@/src/modules/content/media";
import { adminHandler, readJson } from "@/src/modules/credentials/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Step 1 of an upload: a one-time link the browser sends the file to. */
export const POST = adminHandler(Permission.ContentView, { mutating: true }, async (req, _ctx, actor) => NextResponse.json(await startUpload(actor, await readJson(req)), { status: 201 }));
