import { adminPeriod, applyAdminPeriod, chisinauDateKey } from "@/lib/admin-periods";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { requireAdminApiAuth } from "@/lib/admin-auth";
import { NextResponse } from "next/server";
import { loadAdminCadastruSearchRows } from "@/lib/admin-cadastru-search-rows";
import { countCadastruSuggestionRecoveries } from "@/lib/admin-cadastru-suggestion-activity";
import { loadGuestVisitors } from "@/lib/admin-guest-visitors";

const PAGE = 1000;
const CACHE_TTL_MS = 5 * 60 * 1000;
let cache = { data: null, ts: 0 };

const PERIODS = {
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
};
const DASHBOARD_PERIODS = {
  day: { label: "Today" },
  week: { label: "Last week" },
  month: { label: "This month" },
  previous_month: { label: "Previous month" },
  all: { label: "All time" },
};
const MARKET_TRENDS_PERIOD_DAYS = {
  day: 1,
  week: 7,
};

async function fetchAllRows(buildQuery) {
  let all = [];
  let from = 0;
  while (true) {
    const { data, error } = await buildQuery().range(from, from + PAGE - 1);
    if (error || !data || data.length === 0) break;
    all = all.concat(data);
    if (data.length < PAGE) break;
    from += PAGE;
  }
  return all;
}

function getMarketTrendsPeriodStart(period, range) {
  if (period === "month" || period === "previous_month") return chisinauDateKey(range.since);
  const days = MARKET_TRENDS_PERIOD_DAYS[period];
  if (!days) return null;

  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Chisinau",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = Object.fromEntries(
    formatter
      .formatToParts(new Date())
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value])
  );
  const start = new Date(Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day)
  ));
  start.setUTCDate(start.getUTCDate() - (days - 1));
  return start.toISOString().slice(0, 10);
}

async function listAllUsers() {
  let users = [];
  let page = 1;
  while (true) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: PAGE });
    if (error) throw new Error(`Failed to list users: ${error.message}`);
    if (!data?.users) throw new Error("Missing user list");
    users = users.concat(data.users);
    if (data.users.length < PAGE) break;
    page++;
  }
  return users;
}

async function fetchActiveUserStats(range) {
  const { data, error } = await supabaseAdmin.rpc("admin_active_user_stats", { p_since: range.since, ...(range.until ? { p_until: range.until } : {}) });
  if (error) throw new Error(`Active users query failed: ${error.message}`);
  const row = data?.[0];
  if (!row) throw new Error("Missing active user statistics");
  return {
    activeUsers: Number(row.active_users),
    newUsers: Number(row.new_registered_users),
    oldUsers: Number(row.old_registered_users),
  };
}

async function fetchCadastruEventCount(table, range) {
  try {
    const { count, error } = await applyAdminPeriod(
      supabaseAdmin.from(table).select("id", { count: "exact", head: true }),
      "created_at",
      range
    );
    if (error) throw error;
    return count;
  } catch (error) {
    console.error(`Failed to count ${table}:`, error.message);
    return null;
  }
}

async function fetchCadastruExampleClickStats({ since, until }) {
  try {
    const { data, error } = await supabaseAdmin.rpc("admin_cadastru_example_click_stats", {
      p_since: since,
      p_until: until,
    });
    if (error) throw error;
    const bySource = data.map(({ source_path, click_count }) => ({ sourcePath: source_path, count: Number(click_count) }));
    return { total: bySource.reduce((sum, { count }) => sum + count, 0), bySource };
  } catch (error) {
    console.error("Failed to load cadastral example clicks:", error.message);
    return null;
  }
}

