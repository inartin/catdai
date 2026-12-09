import { cadastruExampleClickSources, cadastruExamples } from "@/lib/cadastru-example";
import { rateLimit } from "@/lib/rate-limit";
import { shouldPersistRuntimeData } from "@/lib/runtime-persistence";
import { shouldCollectStatistics, withStatisticsContext } from "@/lib/statistics-context";
import { supabaseAdmin } from "@/lib/supabase-admin";

const limiter = rateLimit({ interval: 60_000, limit: 60, namespace: "cadastru-example-clicks" });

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

  const { sourcePath, exampleType } = await request.json().catch(() => null) || {};
  if (typeof sourcePath !== "string" || !Object.hasOwn(cadastruExampleClickSources, sourcePath) ||
      typeof exampleType !== "string" || !Object.hasOwn(cadastruExamples, exampleType)) {
    return new Response(null, { status: 400 });
  }

  const { error } = await supabaseAdmin.from("cadastru_example_clicks").insert({
    source_path: sourcePath,
    example_type: exampleType,
  });
  if (error) {
    console.error("[cadastru/example-clicks] statistics insert failed:", error.message);
    return new Response(null, { status: 503 });
  }
  return new Response(null, { status: 204 });
}

export const POST = withStatisticsContext(handlePost);
