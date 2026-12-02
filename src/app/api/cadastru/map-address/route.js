import { NextResponse } from "next/server";
import { addressMapFocus, mapAddressInput } from "@/lib/cadastru-explorer-address";
import { rateLimit } from "@/lib/rate-limit";

const limiter = rateLimit({ interval: 60_000, limit: 45, namespace: "cadastru-map-address" });

export async function GET(request) {
  const input = mapAddressInput(new URL(request.url).searchParams);
  if (!input) return NextResponse.json(null, { status: 400 });
  const ip = request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const limit = limiter.check(ip);
  if (!limit.allowed) {
    return NextResponse.json(null, { status: 429, headers: { "Retry-After": String(limit.retryAfter) } });
  }
  try {
    const location = await addressMapFocus(input);
    return NextResponse.json(location, { headers: { "Cache-Control": location ? "public, max-age=900" : "public, max-age=60" } });
  } catch {
    return NextResponse.json(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
