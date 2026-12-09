import { supabaseAdmin } from "@/lib/supabase-admin";
import { AD_TRACKING_SOURCES } from "@/lib/ad-sources";
import { fetchVisitorHistory } from "@/lib/admin-visitor-history";
import { normalizeVisitorId } from "@/lib/visitor";

export { AD_TRACKING_SOURCES };

const PAGE = 1000;
const DEFAULT_JOURNEY_LIMIT = 50;
const MAX_JOURNEY_LIMIT = 100;
const LANDING_EVENT_NAMES = new Set(["source_landing_visit"]);
const PAID_PAYMENT_STATUSES = new Set(["paid", "partially_refunded"]);
const UNAVAILABLE_PURCHASES = { available: false, byJourney: new Map(), buyerIds: new Set(), paidOrders: 0 };

async function fetchAllRows(buildQuery) {
  let all = [];
  let from = 0;
  while (true) {
    const { data, error } = await buildQuery().range(from, from + PAGE - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    all = all.concat(data);
    if (data.length < PAGE) break;
    from += PAGE;
  }
  return all;
}

function userDisplayName(user) {
  const meta = user?.user_metadata || {};
  const composed = [meta.first_name, meta.last_name].filter(Boolean).join(" ").trim();

  return (
    meta.full_name ||
    meta.name ||
    meta.display_name ||
    composed ||
    user?.email ||
    user?.phone ||
    user?.id ||
    "Unknown"
  );
}

async function fetchUsersById(userIds) {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) return new Map();

  const users = new Map();
  let page = 1;

  while (true) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) {
      console.error("Failed to list users for ad tracking:", error.message);
      throw error;
    }

    const chunk = data?.users || [];
    for (const user of chunk) {
      if (uniqueIds.includes(user.id)) {
        users.set(user.id, {
          id: user.id,
          name: user.is_anonymous ? "Guest" : userDisplayName(user),
          email: user.email || null,
          isGuest: Boolean(user.is_anonymous),
        });
      }
    }

    if (users.size >= uniqueIds.length || chunk.length < 1000) break;
    page += 1;
  }

  return users;
}

function parseTime(value) {
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : null;
}

async function fetchPaidOrders(column, ids) {
  const rows = [];
  for (let i = 0; i < ids.length; i += 200) {
    const chunk = ids.slice(i, i + 200);
    const orders = await fetchAllRows(() => supabaseAdmin
      .from("reporting_payment_orders")
      .select("id, provider, user_id, product_key, status, paid_at, created_at, amount_minor, currency_code")
      .in(column, chunk)
      .in("status", Array.from(PAID_PAYMENT_STATUSES))
      .order("paid_at", { ascending: false }).order("id").order("provider"));
    rows.push(...orders);
  }

  return rows;
}

async function fetchAdPurchases(journeys) {
  const userIds = [...new Set(journeys.map((journey) => journey.userId).filter(Boolean))];
  const checkoutOrdersByJourney = new Map();
  const checkoutOrderIds = new Set();
  for (const journey of journeys) {
    const keys = new Set();
    for (const event of journey.events) {
      if (event.event_name !== "checkout_order_created") continue;
      const orderId = normalizeVisitorId(event.metadata?.order_id);
      const provider = event.metadata?.provider;
      if (!orderId || !["maib", "paddle"].includes(provider)) continue;
      checkoutOrderIds.add(orderId);
      keys.add(`${provider}:${orderId}`);
    }
    if (keys.size) checkoutOrdersByJourney.set(journey.key, keys);
  }

  let accountOrders, checkoutOrders;
  try {
    [accountOrders, checkoutOrders] = await Promise.all([
      fetchPaidOrders("user_id", userIds),
      fetchPaidOrders("id", [...checkoutOrderIds]),
    ]);
  } catch (error) {
    if (error.code === "42P01") return UNAVAILABLE_PURCHASES;
    throw error;
  }

  const ordersByKey = new Map(checkoutOrders.map((order) => [`${order.provider}:${order.id}`, order]));
  const ordersByUser = new Map();
  for (const order of accountOrders) {
    const userId = order.user_id;
    if (!ordersByUser.has(userId)) ordersByUser.set(userId, []);
    ordersByUser.get(userId).push(order);
  }

  const byJourney = new Map();
  const buyerIds = new Set();
  const paidOrderKeys = new Set();
  for (const journey of journeys) {
    const matched = new Map();
    const firstSeen = parseTime(journey.firstSeenAt);
    // A later sign-in can attach an account to an earlier anonymous entry.
    for (const order of ordersByUser.get(journey.userId) || []) {
      const paidTime = parseTime(order.paid_at || order.created_at);
      if (firstSeen != null && paidTime != null && paidTime >= firstSeen) {
        matched.set(`${order.provider}:${order.id}`, order);
      }
    }
    // A saved order reference still matches when a guest purchase moves to a registered account.
    for (const key of checkoutOrdersByJourney.get(journey.key) || []) {
      if (ordersByKey.has(key)) matched.set(key, ordersByKey.get(key));
    }
    if (!matched.size) continue;
    for (const [key, order] of matched) {
      paidOrderKeys.add(key);
      if (order.user_id) buyerIds.add(order.user_id);
    }
    const purchases = [...matched.values()].map((order) => ({
      id: order.id,
      provider: order.provider,
      productKey: order.product_key,
      paidAt: order.paid_at || order.created_at,
      amountMinor: order.amount_minor,
      currencyCode: order.currency_code,
    }));
    byJourney.set(journey.key, purchases.sort((a, b) => parseTime(b.paidAt) - parseTime(a.paidAt)));
  }

  return { available: true, byJourney, buyerIds, paidOrders: paidOrderKeys.size };
}