async function fetchAuctionDetailOpenStats({ since, until }) {
  try {
    const { data, error } = await supabaseAdmin.rpc("admin_auction_detail_open_stats", {
      p_since: since,
      p_until: until,
    });
    if (error) throw error;
    const row = data?.[0];
    if (!row) throw new Error("Missing auction detail open statistics");
    return { uniqueOpens: Number(row.unique_opens), uniqueVisitors: Number(row.unique_visitors) };
  } catch (error) {
    console.error("Failed to load auction detail opens:", error.message);
    return null;
  }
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

function buildUserNameMap(users) {
  return new Map((users || []).map((user) => [user.id, userDisplayName(user)]));
}

async function fetchTelegramAlerts(range) {
  return fetchAllRows(() =>
    applyAdminPeriod(
      supabaseAdmin
        .from("user_listing_alerts")
        .select(
          "id, user_id, visitor, label, is_active, website_enabled, telegram_chat_id, base_filters, alert_filters, created_at, last_notified_at"
        )
        .eq("telegram_enabled", true)
        .eq("collect_statistics", true),
      "created_at",
      range
    ).order("created_at", { ascending: false })
  );
}

function isMissingEstimateTypeError(error) {
  const code = String(error?.code || "");
  const message = String(error?.message || "");
  return (code === "PGRST204" || code === "42703") && message.includes("estimate_type");
}

async function fetchEstimationCounts(range) {
  const totalRes = await applyAdminPeriod(
    supabaseAdmin
      .from("estimate_log")
      .select("*", { count: "exact", head: true }),
    "created_at",
    range
  );

  if (totalRes.error) {
    throw new Error(`estimate_log total query failed: ${totalRes.error.message}`);
  }

  const total = totalRes.count || 0;
  const rentRes = await applyAdminPeriod(
    supabaseAdmin
      .from("estimate_log")
      .select("*", { count: "exact", head: true })
      .eq("estimate_type", "rent"),
    "created_at",
    range
  );

  if (rentRes.error) {
    if (isMissingEstimateTypeError(rentRes.error)) {
      return { total, sale: total, rent: 0 };
    }
    throw new Error(`estimate_log rent query failed: ${rentRes.error.message}`);
  }

  const rent = rentRes.count || 0;
  return {
    total,
    sale: Math.max(total - rent, 0),
    rent,
  };
}

function buildPdfStats(rows, cutoffs) {
  const recent = rows.slice(0, 50);
  return {
    total: rows.length,
    registered: rows.filter((row) => row.user_id).length,
    anonymous: rows.filter((row) => !row.user_id).length,
    withCadastral: rows.filter((row) => row.included_cadastral).length,
    periods: Object.fromEntries(
      Object.entries(cutoffs).map(([period, cutoff]) => [
        period,
        rows.filter((row) => row.created_at && row.created_at >= cutoff).length,
      ])
    ),
    recent,
  };
}

function isMissingCadastruColumnError(error) {
  const code = String(error?.code || "");
  const message = String(error?.message || "");
  return (code === "PGRST204" || code === "42703") && (
    message.includes("search_address") ||
    message.includes("district") ||
    message.includes("cadastral_number") ||
    message.includes("result_type") ||
    message.includes("lookup_source") ||
    message.includes("lookup_id") ||
    message.includes("valuation_clicked_at") ||
    message.includes("valuation_completed_at")
  );
}

async function fetchCadastruRows(columns, defaults = {}, range) {
  const buildTypedQuery = (columns) => () =>
    applyAdminPeriod(
      supabaseAdmin
        .from("cadastru_search_events")
        .select(columns).is("duplicate_of", null),
      "created_at",
      range
    ).order("created_at", { ascending: false });

  const firstPage = await buildTypedQuery(columns)().range(0, PAGE - 1);
  if (!firstPage.error) {
    const rows = (!firstPage.data || firstPage.data.length < PAGE)
      ? firstPage.data || []
      : await fetchAllRows(buildTypedQuery(columns));
    return { rows: rows.map((row) => ({ ...defaults, ...row })) };
  }

  return { error: firstPage.error };
}

async function fetchCadastruSearchEvents(range) {
  const columnAttempts = [
    {
      columns: "id, search_type, user_id, visitor, district, cadastral_number, search_address, search_request, result_type, lookup_source, lookup_id, result_cadastru, result_nearby, result_transport, result_map, valuation_clicked_at, valuation_completed_at, created_at",
      defaults: {},
    },
    {
      columns: "id, search_type, user_id, visitor, district, cadastral_number, search_address, search_request, result_type, lookup_source, lookup_id, valuation_clicked_at, valuation_completed_at, created_at",
      defaults: {},
    },
    {
      columns: "id, search_type, user_id, visitor, district, cadastral_number, search_address, result_type, lookup_source, lookup_id, valuation_clicked_at, valuation_completed_at, created_at",
      defaults: {},
    },
    {
      columns: "id, search_type, user_id, visitor, district, cadastral_number, search_address, result_type, lookup_source, valuation_clicked_at, valuation_completed_at, created_at",
      defaults: {},
    },
    {
      columns: "id, search_type, user_id, visitor, district, cadastral_number, result_type, lookup_source, valuation_clicked_at, valuation_completed_at, created_at",
      defaults: { search_address: null },
    },
    {
      columns: "id, search_type, user_id, visitor, district, cadastral_number, result_type, lookup_source, created_at",
      defaults: { valuation_clicked_at: null, valuation_completed_at: null },
    },
    {
      columns: "id, search_type, user_id, visitor, district, cadastral_number, result_type, created_at",
      defaults: { lookup_source: null, valuation_clicked_at: null, valuation_completed_at: null },
    },
    {
      columns: "id, search_type, user_id, visitor, district, created_at",
      defaults: { cadastral_number: null, result_type: null, lookup_source: null, valuation_clicked_at: null, valuation_completed_at: null },
    },
    {
      columns: "id, search_type, user_id, visitor, cadastral_number, result_type, created_at",
      defaults: { district: null, lookup_source: null, valuation_clicked_at: null, valuation_completed_at: null },
    },
    {
      columns: "id, search_type, user_id, visitor, created_at",
      defaults: { district: null, cadastral_number: null, result_type: null, lookup_source: null, valuation_clicked_at: null, valuation_completed_at: null },
    },
  ];

  for (const attempt of columnAttempts) {
    const result = await fetchCadastruRows(attempt.columns, attempt.defaults, range);
    if (!result.error) return result.rows;
    if (!isMissingCadastruColumnError(result.error)) return [];
  }

  return [];
}

function countByValue(rows, key) {
  return rows.reduce((acc, row) => {
    const value = row[key];
    if (!value) return acc;
    acc[value] = (acc[value] || 0) + 1;
    return acc;
  }, {});
}

function buildCadastruSearchStats(rows, cutoffs, range = {}, now = Date.now()) {
  const byType = {
    address: rows.filter((row) => row.search_type === "address").length,
    number: rows.filter((row) => row.search_type === "number").length,
  };
  const byPropertyType = {
    apartment: { total: 0, address: 0, number: 0 },
    land: { total: 0, address: 0, number: 0 },
  };
  const byDay = new Map();
  const accounts = new Set();
  const accountQueries = new Set();
  for (const row of rows) {
    const number = String(row.cadastral_number || "").trim();
    if (row.created_at) {
      const day = chisinauDateKey(row.created_at);
      byDay.set(day, (byDay.get(day) || 0) + 1);
    }
    if (row.user_id) {
      const query = row.search_type === "address"
        ? (row.search_address || "").normalize().trim().toLowerCase().replace(/\s+/g, " ")
        : number.replace(/\./g, "");
      if (query) {
        accounts.add(row.user_id);
        accountQueries.add(JSON.stringify([row.user_id, row.search_type, query]));
      }
    }

    const apartmentRequest = row.search_type === "address" && (
      String(row.search_request?.apartment_number || "").trim()
      || /(?:^|[\s,])(?:ap|apt|apartament)\.?\s*\d{1,4}\s*$/iu.test(row.search_address || "")
    );
    const apartmentNumber = /^(?:\d{15,16}|\d{5,7}\.\d{1,4}\.\d{2}\.\d{3,4}|\d{7,12}\.\d{2}\.\d{3,4})$/.test(number);
    const landNumber = /^(?:\d{8,11}|\d{7}\.\d{1,4})$/.test(number);
    const type = apartmentRequest || apartmentNumber ? "apartment"
      : landNumber || (row.search_type === "address" && row.result_type === "land_only") ? "land" : null;
    if (!type || !["address", "number"].includes(row.search_type)) continue;
    byPropertyType[type].total++;
    byPropertyType[type][row.search_type]++;
  }

  const firstDay = range.since ? chisinauDateKey(range.since) : [...byDay.keys()].sort()[0];
  const lastDay = chisinauDateKey(range.until ? Date.parse(range.until) - 1 : now);
  const daily = [];
  const end = Date.parse(lastDay);
  for (let date = Date.parse(firstDay); date <= end; date += PERIODS["24h"]) {
    const day = new Date(date).toISOString().slice(0, 10);
    daily.push({ day, count: byDay.get(day) || 0 });
  }
  const days = range.period === "week" ? 7 : daily.length;

  return {
    total: rows.length,
    daily,
    averageDaily: days ? rows.length / days : null,
    averageUniquePerAccount: accounts.size ? accountQueries.size / accounts.size : null,
    registered: rows.filter((row) => row.user_id).length,
    anonymous: rows.filter((row) => !row.user_id).length,
    address: byType.address,
    number: byType.number,
    byType,
    byPropertyType,
    byResultType: countByValue(rows, "result_type"),
    byLookupSource: countByValue(rows, "lookup_source"),
    byDistrict: countByValue(rows, "district"),
    periods: Object.fromEntries(
      Object.entries(cutoffs).map(([period, cutoff]) => [
        period,
        rows.filter((row) => row.created_at && row.created_at >= cutoff).length,
      ])
    ),
    recent: rows.slice(0, 50),
  };
}

function attachUserNames(rows, usersById) {
  return rows.map((row) => ({
    ...row,
    user_name: row.user_id ? usersById.get(row.user_id) || row.user_id : null,
  }));
}

async function fetchListingLinkAnalysisEvents(range) {
  const buildQuery = () =>
    applyAdminPeriod(
      supabaseAdmin
        .from("listing_link_analysis_events")
        .select(
          "id, status, error_code, user_id, visitor, external_id, listing_url, city, district, rooms_count, listing_price, listing_currency, created_at"
        ),
      "created_at",
      range
    ).order("created_at", { ascending: false });

  const firstPage = await buildQuery().range(0, PAGE - 1);
  if (!firstPage.error) {
    if (!firstPage.data || firstPage.data.length < PAGE) return firstPage.data || [];
    return fetchAllRows(buildQuery);
  }

  const code = String(firstPage.error?.code || "");
  if (code === "42P01" || code === "PGRST204") return [];
  throw new Error(`listing_link_analysis_events query failed: ${firstPage.error.message}`);
}

function buildListingLinkAnalysisStats(rows, cutoffs) {
  const byStatus = countByValue(rows, "status");

  return {
    total: rows.length,
    success: byStatus.success || 0,
    unsupported: byStatus.unsupported_listing_type || 0,
    failed: rows.filter((row) => row.status !== "success" && row.status !== "unsupported_listing_type").length,
    byStatus,
    periods: Object.fromEntries(
      Object.entries(cutoffs).map(([period, cutoff]) => [
        period,
        rows.filter((row) => row.created_at && row.created_at >= cutoff).length,
      ])
    ),
    recent: rows.slice(0, 50),
  };
}

async function fetchCalculatorUsageEvents(range) {
  const buildQuery = () =>
    applyAdminPeriod(
      supabaseAdmin
        .from("calculator_usage_events")
        .select(
          "id, user_id, visitor, device_id, session_id, city, district, rooms_count, area_m2, building_type, renovation, apartment_price, additional_investments, total_investment, include_rent_tax, estimated_monthly_rent, annual_gross_yield_pct, effective_yield_pct, payback_years, created_at"
        ),
      "created_at",
      range
    ).order("created_at", { ascending: false });

  const firstPage = await buildQuery().range(0, PAGE - 1);
  if (!firstPage.error) {
    if (!firstPage.data || firstPage.data.length < PAGE) return firstPage.data || [];
    return fetchAllRows(buildQuery);
  }

  const code = String(firstPage.error?.code || "");
  if (code === "42P01" || code === "42703" || code === "PGRST204") return [];
  throw new Error(`calculator_usage_events query failed: ${firstPage.error.message}`);
}

function averageNumber(rows, key) {
  const values = rows
    .map((row) => Number(row[key]))
    .filter((value) => Number.isFinite(value));

  if (!values.length) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function buildCalculatorUsageStats(rows, cutoffs) {
  return {
    total: rows.length,
    registered: rows.filter((row) => row.user_id).length,
    anonymous: rows.filter((row) => !row.user_id).length,
    withTax: rows.filter((row) => row.include_rent_tax).length,
    averages: {
      apartmentPrice: averageNumber(rows, "apartment_price"),
      monthlyRent: averageNumber(rows, "estimated_monthly_rent"),
      grossYieldPct: averageNumber(rows, "annual_gross_yield_pct"),
      paybackYears: averageNumber(rows, "payback_years"),
    },
    periods: Object.fromEntries(
      Object.entries(cutoffs).map(([period, cutoff]) => [
        period,
        rows.filter((row) => row.created_at && row.created_at >= cutoff).length,
      ])
    ),
    recent: rows.slice(0, 50),
  };
}

async function fetchExternalApiUsageRows(range) {
  const { data, error } = await supabaseAdmin.rpc("admin_external_api_usage_since", { p_since: range.since, ...(range.until ? { p_until: range.until } : {}) });
  if (error) throw new Error(`external_api_usage query failed: ${error.message}`);
  return data || [];
}

async function fetchExternalApiUsageEvents(range) {
  const baseColumns = "id, visitor, service, status, endpoint, request_payload, response_payload, response_headers, error_code, error_message, http_status, duration_ms, created_at";
  const fetchEvents = (includeUserId, includeRecovery) => {
    let cols = baseColumns;
    if (includeUserId) cols += ", user_id";
    if (includeRecovery) cols += ", suggestion_recovery";
    return applyAdminPeriod(
      supabaseAdmin
        .from("external_api_usage_events")
        .select(cols),
      "created_at",
      range
    )
      .order("created_at", { ascending: false })
      .range(0, 199);
  };

  let response = await fetchEvents(true, true);
  if (["42703", "PGRST204"].includes(String(response.error?.code))) {
    const message = String(response.error?.message || "");
    const missingUserId = message.includes("user_id");
    const missingRecovery = message.includes("suggestion_recovery");
    if (missingUserId || missingRecovery) {
      response = await fetchEvents(!missingUserId, !missingRecovery);
      if (["42703", "PGRST204"].includes(String(response.error?.code))) {
        response = await fetchEvents(false, false);
      }
    }
  }

  if (!response.error) {
    return { available: true, rows: response.data || [] };
  }

  if (isMissingRuntimeTableError(response.error)) {
    return { available: false, rows: [] };
  }

  throw new Error(`external_api_usage_events query failed: ${response.error.message}`);
}

async function fetchExternalApiResponseTimes(range) {
  const durations = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await applyAdminPeriod(
      supabaseAdmin.from("external_api_usage_events").select("duration_ms").gte("duration_ms", 0),
      "created_at", range
    ).order("id", { ascending: true }).range(from, from + PAGE - 1);
    if (error) {
      if (isMissingRuntimeTableError(error)) return null;
      throw new Error(`external API response times query failed: ${error.message}`);
    }
    if (!Array.isArray(data)) throw new Error("Missing external API response times");
    for (const row of data) {
      if (Number.isFinite(row.duration_ms) && row.duration_ms >= 0) durations.push(row.duration_ms);
    }
    if (data.length < PAGE) break;
  }
  durations.sort((a, b) => a - b);
  const count = durations.length;
  const middle = Math.floor(count / 2);
  return {
    count,
    averageMs: count ? durations.reduce((sum, duration) => sum + duration, 0) / count : null,
    medianMs: count ? (count % 2 ? durations[middle] : (durations[middle - 1] + durations[middle]) / 2) : null,
    minMs: count ? durations[0] : null,
    maxMs: count ? durations[count - 1] : null,
  };
}

function correlateExternalApiUsers(events, { cadastruSearchEvents = [], listingLinkAnalysisEvents = [] }) {
  if (!Array.isArray(events) || events.length === 0) return [];
  return events.map((event) => {
    if (event.user_id || event.visitor) return event;
    const eventTime = event.created_at ? new Date(event.created_at).getTime() : 0;
    if (!eventTime) return event;

    if (event.service === "cadastru_number") {
      const cadNum = event.request_payload?.cadastral_number;
      if (cadNum) {
        const match = cadastruSearchEvents.find(
          (s) => s.cadastral_number === cadNum && Math.abs(new Date(s.created_at).getTime() - eventTime) <= 15000 && s.user_id
        );
        if (match) return { ...event, user_id: match.user_id };
      }
    } else if (event.service === "cadastru_address") {
      const match = cadastruSearchEvents.find(
        (s) => s.search_type === "address" && Math.abs(new Date(s.created_at).getTime() - eventTime) <= 15000 && s.user_id
      );
      if (match) return { ...event, user_id: match.user_id };
    } else if (event.service === "999_listing") {
      const extId = String(event.request_payload?.external_id || "");
      if (extId) {
        const match = listingLinkAnalysisEvents.find(
          (a) => String(a.external_id) === extId && Math.abs(new Date(a.created_at).getTime() - eventTime) <= 15000 && a.user_id
        );
        if (match) return { ...event, user_id: match.user_id };
      }
    }

    return event;
  });
}

function buildExternalApiUsageStats(rows, events, searches = [], responseTime = null) {
  const emptyService = () => ({ success: 0, failure: 0, total: 0 });
  const byService = {
    "999_listing": emptyService(),
    cadastru_number: emptyService(),
    cadastru_address: emptyService(),
    cadastru_nearby: emptyService(),
  };

  for (const row of rows) {
    const service = byService[row.service];
    if (!service) continue;
    const count = Number(row.count) || 0;
    if (row.status === "success") service.success += count;
    if (row.status === "failure") service.failure += count;
    service.total += count;
  }

  return {
    total: Object.values(byService).reduce((sum, item) => sum + item.total, 0),
    success: Object.values(byService).reduce((sum, item) => sum + item.success, 0),
    failure: byService.cadastru_address.failure + byService.cadastru_number.failure,
    otherFailure: byService.cadastru_nearby.failure + byService["999_listing"].failure,
    byService,
    recent: rows.slice(0, 60),
    detailsAvailable: events.available,
    events: events.rows,
    cachedSearches: searches.filter((search) => search.lookup_source === "cache").slice(0, 200),
    responseTime,
  };
}

function isMissingRuntimeTableError(error) {
  const code = String(error?.code || "");
  const message = String(error?.message || "");
  return code === "42P01" || code === "42703" || code === "PGRST204" || code === "PGRST205" || message.includes("schema cache");
}

async function fetchPaymentCheckoutEvents(range) {
  const buildQuery = () =>
    applyAdminPeriod(
      supabaseAdmin
        .from("payment_checkout_events")
        .select("id, event_type, user_id, visitor, device_id, session_id, order_id, product_key, source_product_key, path, created_at"),
      "created_at",
      range
    ).order("created_at", { ascending: false });

  const firstPage = await buildQuery().range(0, PAGE - 1);
  if (!firstPage.error) {
    if (!firstPage.data || firstPage.data.length < PAGE) return firstPage.data || [];
    return fetchAllRows(buildQuery);
  }

  if (isMissingRuntimeTableError(firstPage.error)) return [];
  throw new Error(`payment_checkout_events query failed: ${firstPage.error.message}`);
}

async function fetchMarketTrendsPopupStats(sinceDate, untilDate) {
  let query = supabaseAdmin
    .from("market_trends_popup_daily")
    .select("open_count");

  if (sinceDate) query = query.gte("event_date", sinceDate);
  if (untilDate) query = query.lt("event_date", untilDate);

  const response = await query;

  if (response.error) {
    if (isMissingRuntimeTableError(response.error)) {
      return { available: false, total: 0 };
    }
    throw new Error(`market_trends_popup_daily query failed: ${response.error.message}`);
  }

  return {
    available: true,
    total: (response.data || []).reduce(
      (sum, row) => sum + Math.max(Number(row.open_count) || 0, 0),
      0
    ),
  };
}

function getVisitorKey(row) {
  if (row.user_id) return `user:${row.user_id}`;
  if (row.device_id) return `device:${row.device_id}`;
  if (row.session_id) return `session:${row.session_id}`;
  return null;
}

function buildPaymentCheckoutStats(rows, cutoffs) {
  const buildEventType = (eventType) => {
    const filtered = rows.filter((row) => row.event_type === eventType);
    const uniqueVisitors = new Set(filtered.map(getVisitorKey).filter(Boolean));

    return {
      total: filtered.length,
      uniqueVisitors: uniqueVisitors.size,
      registered: filtered.filter((row) => row.user_id).length,
      anonymous: filtered.filter((row) => !row.user_id).length,
      periods: Object.fromEntries(
        Object.entries(cutoffs).map(([period, cutoff]) => [
          period,
          filtered.filter((row) => row.created_at && row.created_at >= cutoff).length,
        ])
      ),
      recent: filtered.slice(0, 50),
    };
  };

  return {
    total: rows.length,
    popup: buildEventType("checkout_popup_opened"),
    page: buildEventType("checkout_page_opened"),
    maibContinue: buildEventType("maib_continue_clicked"),
    pricingPage: buildEventType("pricing_page_opened"),
  };
}

async function fetchPaymentSummary(range) {
  const orders = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await applyAdminPeriod(
      supabaseAdmin
        .from("reporting_payment_orders")
        .select("id, provider, user_id, product_key, status, amount_minor, currency_code, refunded_minor, paid_at, created_at")
        .in("status", ["paid", "partially_refunded"]),
      "paid_at",
      range
    )
      .order("paid_at", { ascending: false, nullsFirst: false })
      .order("id", { ascending: false })
      .order("provider", { ascending: false })
      .range(from, from + PAGE - 1);
    // A failed page must not turn real payments into a zero or partial count.
    if (error) throw new Error(`reporting_payment_orders query failed: ${error.message}`);
    orders.push(...(data || []));
    if (!data || data.length < PAGE) break;
  }
  return { available: true, total: orders.length, orders };
}

