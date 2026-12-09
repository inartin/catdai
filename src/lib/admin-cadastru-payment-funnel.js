import { applyAdminPeriod } from "@/lib/admin-periods";
import { featureResultPath } from "@/lib/guest-checkout.mjs";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { normalizeVisitorId } from "@/lib/visitor";

const READ_SIZE = 1000;
const ORIGIN = "https://catdai.local";
const CADASTRU_RESULT_PATH = /^\/(?:ro\/|ru\/|en\/)?cadastru\/rezultat\/?$/;

function isCadastruResult(path) {
  const result = featureResultPath(path);
  if (!result) return false;
  const url = new URL(result, ORIGIN);
  return CADASTRU_RESULT_PATH.test(url.pathname) && !url.searchParams.has("share_slug");
}

function isCadastruCheckout(row) {
  if (!row.product_key || !row.path?.startsWith("/payment/")) return false;
  const checkout = new URL(row.path, ORIGIN);
  return checkout.searchParams.get("checkout_source") !== "pricing" && isCadastruResult(checkout.searchParams.get("return_to"));
}

function browserId(row) {
  return normalizeVisitorId(row.visitor?.device_id) || normalizeVisitorId(row.device_id);
}

function visitorIdentity(users, eventGroups) {
  const accountByBrowser = new Map();
  for (const rows of eventGroups) {
    for (const row of rows) {
      if (!row.user_id || row.visitor?.device_type === "Bot") continue;
      const browser = browserId(row);
      if (!browser) continue;
      if (!accountByBrowser.has(browser)) accountByBrowser.set(browser, row.user_id);
      else if (accountByBrowser.get(browser) !== row.user_id) accountByBrowser.set(browser, null);
    }
  }

  return (row) => {
    if (row.visitor?.device_type === "Bot") return null;
    const browser = browserId(row);
    const account = row.user_id || accountByBrowser.get(browser);
    if (account) return users.get(account)?.app_metadata?.catdai_is_admin === true ? null : `account:${account}`;
    // An open can be counted even when there is no ID for a unique visitor.
    return browser ? `browser:${browser}` : undefined;
  };
}

function summarizeCheckoutOpens(events, users) {
  const identity = visitorIdentity(users, [events]);
  const visitors = new Set();
  let total = 0;
  for (const row of events) {
    if (row.event_type !== "checkout_page_opened") continue;
    const visitor = identity(row);
    if (visitor === null) continue;
    total++;
    if (visitor) visitors.add(visitor);
  }
  return { total, uniqueVisitors: visitors.size };
}

function summarizeFunnel(searches, checkoutEvents, payments, users) {
  const identity = visitorIdentity(users, [searches, checkoutEvents]);
  // Event reads are chronological. Retain each visitor's first qualifying step.
  const searched = new Map();
  for (const row of searches) {
    const visitor = identity(row);
    if (visitor && !searched.has(visitor)) searched.set(visitor, Date.parse(row.created_at));
  }
  const checkoutStarted = new Map();
  const proceededToPayment = new Set();
  for (const row of checkoutEvents) {
    const visitor = identity(row);
    if (!searched.has(visitor)) continue;
    const at = Date.parse(row.created_at);
    if (at < searched.get(visitor)) continue;
    if (row.event_type === "checkout_page_opened" && !checkoutStarted.has(visitor) && isCadastruCheckout(row)) {
      checkoutStarted.set(visitor, at);
    }
    if (row.event_type === "maib_continue_clicked" && checkoutStarted.has(visitor) && isCadastruCheckout(row)) {
      proceededToPayment.add(visitor);
    }
  }
  const purchased = new Set();
  for (const row of payments) {
    const visitor = identity(row);
    if (checkoutStarted.has(visitor) && Date.parse(row.paid_at) >= checkoutStarted.get(visitor)) purchased.add(visitor);
  }

  return { searched: searched.size, checkoutStarted: checkoutStarted.size, proceededToPayment: proceededToPayment.size, purchased: purchased.size };
}

async function readEvents(range, buildQuery) {
  const rows = [];
  for (let from = 0; ; from += READ_SIZE) {
    const { data, error } = await applyAdminPeriod(buildQuery(), "created_at", range)
      .order("created_at").order("id").range(from, from + READ_SIZE - 1);
    if (error || !data) throw new Error(error?.message || "Missing funnel events");
    rows.push(...data);
    if (data.length < READ_SIZE) return rows;
  }
}

export async function loadPaymentCheckoutStats(range, payments, users) {
  const searches = readEvents(range, () => supabaseAdmin.from("cadastru_search_events")
    .select("id,user_id,visitor,created_at")
    .is("duplicate_of", null)
    .or("result_cadastru.eq.true,result_type.in.(full_data,apartment_only,land_only,address_only)"));
  const checkoutEvents = readEvents(range, () => supabaseAdmin.from("payment_checkout_events")
    .select("id,user_id,visitor,device_id,created_at,event_type,product_key,path")
    .in("event_type", ["checkout_page_opened", "maib_continue_clicked", "checkout_order_created"]));

  const [checkoutOpens, cadastruFunnel] = await Promise.all([
    checkoutEvents.then((events) => summarizeCheckoutOpens(events, users)).catch((error) => {
      console.error("[admin-payments] Checkout opens:", error.message);
      return null;
    }),
    Promise.all([searches, checkoutEvents]).then(([searchRows, checkoutRows]) => {
      return summarizeFunnel(searchRows, checkoutRows, payments, users);
    }).catch((error) => {
      console.error("[admin-payments] Cadastru funnel:", error.message);
      return null;
    }),
  ]);
  return { checkoutOpens, cadastruFunnel };
}
