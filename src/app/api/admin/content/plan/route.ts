import { NextResponse } from "next/server";
import { Permission } from "@/src/lib/permissions";
import { planState, runPlanOperation, versionSnapshot } from "@/src/modules/content/plan";
import { adminHandler, readJson } from "@/src/modules/credentials/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = adminHandler(Permission.ContentView, { mutating: false }, async (req, _ctx, actor) => {
  const q = new URL(req.url).searchParams;
  const item = q.get("item");
  return NextResponse.json(item ? await versionSnapshot(actor, item, Number(q.get("version"))) : await planState(actor));
});

/** One planning operation; answers with the whole workspace, so the page never guesses what was saved. */
export const POST = adminHandler(Permission.ContentView, { mutating: true }, async (req, _ctx, actor) => {
  await runPlanOperation(actor, await readJson(req));
  return NextResponse.json(await planState(actor));
});
