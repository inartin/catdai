import { AD_TRACKING_SOURCES } from "@/lib/ad-sources";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { getRequestVisitor, normalizeVisitorId } from "@/lib/visitor";

export async function recordAdCheckout({ request, attribution, user, provider, orderId }) {
  const source = attribution?.source;
  if (typeof source !== "string" || !Object.hasOwn(AD_TRACKING_SOURCES, source)
    || user.app_metadata?.catdai_is_admin === true) return;

  const visitor = getRequestVisitor(request);
  visitor.device_id ||= normalizeVisitorId(attribution.device_id);
  try {
    // The payment route supplies the authenticated payer and the saved order ID.
    const { error } = await supabaseAdmin.from("ad_source_events").insert({
      source,
      event_name: "checkout_order_created",
      user_id: user.id,
      device_id: visitor.device_id,
      session_id: normalizeVisitorId(attribution.session_id),
      visitor,
      path: `/payment/${provider}/checkout`,
      metadata: { order_id: orderId, provider, is_guest: Boolean(user.is_anonymous) },
    });
    if (error) throw error;
  } catch (error) {
    console.error("[ad-checkout] attribution write failed:", error.code || error.name || "unknown");
  }
}
