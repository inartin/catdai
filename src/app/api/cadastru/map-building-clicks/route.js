import { rateLimit } from "@/lib/rate-limit";
import { shouldPersistRuntimeData } from "@/lib/runtime-persistence";
import { shouldCollectStatistics, withStatisticsContext } from "@/lib/statistics-context";
import { supabaseAdmin } from "@/lib/supabase-admin";

const limiter = rateLimit({ interval: 60_000, limit: 60, namespace: "cadastru-map-building-clicks" });

async function handlePost(request) {
  if (request.headers.get("sec-fetch-site") === "cross-site") {
    return new Response(null, { status: 403 });
  }
  if (process.env.NODE_ENV === "development" || !shouldPersistRuntimeData() || !shouldCollectStatistics()) {
    return new Response(null, { status: 204 });
  }

  const ip = request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const limit = limiter.check(ip);
  if (!limit.allowed) {
    return new Response(null, { status: 429, headers: { "Retry-After": String(limit.retryAfter) } });
  }

  const { error } = await supabaseAdmin.from("cadastru_map_building_clicks").insert({ created_at: new Date().toISOString() });
  if (error) {
    console.error("[cadastru/map-building-clicks] statistics insert failed:", error.message);
    return new Response(null, { status: 503 });
  }
  return new Response(null, { status: 204 });
}

export const POST = withStatisticsContext(handlePost);
