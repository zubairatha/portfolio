import { revalidateTag } from "next/cache";
import { authorizeMotion } from "@/lib/motion/auth";
import { SOURCE_TAGS } from "@/lib/motion/cache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };

/** Owner-only cache invalidation. This never triggers either ingestion pipeline. */
export async function POST(request: Request) {
  const authorization = authorizeMotion(request.headers.get("authorization"));
  if (authorization !== "authorized") return Response.json({ error: authorization === "unconfigured" ? "Motion is not configured" : "Unauthorized" },
    { status: authorization === "unconfigured" ? 503 : 401, headers });
  const source = new URL(request.url).searchParams.get("source");
  if (source !== "wearable" && source !== "strength") return Response.json({ error: "Choose source=wearable or source=strength" }, { status: 400, headers });
  revalidateTag(SOURCE_TAGS[source]);
  return Response.json({ revalidated: source }, { headers });
}