export async function DELETE(request) {
  const unauthorized = requireAdminApiAuth(request);
  if (unauthorized) return unauthorized;

  const params = request.nextUrl.searchParams;
  const idValue = params.get("apiEventId") ?? params.get("failedApiEventId");
  const deleteAll = params.get("allFailedApiEvents") === "1";
  const id = Number(idValue);
  if ((params.has("apiEventId") && params.has("failedApiEventId"))
    || (deleteAll && (params.has("apiEventId") || params.has("failedApiEventId")))
    || (!deleteAll && (!Number.isSafeInteger(id) || id <= 0))) {
    return NextResponse.json({ error: "Specify an API log id or all failed logs." }, { status: 400 });
  }

  try {
    const rpcName = params.has("apiEventId") ? "delete_external_api_log" : "delete_failed_external_api_logs";
    const { error } = await supabaseAdmin.rpc(rpcName, {
      p_event_id: deleteAll ? null : id,
    });
    if (error) {
      if (["42883", "PGRST202"].includes(String(error.code))) {
        return NextResponse.json({ error: "Apply db/external_api_usage_events.sql before deleting API logs." }, { status: 503 });
      }
      throw new Error(error.message);
    }

    cache = { data: null, ts: 0 };
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[admin-stats] API log deletion failed:", error.message);
    return NextResponse.json({ error: "Failed to delete API logs." }, { status: 500 });
  }
}