function groupAdJourneys(events, usersById = new Map()) {
  const groups = new Map();

  for (const event of events) {
    const key = event.session_id || event.device_id || `event:${event.created_at}`;
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        sessionId: event.session_id || null,
        deviceId: event.device_id || null,
        visitor: event.visitor || null,
        userId: null,
        user: null,
        userIds: new Set(),
        firstSeenAt: event.created_at,
        lastSeenAt: event.created_at,
        eventCount: 0,
        events: [],
      });
    }

    const group = groups.get(key);
    group.eventCount += 1;
    group.events.push(event);

    if (event.user_id) group.userIds.add(event.user_id);

    if (Date.parse(event.created_at) < Date.parse(group.firstSeenAt)) {
      group.firstSeenAt = event.created_at;
    }
    if (Date.parse(event.created_at) > Date.parse(group.lastSeenAt)) {
      group.lastSeenAt = event.created_at;
    }
  }

  return Array.from(groups.values())
    .map((group) => {
      const { userIds, ...journey } = group;
      const userId = userIds.size === 1 ? [...userIds][0] : null;
      const user = userId ? usersById.get(userId) || { id: userId, name: userId, email: null } : null;
      return {
        ...journey,
        userId,
        user,
        events: group.events.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)),
      };
    })
    .sort((a, b) => Date.parse(b.lastSeenAt) - Date.parse(a.lastSeenAt));
}

function normalizePagination({ journeyLimit, journeyOffset } = {}) {
  const parsedLimit = Number(journeyLimit);
  const parsedOffset = Number(journeyOffset);

  return {
    limit: Number.isFinite(parsedLimit)
      ? Math.min(Math.max(Math.trunc(parsedLimit), 1), MAX_JOURNEY_LIMIT)
      : DEFAULT_JOURNEY_LIMIT,
    offset: Number.isFinite(parsedOffset) ? Math.max(Math.trunc(parsedOffset), 0) : 0,
  };
}

function buildAdEventsQuery(source, since) {
  let query = supabaseAdmin
    .from("ad_source_events")
    .select("event_name, user_id, visitor, device_id, session_id, path, referrer, metadata, created_at")
    .eq("source", source);

  if (since) query = query.gte("created_at", since);

  return query.order("created_at", { ascending: false }).order("id", { ascending: false });
}

