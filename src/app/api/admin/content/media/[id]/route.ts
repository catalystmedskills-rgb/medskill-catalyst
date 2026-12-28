import { NextResponse } from "next/server";
import { requirePermission } from "@/src/lib/auth";
import { Permission } from "@/src/lib/permissions";
import { finishUpload, openMedia, saveLocal } from "@/src/modules/content/media";
import { canOpenMedia } from "@/src/modules/workspace/production";
import { CredentialError } from "@/src/modules/credentials/errors";
import { adminHandler, apiError } from "@/src/modules/credentials/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** The file itself. Links last an hour; the browser may reuse one for less than that. */
export async function GET(_req: Request, ctx: Ctx) {
  try {
    const actor = await requirePermission(Permission.ContentView);
    const { id } = await ctx.params;
    // A speaker who only records can open files for their own videos, not everyone's.
    if (!(await canOpenMedia(actor, id))) throw new CredentialError("File not found.", "NOT_FOUND");
    const file = await openMedia(id);
    const headers = { "Cache-Control": "private, max-age=3000", "X-Content-Type-Options": "nosniff" };
    if ("url" in file) return new NextResponse(null, { status: 302, headers: { ...headers, Location: file.url } });
    return new NextResponse(new Uint8Array(file.bytes), { headers: { ...headers, "Content-Type": file.type } });
  } catch (err) {
    return apiError(err);
  }
}

/** Step 2 of an upload: the server checks what arrived. */
export const POST = adminHandler<Ctx>(Permission.ContentView, { mutating: true }, async (_req, ctx, actor) => NextResponse.json(await finishUpload(actor, (await ctx.params).id)));

/** Local development only: takes the bytes that Supabase would. Refused on Vercel. */
export async function PUT(req: Request, ctx: Ctx) {
  try {
    const actor = await requirePermission(Permission.ContentView, { individual: true });
    await saveLocal(actor, (await ctx.params).id, Buffer.from(await req.arrayBuffer()));
    return new NextResponse(null, { status: 204 });
  } catch (err) {
    return apiError(err);
  }
}