export async function GET(request) {
  const unauthorized = requireAdminApiAuth(request);
  if (unauthorized) return unauthorized;

  const bypassCache = request.nextUrl.searchParams.get("fresh") === "1";
  const now = Date.now();
  const periodRange = adminPeriod(request.nextUrl.searchParams.get("period"), new Date(now));
  const { period, since: periodSince, until: periodUntil } = periodRange;
  const periodConfig = DASHBOARD_PERIODS[period];
  const marketTrendsSinceDate = getMarketTrendsPeriodStart(period, periodRange);
  const cacheKey = period;

  if (!bypassCache && cache[cacheKey] && Date.now() - cache[cacheKey].ts < CACHE_TTL_MS
      && (["week", "all"].includes(period) || cache[cacheKey].data.periodSince === periodSince)) {
    return NextResponse.json(cache[cacheKey].data);
  }

  const cutoffs = Object.fromEntries(
    Object.entries(PERIODS).map(([k, ms]) => [k, new Date(now - ms).toISOString()])
  );

  let dataResults;
  try {
    dataResults = await Promise.all([
      listAllUsers(),
      fetchEstimationCounts(periodRange),
      applyAdminPeriod(
        supabaseAdmin.from("shared_links").select("*", { count: "exact", head: true }).eq("collect_statistics", true),
        "created_at",
        periodRange
      ),
      applyAdminPeriod(
        supabaseAdmin.from("user_favorites").select("*", { count: "exact", head: true }).eq("collect_statistics", true),
        "created_at",
        periodRange
      ),
      fetchTelegramAlerts(periodRange),
      fetchAllRows(() =>
        applyAdminPeriod(
          supabaseAdmin
            .from("pdf_generation_events")
            .select("id, user_id, visitor, device_id, session_id, estimate_log_id, included_cadastral, created_at"),
          "created_at",
          periodRange
        ).order("created_at", { ascending: false })
      ),
      fetchCadastruSearchEvents(periodRange),
      fetchListingLinkAnalysisEvents(periodRange),
      fetchCalculatorUsageEvents(periodRange),
      fetchExternalApiUsageRows(periodRange),
      fetchExternalApiUsageEvents(periodRange),
      fetchPaymentCheckoutEvents(periodRange),
      fetchMarketTrendsPopupStats(marketTrendsSinceDate, periodUntil ? chisinauDateKey(periodUntil) : null),
      fetchPaymentSummary(periodRange).catch((error) => {
        console.error("Failed to load payment stats:", error.message);
        return { available: false, total: null, orders: [] };
      }),
      fetchActiveUserStats(periodRange).catch((error) => {
        console.error("Failed to load active users:", error.message);
        return { activeUsers: null, newUsers: null, oldUsers: null };
      }),
      fetchExternalApiResponseTimes(periodRange),
      fetchCadastruEventCount("cadastru_pdf_events", periodRange),
      fetchCadastruEventCount("cadastru_map_building_clicks", periodRange),
      fetchCadastruExampleClickStats(periodRange),
      fetchAuctionDetailOpenStats(periodRange),
    ]);
  } catch (err) {
    console.error("Failed to load stats:", err);
    return NextResponse.json({ error: "Failed to load complete stats from database" }, { status: 500 });
  }

  const [
    users,
    estimationCounts,
    countSharedLinks,
    countFavorites,
    telegramAlerts,
    pdfEvents,
    cadastruSearchEvents,
    listingLinkAnalysisEvents,
    calculatorUsageEvents,
    externalApiUsageRows,
    externalApiUsageEvents,
    paymentCheckoutEvents,
    marketTrendsPopup,
    paymentSummary,
    activeUserStats,
    externalApiResponseTimes,
    cadastruPdfCount,
    cadastruMapBuildingClickCount,
    cadastruExampleClicks,
    auctionDetailOpens,
  ] = dataResults;
  const usersById = buildUserNameMap(users);
  const authUsersById = new Map(users.map((user) => [user.id, user]));
  let cadastruSearches;
  try {
    const [recentSearches, recoveredCount] = await Promise.all([
      loadAdminCadastruSearchRows(cadastruSearchEvents.slice(0, 50)),
      countCadastruSuggestionRecoveries(cadastruSearchEvents),
    ]);
    cadastruSearches = buildCadastruSearchStats(cadastruSearchEvents, cutoffs, periodRange, now);
    cadastruSearches.pdfCount = cadastruPdfCount;
    cadastruSearches.mapBuildingClickCount = cadastruMapBuildingClickCount;
    cadastruSearches.recoveredCount = recoveredCount;
    cadastruSearches.recent = attachUserNames(recentSearches, usersById);
  } catch (error) {
    console.error("Failed to load cadastru search statistics:", error.message);
    return NextResponse.json({ error: "Failed to load cadastru search statistics" }, { status: 500 });
  }
  const correlatedExternalApiEvents = correlateExternalApiUsers(externalApiUsageEvents.rows || [], {
    cadastruSearchEvents,
    listingLinkAnalysisEvents,
  });
  const externalApiEventsWithUsers = {
    ...externalApiUsageEvents,
    rows: attachUserNames(correlatedExternalApiEvents, usersById),
  };
  const paymentOrders = paymentSummary.orders.filter((row) => authUsersById.get(row.user_id)?.app_metadata?.catdai_is_admin !== true);
  const paymentUserIds = [...new Set(paymentOrders.map((row) => row.user_id).filter(Boolean))];
  const paymentVisitors = new Map();
  if (paymentUserIds.length) {
    const { data } = await supabaseAdmin.from("user_activity").select("user_id, visitor").in("user_id", paymentUserIds);
    for (const row of data || []) paymentVisitors.set(row.user_id, row.visitor);
  }
  const guestVisitors = await loadGuestVisitors(paymentUserIds.filter((id) =>
    authUsersById.get(id)?.is_anonymous && !paymentVisitors.get(id)));
  const payments = {
    ...paymentSummary,
    total: paymentSummary.available ? paymentOrders.length : null,
    orders: paymentOrders.map((item) => {
      const user = authUsersById.get(item.user_id);
      const isGuest = user?.is_anonymous === true;
      return {
        ...item,
        name: isGuest ? "Guest" : user ? userDisplayName(user) : item.user_id,
        isGuest,
        visitor: paymentVisitors.get(item.user_id) || guestVisitors.get(item.user_id) || null,
        email: user?.email || null,
      };
    }),
  };

  const result = {
    period,
    periodLabel: periodConfig.label,
    periodSince,
    periodUntil,
    ...activeUserStats,
    totalUsers: users.length,
    totalEstimations: estimationCounts.sale || 0,
    totalSaleEstimations: estimationCounts.sale || 0,
    totalRentEstimations: estimationCounts.rent || 0,
    totalAllEstimations: estimationCounts.total || 0,
    estimationStats: estimationCounts,
    totalSharedLinks: countSharedLinks.count || 0,
    totalFavorites: countFavorites.count || 0,
    totalTelegramAlerts: telegramAlerts.length,
    telegramAlerts: attachUserNames(telegramAlerts, usersById),
    pdfGeneration: buildPdfStats(attachUserNames(pdfEvents, usersById), cutoffs),
    cadastruSearches,
    cadastruExampleClicks,
    auctionDetailOpens,
    listingLinkAnalyses: buildListingLinkAnalysisStats(attachUserNames(listingLinkAnalysisEvents, usersById), cutoffs),
    calculatorUsage: buildCalculatorUsageStats(attachUserNames(calculatorUsageEvents, usersById), cutoffs),
    externalApiUsage: buildExternalApiUsageStats(externalApiUsageRows, externalApiEventsWithUsers,
      attachUserNames(cadastruSearchEvents, usersById), externalApiResponseTimes),
    paymentCheckout: buildPaymentCheckoutStats(attachUserNames(paymentCheckoutEvents, usersById), cutoffs),
    marketTrendsPopup,
    payments,
  };

  if (!bypassCache) {
    cache[cacheKey] = { data: result, ts: Date.now() };
  }
  return NextResponse.json(result);
}
