import { NextResponse } from "next/server";
import { lookupExplorerBuilding, parseExplorerPoint } from "@/lib/cadastru-building-explorer";
import { rateLimit } from "@/lib/rate-limit";

const limiter = rateLimit({ interval: 60_000, limit: 30, namespace: "cadastru-building-explorer" });
const noStore = { "Cache-Control": "no-store" };

export async function POST(request) {
  const ip = request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const limit = limiter.check(ip);
  if (!limit.allowed) {
    return NextResponse.json({ error: "rate_limited" }, {
      status: 429, headers: { ...noStore, "Retry-After": String(limit.retryAfter) },
    });
  }

  const point = parseExplorerPoint(await request.json().catch(() => null));
  if (!point) return NextResponse.json({ error: "invalid_point" }, { status: 400, headers: noStore });
  try {
    return NextResponse.json(await lookupExplorerBuilding(point), { headers: noStore });
  } catch {
    return NextResponse.json({ error: "explorer_unavailable" }, { status: 503, headers: noStore });
  }
}
