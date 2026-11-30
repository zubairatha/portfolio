import { authorizeMotion } from "@/lib/motion/auth";
import { invalidateSource } from "@/lib/motion/cache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };

/** Owner-only cache invalidation. This never triggers either ingestion pipeline. */
export async function POST(request: Request) {
  const authorization = authorizeMotion(request.headers.get("authorization"));
  if (authorization !== "authorized") return Response.json({ error: "Unauthorized" }, { status: authorization === "unconfigured" ? 503 : 401, headers });
  const source = new URL(request.url).searchParams.get("source");
  if (source !== "wearable" && source !== "strength") return Response.json({ error: "Choose source=wearable or source=strength" }, { status: 400, headers });
  try { await invalidateSource(source); }
  catch { return Response.json({ error: "Cache invalidation unavailable" }, { status: 503, headers }); }
  return Response.json({ revalidated: source }, { headers });
}
