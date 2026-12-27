import { NextResponse } from "next/server";
import { Permission } from "@/src/lib/permissions";
import { contentState, runContentOperation } from "@/src/modules/content/service";
import { adminHandler, readJson } from "@/src/modules/credentials/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = adminHandler(Permission.ContentView, { mutating: false }, async (_req, _ctx, actor) => NextResponse.json(await contentState(actor)));

/** One calendar operation; answers with the whole calendar, so the page never guesses what was saved. */
export const POST = adminHandler(Permission.ContentView, { mutating: true }, async (req, _ctx, actor) => {
  await runContentOperation(actor, await readJson(req));
  return NextResponse.json(await contentState(actor));
});
