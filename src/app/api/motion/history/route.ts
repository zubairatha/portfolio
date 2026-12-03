import { getMotionHistory } from "@/lib/motion/service";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" };
export async function GET(request: Request) {
  if (new URL(request.url).search) return Response.json({ error: "History takes no query parameters" }, { status: 400, headers });
  try {
    const result = await getMotionHistory();
    return Response.json(result, { status: !result.wearable.data && !result.strength.data ? 503 : 200, headers });
  } catch { return Response.json({ error: "Motion is unavailable" }, { status: 503, headers }); }
}
