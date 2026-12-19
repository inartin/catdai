import { resolveAccessTier } from "@/lib/access-tier";
import { validAuctionId } from "@/lib/auction-search";
import { rateLimit } from "@/lib/rate-limit";
import { shouldPersistRuntimeData } from "@/lib/runtime-persistence";
import { getStatisticsVisitor, shouldCollectStatistics, withStatisticsContext } from "@/lib/statistics-context";
import { supabaseAdmin } from "@/lib/supabase-admin";

const limiter = rateLimit({ interval: 60_000, limit: 60, namespace: "auction-detail-opens" });

async function handlePost(request) {
  if (request.headers.get("sec-fetch-site") === "cross-site") {
    return new Response(null, { status: 403 });
  }
  if (process.env.NODE_ENV === "development" || !shouldPersistRuntimeData() || !shouldCollectStatistics()) {
    return new Response(null, { status: 204 });
  }

  const visitor = getStatisticsVisitor();
  if (visitor?.device_type === "Bot") return new Response(null, { status: 204 });

  const ip = request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const limit = limiter.check(ip);
  if (!limit.allowed) {
    return new Response(null, { status: 429, headers: { "Retry-After": String(limit.retryAfter) } });
  }

  const { auctionId } = await request.json().catch(() => null) || {};
  if (!validAuctionId(auctionId)) return new Response(null, { status: 400 });

  const access = await resolveAccessTier(request);
  const userId = access.is_guest ? null : access.user_id;
  const deviceId = visitor?.device_id || null;
  if (!userId && !deviceId) return new Response(null, { status: 204 });

  const { error } = await supabaseAdmin.from("auction_detail_opens").insert({
    auction_id: auctionId,
    user_id: userId,
    device_id: deviceId,
  });
  if (error) {
    console.error("[auction-detail-opens] statistics insert failed:", error.message);
    return new Response(null, { status: 503 });
  }
  return new Response(null, { status: 204 });
}

export const POST = withStatisticsContext(handlePost);
