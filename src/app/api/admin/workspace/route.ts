import { NextResponse } from "next/server";
import { Permission } from "@/src/lib/permissions";
import { adminHandler, readJson } from "@/src/modules/credentials/api";
import { CredentialError } from "@/src/modules/credentials/errors";
import { markRead, setMuted } from "@/src/modules/workspace/notices";
import { runPayment } from "@/src/modules/workspace/payments";
import { runProduction } from "@/src/modules/workspace/production";
import { actOnWork, addComment, setDetails } from "@/src/modules/workspace/work";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * One action by one signed-in person. Every staff role can reach this; each
 * module then checks the record itself, because who may act comes from the
 * record (its speaker, its editor, its owner) and not only from a role.
 */
export const POST = adminHandler(Permission.ContentView, { mutating: true }, async (req, _ctx, actor) => {
  const body = await readJson(req);
  const op = String(body.op ?? "");
  let message = "Saved.";
  let extra: object = {};
  if (op.startsWith("case.")) await runPayment(actor, body);
  else if (op === "work.move") await actOnWork(actor, body as never);
  else if (op === "work.comment") await addComment(actor, body as never);
  else if (op === "work.details") await setDetails(actor, body as never);
  else if (op === "notice.read") await markRead(actor.id, typeof body.id === "string" ? body.id : null);
  else if (op === "notice.mute") await setMuted(actor.id, Array.isArray(body.kinds) ? body.kinds.map(String) : []);
  else if (/^(footage|final|retake|take|shoot|request|speaker)/.test(op)) {
    const { message: said, ...rest } = await runProduction(actor, body);
    [message, extra] = [said, rest];
  } else throw new CredentialError("Unknown action.");
  return NextResponse.json({ ok: true, message, ...extra });
});
