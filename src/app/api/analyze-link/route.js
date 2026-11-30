import { withStatisticsContext } from "@/lib/statistics-context";
import { NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { resolveAccessTier } from "@/lib/access-tier";
import { resolveListingAnalysis } from "@/lib/listing-analysis";
import { logListingLinkAnalysisEvent } from "@/lib/listing-link-analysis-events";
import { build999ListingUrl, extractListingIdFromUrl } from "@/lib/parse-999-listing";

const limiter = rateLimit({ interval: 60_000, limit: 15 });

function getClientIp(request) {
  const cfIp = request.headers.get("cf-connecting-ip");
  if (cfIp) return cfIp.trim();
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip") || "unknown";
}

async function handlePost(request) {
  const ip = getClientIp(request);
  const { allowed, retryAfter } = limiter.check(ip);
  if (!allowed) {
    return NextResponse.json(
      { error: "rate_limited" },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
  }

  let userId = null;
  try {
    const access = await resolveAccessTier(request);
    userId = access.user_id || null;
  } catch {
    // ignore
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_url" }, { status: 400 });
  }

  const externalId = extractListingIdFromUrl(body?.url);
  if (!externalId) {
    return NextResponse.json({ error: "invalid_url" }, { status: 400 });
  }

  const listingUrl = build999ListingUrl(externalId, "ro");
  const logEvent = (event) =>
    logListingLinkAnalysisEvent(request, { externalId, listingUrl, ...event });

  const { parsed, payload, error, status } = await resolveListingAnalysis(externalId, {
    userId,
    refreshIncomplete: true,
  });
  if (error) {
    await logEvent({ status: error, parsed });
    return NextResponse.json({ error }, { status });
  }

  await logEvent({ status: "success", parsed, params: payload.params });
  return NextResponse.json(payload);
}

export const POST = withStatisticsContext(handlePost);
