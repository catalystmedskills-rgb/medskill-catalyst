import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, open, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { db } from "@/src/lib/db";
import type { ContentMedia, StaffUser } from "@/src/generated/prisma/client";
import { storageMode } from "@/src/modules/credentials/config";
import { CredentialError } from "@/src/modules/credentials/errors";
import { accessOf, need, type ContentActor } from "./access";

/**
 * Files for the social calendar, in their own private bucket. The browser
 * sends the bytes straight to storage with a one-time link (Vercel refuses
 * requests over 4.5 MB); a file counts only after the server has checked it.
 */
const BUCKET = "content-media";
const MB = 1024 * 1024;
const MAX_BYTES = 50 * MB;
/** Raw footage from phones is big. Supabase's Free plan refuses anything over 50 MB per file, so raise this only after upgrading. */
export const footageMaxMb = () => Math.max(50, Number(process.env.FOOTAGE_MAX_MB) || 50);
const TYPES: Record<string, { ext: string; is: (b: Buffer) => boolean }> = {
  "image/jpeg": { ext: "jpg", is: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  "image/png": { ext: "png", is: (b) => b.subarray(1, 4).toString("latin1") === "PNG" },
  "image/gif": { ext: "gif", is: (b) => b.subarray(0, 4).toString("latin1") === "GIF8" },
  "image/webp": { ext: "webp", is: (b) => b.subarray(8, 12).toString("latin1") === "WEBP" },
  "video/mp4": { ext: "mp4", is: (b) => b.subarray(4, 8).toString("latin1") === "ftyp" },
  // iPhone footage. Raw recordings only: what gets published has to be MP4.
  "video/quicktime": { ext: "mov", is: (b) => ["ftyp", "moov", "wide", "mdat", "free"].includes(b.subarray(4, 8).toString("latin1")) },
};
export const mediaMatches = (type: string, head: Buffer) => TYPES[type]?.is(head) ?? false;

const bad = (m: string) => new CredentialError(m, "VALIDATION");
const input = z.object({ name: z.string().trim().min(1).max(200), type: z.string(), size: z.number().int().positive() });

export const localPath = (key: string) => path.join(process.cwd(), ".data", BUCKET, key);

let bucketReady = false;
async function bucket() {
  const { supabaseAdmin } = await import("@/src/lib/supabase");
  const { storage } = supabaseAdmin();
  if (!bucketReady) {
    const limits = { fileSizeLimit: footageMaxMb() * MB, allowedMimeTypes: Object.keys(TYPES) };
    let found = await storage.getBucket(BUCKET);
    if (!found.data) {
      const { error } = await storage.createBucket(BUCKET, { public: false, ...limits });
      if (error && !/already exists/i.test(error.message)) throw error;
      found = await storage.getBucket(BUCKET);
    }
    const now = found.data;
    if (now && !now.public && (now.file_size_limit !== limits.fileSizeLimit || limits.allowedMimeTypes.some((t) => !now.allowed_mime_types?.includes(t)))) {
      const { error } = await storage.updateBucket(BUCKET, { public: false, ...limits });
      if (error) throw error;
    }
    if (found.data?.public !== false) throw new Error("Calendar files need a verified private bucket.");
    bucketReady = true;
  }
  return storage.from(BUCKET);
}

export async function startUpload(actor: ContentActor, raw: unknown) {
  need(await accessOf(actor), "plan", "media", "raw");
  const f = input.parse(raw);
  const type = TYPES[f.type];
  if (!type || f.type === "video/quicktime") throw bad("Use PNG, JPEG, WebP, GIF or MP4.");
  if (f.size > MAX_BYTES) throw bad("Files can be up to 50 MB.");
  const id = randomUUID();
  const key = `${id}.${type.ext}`;
  const row = await db.contentMedia.create({ data: { id, storage_key: key, type: f.type, name: f.name, size: f.size, actor_id: actor.id } });
  if (storageMode() === "local") return { id: row.id, url: `/api/admin/content/media/${id}` };
  const { data, error } = await (await bucket()).createSignedUploadUrl(key);
  if (error || !data) throw error ?? new Error("No upload link");
  return { id: row.id, url: data.signedUrl };
}

/**
 * An upload that survives a lost connection: the browser sends the file in
 * pieces (TUS) and carries on where it stopped. The caller decides who may.
 */
export async function startResumable(actorId: string, raw: unknown, kind: "raw" | "final") {
  const f = input.parse(raw);
  const type = TYPES[f.type];
  const allowed = kind === "raw" ? f.type.startsWith("video/") : f.type !== "video/quicktime";
  if (!type || !allowed) throw bad(kind === "raw" ? "Recordings have to be MP4 or MOV files." : "Use MP4 for videos, or PNG, JPEG, WebP or GIF for artwork.");
  const max = footageMaxMb();
  if (f.size > max * MB) throw bad(`This file is ${Math.ceil(f.size / MB)} MB and the limit is ${max} MB. Put it in Drive and paste the link instead.`);
  const id = randomUUID();
  const key = `${id}.${type.ext}`;
  await db.contentMedia.create({ data: { id, storage_key: key, type: f.type, name: f.name, size: f.size, actor_id: actorId } });
  if (storageMode() === "local") return { id, uploadUrl: `/api/admin/workspace/uploads/${id}`, endpoint: null, headers: {}, metadata: {} };
  const { data, error } = await (await bucket()).createSignedUploadUrl(key);
  if (error || !data) throw error ?? new Error("No upload link");
  const base = (process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL)!.replace(/\/$/, "");
  return { id, uploadUrl: null, endpoint: `${base}/storage/v1/upload/resumable/sign`, headers: { "x-signature": data.token }, metadata: { bucketName: BUCKET, objectName: key, contentType: f.type, cacheControl: "3600" } };
}

const find = async (id: string) => {
  const m = await db.contentMedia.findUnique({ where: { id } });
  if (!m) throw new CredentialError("File not found.", "NOT_FOUND");
  return m;
};

const signedUrl = async (m: ContentMedia) => {
  const { data, error } = await (await bucket()).createSignedUrl(m.storage_key, 3600);
  if (error || !data) throw error ?? new Error("No file link");
  return data.signedUrl;
};

/** Check what actually arrived: its real type and size, not what the browser claimed. */
export async function finishUpload(actor: Pick<StaffUser, "id">, id: string) {
  const m = await find(id);
  if (m.actor_id !== actor.id) throw new CredentialError("File not found.", "NOT_FOUND");
  if (!m.ready) {
    let head: Buffer, size: number;
    if (storageMode() === "local") {
      const file = await open(localPath(m.storage_key)).catch(() => null);
      if (!file) throw bad("The file didn’t arrive. Try again.");
      head = Buffer.alloc(16);
      await file.read(head, 0, 16, 0);
      size = (await file.stat()).size;
      await file.close();
    } else {
      const res = await fetch(await signedUrl(m), { headers: { Range: "bytes=0-15" }, cache: "no-store" });
      if (!res.ok) throw bad("The file didn’t arrive. Try again.");
      head = Buffer.from(await res.arrayBuffer()).subarray(0, 16);
      size = Number(res.headers.get("content-range")?.split("/")[1] ?? NaN);
    }
    if (!mediaMatches(m.type, head)) throw bad("This file isn’t the type its name says. Export it again.");
    if (size !== m.size) throw bad("The file arrived incomplete. Try again.");
    await db.contentMedia.update({ where: { id }, data: { ready: true } });
  }
  return { id: m.id, type: m.type, name: m.name };
}

/** Where the browser can load a file from: a short-lived link, or the bytes in local development. */
export async function openMedia(id: string): Promise<{ url: string } | { bytes: Buffer; type: string }> {
  const m = await find(id);
  if (!m.ready) throw new CredentialError("File not found.", "NOT_FOUND");
  if (storageMode() === "local") return { bytes: await readFile(localPath(m.storage_key)), type: m.type };
  return { url: await signedUrl(m) };
}

/** Local development stand-in for the storage upload link. */
export async function saveLocal(actor: Pick<StaffUser, "id">, id: string, bytes: Buffer) {
  const m = await find(id);
  if (storageMode() !== "local" || m.ready || m.actor_id !== actor.id || bytes.length > MAX_BYTES) throw new CredentialError("File not found.", "NOT_FOUND");
  await mkdir(path.dirname(localPath(m.storage_key)), { recursive: true });
  await writeFile(localPath(m.storage_key), bytes);
}

/** Import only: store bytes under a known id. Safe to repeat. */
export async function importMedia(m: { id: string; type: string; name: string; bytes: Buffer }) {
  if (!mediaMatches(m.type, m.bytes.subarray(0, 16))) throw new Error(`${m.name} is not ${m.type}`);
  const key = `${m.id}.${TYPES[m.type].ext}`;
  if (storageMode() === "local") {
    await mkdir(path.dirname(localPath(key)), { recursive: true });
    await writeFile(localPath(key), m.bytes);
  } else {
    const { error } = await (await bucket()).upload(key, m.bytes, { contentType: m.type, upsert: true });
    if (error) throw error;
  }
  const data = { storage_key: key, type: m.type, name: m.name, size: m.bytes.length, ready: true };
  await db.contentMedia.upsert({ where: { id: m.id }, create: { id: m.id, ...data }, update: data });
}
