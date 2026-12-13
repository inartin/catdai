import { supabaseAdmin } from "@/lib/supabase-admin";

const PAID_STATUSES = ["paid", "partially_refunded"];
const CHECKOUT_LOOKUP_ID = "cadastru_delivery->metadata->>lookup_id";
const PAGE_SIZE = 1000;

async function readRows(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

async function readEvidence(buildQuery) {
  const rows = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const page = await readRows(buildQuery().order("id").range(from, from + PAGE_SIZE - 1));
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

function productionPaidOrders(columns) {
  return supabaseAdmin.from("maib_payment_orders")
    .select(columns).eq("environment", "production").in("status", PAID_STATUSES);
}

export async function loadPaidCadastruSearchIds(rows) {
  const searches = rows.filter(({ lookup_id }) => lookup_id);
  if (!searches.length) return new Set();

  const lookupIds = [...new Set(searches.map(({ lookup_id }) => lookup_id))];
  const since = new Date(Math.min(...searches.map(({ created_at }) => Date.parse(created_at)))).toISOString();
  const [orders, usages] = await Promise.all([
    readEvidence(() => productionPaidOrders(`id,user_id,paid_at,lookup_id:${CHECKOUT_LOOKUP_ID}`)
      .eq("product_key", "cadastru_lookup_single").in(CHECKOUT_LOOKUP_ID, lookupIds).gte("paid_at", since)),
    readEvidence(() => supabaseAdmin.from("user_feature_usage_events")
      .select("id,user_id,created_at,lookup_id:metadata->>lookup_id,maib_order_id:metadata->>maib_order_id")
      .eq("feature_key", "cadastru_lookup").eq("source", "paid_credit")
      .in("metadata->>lookup_id", lookupIds).gte("created_at", since)),
  ]);

  const evidence = [
    ...orders.map(({ paid_at, ...order }) => ({ ...order, paidAt: Date.parse(paid_at) })),
    ...usages.map(({ created_at, ...usage }) => ({ ...usage, paidAt: Date.parse(created_at) })),
  ];
  const paidOrderIds = new Set(orders.map(({ id }) => id));
  const fundingIds = [...new Set(usages.map(({ maib_order_id }) => maib_order_id)
    .filter((id) => id && !paidOrderIds.has(id)))];
  const possibleGuestIds = [...new Set(searches.filter((search) => search.user_id && evidence.some((item) =>
    item.lookup_id === search.lookup_id && item.user_id && item.user_id !== search.user_id
    && item.paidAt >= Date.parse(search.created_at))).map(({ user_id }) => user_id))];
  const [fundingOrders, guestClaims] = await Promise.all([
    fundingIds.length ? readEvidence(() => productionPaidOrders("id").in("id", fundingIds).not("paid_at", "is", null)) : [],
    possibleGuestIds.length ? readRows(supabaseAdmin.from("guest_checkout_accounts")
      .select("guest_user_id,claimed_user_id").in("guest_user_id", possibleGuestIds)) : [],
  ]);
  for (const { id } of fundingOrders) paidOrderIds.add(id);
  const accountByGuest = new Map(guestClaims.map((row) => [row.guest_user_id, row.claimed_user_id]));

  const paidIds = new Set();
  for (const search of searches) {
    const searchTime = Date.parse(search.created_at);
    const claimedUserId = accountByGuest.get(search.user_id);
    if (evidence.some((item) => item.lookup_id === search.lookup_id && item.paidAt >= searchTime
      && (!item.maib_order_id || paidOrderIds.has(item.maib_order_id))
      && (!search.user_id || (item.user_id && (item.user_id === search.user_id || item.user_id === claimedUserId))))) {
      paidIds.add(String(search.id));
    }
  }
  return paidIds;
}
