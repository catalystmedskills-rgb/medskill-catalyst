import { appendFile, mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { requirePermission } from "@/src/lib/auth";
import { db } from "@/src/lib/db";
import { Permission } from "@/src/lib/permissions";
import { localPath } from "@/src/modules/content/media";
import { apiError } from "@/src/modules/credentials/api";
import { storageMode } from "@/src/modules/credentials/config";
import { CredentialError } from "@/src/modules/credentials/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** Local development only: the part of the TUS protocol that Supabase provides in production. Refused anywhere else. */
async function mine(ctx: Ctx) {
  const actor = await requirePermission(Permission.ContentView, { individual: true });
  const m = await db.contentMedia.findUnique({ where: { id: (await ctx.params).id } });
  if (storageMode() !== "local" || !m || m.ready || m.actor_id !== actor.id) throw new CredentialError("File not found.", "NOT_FOUND");
  const file = localPath(m.storage_key);
  return { m, file, offset: (await stat(file).catch(() => null))?.size ?? 0 };
}
const headers = (offset: number, size: number) => ({ "Tus-Resumable": "1.0.0", "Upload-Offset": String(offset), "Upload-Length": String(size), "Cache-Control": "no-store" });

export async function HEAD(_req: Request, ctx: Ctx) {
  try {
    const { m, offset } = await mine(ctx);
    return new Response(null, { headers: headers(offset, m.size) });
  } catch (err) {
    return apiError(err);
  }
}

export async function PATCH(req: Request, ctx: Ctx) {
  try {
    const { m, file, offset } = await mine(ctx);
    if (Number(req.headers.get("upload-offset")) !== offset) return new Response(null, { status: 409, headers: headers(offset, m.size) });
    const bytes = Buffer.from(await req.arrayBuffer());
    if (offset + bytes.length > m.size) throw new CredentialError("The file is larger than it said.");
    await mkdir(path.dirname(file), { recursive: true });
    await appendFile(file, bytes);
    return new Response(null, { status: 204, headers: headers(offset + bytes.length, m.size) });
  } catch (err) {
    return apiError(err);
  }
}
