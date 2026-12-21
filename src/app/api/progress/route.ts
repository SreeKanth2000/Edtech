import { getDb } from "@/db";
import { getActor } from "@/lib/auth";
import { saveVideoProgress } from "@/lib/data/progress";

/**
 * Video progress from the lesson player: every ~20 s while playing, on pause,
 * and from navigator.sendBeacon when the page closes (so it is a plain POST
 * route, not a server action). Body: { lessonId, positionSec, ended }.
 */
export async function POST(req: Request) {
  // sendBeacon can't set headers, so accept text/plain JSON too; same-origin only.
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(req.url).origin) return new Response(null, { status: 403 });

  let body: { lessonId?: unknown; positionSec?: unknown; ended?: unknown };
  try {
    body = JSON.parse(await req.text());
  } catch {
    return new Response(null, { status: 400 });
  }
  if (typeof body.lessonId !== "string" || body.lessonId.length > 64) return new Response(null, { status: 400 });

  const result = await saveVideoProgress(getDb(), await getActor(), {
    lessonId: body.lessonId,
    positionSec: Number(body.positionSec),
    ended: body.ended === true,
  });
  const status = result === "ok" ? 204 : result === "forbidden" ? 403 : 400;
  return new Response(null, { status });
}