export async function fetchAdSourceStats({ source = "zdg", ...options } = {}) {
  const sourceConfig = AD_TRACKING_SOURCES[source];
  if (!sourceConfig) {
    return { available: false, error: "Unknown ad source.", events: [] };
  }

  const { limit, offset } = normalizePagination(options);
  const since = options.since || null;

  let events;
  try {
    events = await fetchAllRows(() => buildAdEventsQuery(source, since));
  } catch (error) {
    if (error.code === "42P01") {
      return { available: false, error: "ad_source_events table is missing.", events: [] };
    }
    console.error(`Failed to load ${sourceConfig.label} ad events:`, error.message);
    return { available: false, error: `Failed to load ${sourceConfig.label} ad events.`, events: [] };
  }

  let usersById;
  try {
    usersById = await fetchUsersById(events.map((event) => event.user_id));
  } catch {
    return { available: false, error: "Failed to load tracked user identities.", events: [] };
  }
  const allJourneys = groupAdJourneys(events, usersById);
  let purchaseStats = UNAVAILABLE_PURCHASES;
  try {
    purchaseStats = await fetchAdPurchases(allJourneys);
  } catch (error) {
    console.error(`Failed to load ${sourceConfig.label} ad purchases:`, error.message);
  }
  const uniqueSessions = new Set(events.map((event) => event.session_id).filter(Boolean));
  const uniqueDevices = new Set(events.map((event) => event.device_id).filter(Boolean));
  const identifiedUsers = new Set(events.map((event) => event.user_id)
    .filter((id) => id && usersById.get(id) && !usersById.get(id).isGuest));
  const countsByEvent = events.reduce((acc, event) => {
    acc[event.event_name] = (acc[event.event_name] || 0) + 1;
    return acc;
  }, {});
  const journeys = allJourneys.slice(offset, offset + limit).map((journey) => {
    const landingPaths = new Set(journey.events.filter((event) => LANDING_EVENT_NAMES.has(event.event_name)).map((event) => event.path));
    const visibleEvents = journey.events.filter((event) => event.event_name !== "page_view" || !landingPaths.has(event.path));
    const purchases = purchaseStats.byJourney.get(journey.key) || [];
    return {
      ...journey,
      events: visibleEvents,
      eventCount: visibleEvents.length,
      purchased: purchases.length > 0,
      purchases,
      purchaseCount: purchases.length,
    };
  });

  return {
    available: true,
    source,
    sourceLabel: sourceConfig.label,
    entryPath: sourceConfig.entryPath,
    totalEvents: events.length,
    uniqueSessions: uniqueSessions.size,
    uniqueDevices: uniqueDevices.size,
    identifiedUsers: identifiedUsers.size,
    purchasedUsers: purchaseStats.buyerIds.size,
    paidOrders: purchaseStats.paidOrders,
    purchaseTrackingAvailable: purchaseStats.available,
    countsByEvent,
    recentEvents: events.slice(0, limit),
    journeys,
    journeyLimit: limit,
    journeyOffset: offset,
    totalJourneys: allJourneys.length,
    hasMoreJourneys: offset + journeys.length < allJourneys.length,
  };
}

export async function fetchAdJourneyActivity({ source, sessionId, deviceId, since }) {
  const entries = await fetchAllRows(() => {
    let query = supabaseAdmin.from("ad_source_events")
      .select("user_id, device_id, visitor, created_at").eq("source", source);
    query = sessionId ? query.eq("session_id", sessionId) : query.eq("device_id", deviceId);
    if (since) query = query.gte("created_at", since);
    return query.order("created_at", { ascending: true }).order("id");
  });
  if (!entries.length) return [];
  const devices = [...new Set(entries.map((event) => normalizeVisitorId(event.visitor?.device_id)
    || normalizeVisitorId(event.device_id)).filter(Boolean))];
  const userIds = [...new Set(entries.map((event) => event.user_id).filter(Boolean))];
  // Several accounts in one tab cannot establish a single attributed account.
  return fetchVisitorHistory({
    deviceId: devices.length === 1 ? devices[0] : null,
    userIds: userIds.length === 1 ? userIds : [],
    since: entries[0].created_at,
    includeAdEvents: false,
  });
}

export async function fetchAdPurchaseSummary() {
  let events;
  try {
    events = await fetchAllRows(() =>
      supabaseAdmin
        .from("ad_source_events")
        .select("source, event_name, metadata, user_id, session_id, device_id, created_at")
        .in("source", Object.keys(AD_TRACKING_SOURCES))
        .order("created_at", { ascending: false }).order("id", { ascending: false })
    );
  } catch (error) {
    if (error.code === "42P01") {
      return { available: false, totalPurchasedUsers: 0, paidOrders: 0, bySource: {} };
    }
    throw error;
  }

  const purchasedUserIds = new Set();
  const bySource = {};
  let paidOrders = 0;

  for (const source of Object.keys(AD_TRACKING_SOURCES)) {
    const sourceEvents = events.filter((event) => event.source === source);
    const sourcePurchases = await fetchAdPurchases(groupAdJourneys(sourceEvents));

    bySource[source] = {
      purchasedUsers: sourcePurchases.buyerIds.size,
      paidOrders: sourcePurchases.paidOrders,
      available: sourcePurchases.available,
    };
    paidOrders += sourcePurchases.paidOrders;

    for (const userId of sourcePurchases.buyerIds) {
      purchasedUserIds.add(userId);
    }
  }

  return {
    available: Object.values(bySource).every((item) => item.available),
    totalPurchasedUsers: purchasedUserIds.size,
    paidOrders,
    bySource,
  };
}

export async function fetchZdgAdStats(options = {}) {
  return fetchAdSourceStats({ source: "zdg", ...options });
}
