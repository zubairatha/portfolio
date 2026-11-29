import { authorizeMotion } from "@/lib/motion/auth";
import { parseRange } from "@/lib/motion/range";
import { getMotionSnapshot } from "@/lib/motion/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;
const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow", "Vary": "Authorization" };

export async function GET(request: Request) {
  const authorization = authorizeMotion(request.headers.get("authorization"));
  if (authorization !== "authorized") return Response.json({ error: authorization === "unconfigured" ? "Motion is not configured" : "Unauthorized" },
    { status: authorization === "unconfigured" ? 503 : 401, headers });
  let range;
  try { range = parseRange(new URL(request.url).searchParams); }
  catch { return Response.json({ error: "Use start and endExclusive dates spanning 1–366 days, ending no later than tomorrow in America/Detroit" }, { status: 400, headers }); }
  try {
    const snapshot = await getMotionSnapshot(range);
    return Response.json(snapshot, { status: snapshot.wearable.status === "unavailable" && snapshot.strength.status === "unavailable" ? 503 : 200, headers });
  } catch {
    // Do not expose database errors, URLs, queries, provider payloads or credentials.
    return Response.json({ error: "Motion is unavailable" }, { status: 503, headers });
  }
}
