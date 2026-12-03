// Isolated grouping and telemetry checks; no network or live database writes.
// pnpm exec node --experimental-vm-modules scripts/test-admin-api-log-grouping.mjs
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import vm from "node:vm";
import crypto from "node:crypto";
import { createRequire } from "node:module";

const context = vm.createContext({ console, Date, URL, AbortSignal, crypto,
  process: { env: { CADASTRU_EXTERNAL_API_BASE_URL: "https://worker.test", CADASTRU_EXTERNAL_API_SECRET: "test-secret" } } });
const periods = new vm.SourceTextModule(await fs.readFile("src/lib/admin-periods.js", "utf8"), { context });
await periods.link(() => { throw new Error("Unexpected period dependency"); });
await periods.evaluate();
const recorded = [];
let mode = "success";
context.fetch = async (url, options) => {
  const body = JSON.parse(options.body);
  assert.equal(body.lookup_id, undefined, "correlation metadata never enters the worker body");
  assert.equal(options.headers["x-catdai-lookup-id"], undefined);
  if (mode === "network") throw new TypeError("offline");
  return Response.json(mode === "success" ? { ok: true, data: { status: "success" } }
    : { error: "service_unavailable", message: "offline" }, { status: mode === "success" ? 200 : 503 });
};
const mocks = {
  "@/lib/admin-periods": periods.namespace,
  "@/lib/visitor-browser": { getDeviceId: () => null },
  "node:crypto": { default: crypto },
  "@/lib/external-api-usage": {
    getExternalApiDiagnosticHeaders: () => ({ "content-type": "application/json" }),
    trackExternalApiUsage: (service, status, details) => {
      recorded.push({ id: recorded.length + 1, service, status, endpoint: details.endpoint,
        request_payload: details.requestPayload, response_headers: details.responseHeaders,
        created_at: new Date(1_000_000 + recorded.length * 1000).toISOString() });
      return Promise.resolve(null);
    },
  },
};
async function load(file, extraSource = "") {
  const loadedModule = new vm.SourceTextModule((await fs.readFile(file, "utf8")) + extraSource, { context });
  await loadedModule.link(async (name) => {
    if (name === "@/lib/api-workers") {
      return new vm.SourceTextModule(await fs.readFile("src/lib/api-workers.js", "utf8"), { context });
    }
    const exports = mocks[name];
    assert(exports, `Unexpected import: ${name}`);
    return new vm.SyntheticModule(Object.keys(exports), function () {
      for (const [key, value] of Object.entries(exports)) this.setExport(key, value);
    }, { context });
  });
  await loadedModule.evaluate();
  return loadedModule.namespace;
}
const { getCadastruLookupTracking } = await load("src/lib/cadastru-lookup-tracking.js");
const { groupExternalApiEvents } = await load("src/lib/admin-external-api-groups.js");

const browserA = { device_id: "11111111-1111-4111-8111-111111111111", os: "Android" };
const browserB = { device_id: "22222222-2222-4222-8222-222222222222", os: "iOS" };
const separateBrowsers = groupExternalApiEvents([browserA, browserB].map((visitor, index) => ({
  id: index + 1, service: "cadastru_number", status: "success", visitor,
  response_headers: { "x-catdai-lookup-id": "shared-lookup" }, created_at: new Date().toISOString(),
})));
assert.equal(separateBrowsers.length, 2, "Copied URLs never merge different known browser identities");
assert.deepEqual(new Set(separateBrowsers.map((group) => group.visitor.device_id)), new Set([browserA.device_id, browserB.device_id]));

const worker = await load("src/lib/cadastru-external-api.js");
const id = crypto.randomUUID();
const query = "Chișinău, strada Decebal 63, ap. 1";
const tracking = getCadastruLookupTracking({ lookup_id: id, lookup_query: query });
assert.equal(tracking.lookupId, id);
assert.equal(getCadastruLookupTracking({ lookup_id: "invalid" }).lookupId, undefined);
assert.equal(getCadastruLookupTracking({ lookup_id: id, lookup_query: "x".repeat(1000) }).lookupQuery.length, 500);
await worker.fetchExternalCadastruAddressData({ city: "Chișinău", street: "Decebal", house_number: "63" }, tracking);
await worker.fetchExternalCadastralData("0100106.131.01.097", tracking);
await worker.fetchExternalNearbyData({ city: "Chișinău", street: "Decebal", house_number: "63" }, tracking);
mode = "failure";
await assert.rejects(worker.fetchExternalPublicTransportData({ address: query }, tracking));
mode = "network";
await assert.rejects(worker.fetchExternalMunicipalReportsData({ address: query }, tracking));
for (const row of recorded) assert.equal(row.response_headers["x-catdai-lookup-id"], id,
  "success, HTTP failure and network failure all retain the search ID");
let groups = groupExternalApiEvents(recorded);
assert.equal(groups.length, 1);
assert.equal(groups[0].query, query);
assert.equal(groups[0].success, 3);
assert.equal(groups[0].failure, 2);
assert.equal(groups[0].events.length, 5);
assert.equal(groups[0].mainFailure, 0);
assert.equal(groupExternalApiEvents(recorded, "failure").length, 0,
  "secondary failures do not enter the Failed filter");
for (const service of ["cadastru_address", "cadastru_number"]) {
  const failedMain = recorded.map((event, index) => index === 0 ? { ...event, service, status: "failure" } : event);
  const failedGroups = groupExternalApiEvents(failedMain, "failure");
  assert.equal(failedGroups.length, 1, `${service} failure enters the Failed filter`);
  assert.equal(failedGroups[0].mainFailure, 1);
  assert.equal(failedGroups[0].events.length, 5, "failed searches retain all sibling calls");
}
assert.equal(groupExternalApiEvents(recorded.filter((event) => event.service === "cadastru_nearby"), "failure").length, 0,
  "secondary-only failures with a cached primary never become main lookup failures");
assert.equal(groupExternalApiEvents([{ ...recorded[0], service: "999_listing", status: "failure" }], "failure").length, 0,
  "the key Failed filter is reserved for Cadastru address and number lookups");
assert.equal(groupExternalApiEvents(recorded, "success").length, 1);

mode = "success";
await worker.fetchExternalNearbyData({ address: query }, getCadastruLookupTracking({ lookup_id: crypto.randomUUID(), lookup_query: query }));
groups = groupExternalApiEvents(recorded);
assert.equal(groups.length, 2, "repeated searches at the same address stay separate");
assert.equal(groups[0].events.length, 1, "a cached primary with only a secondary worker call still has a group");
assert.equal(groups[0].query, query);
assert.equal(groupExternalApiEvents(recorded, "failure").length, 0);
const historical = [1, 2].map((id) => ({ id: `old-${id}`, service: "cadastru_address", status: "success",
  created_at: recorded[0].created_at, request_payload: { address: query } }));
const listing = { ...recorded[0], id: "listing", service: "999_listing" };
assert.equal(groupExternalApiEvents([...historical, listing, ...recorded]).length, 5,
  "unlinked history and unrelated services never merge by time, query or copied metadata");
assert.equal(groupExternalApiEvents(recorded.filter((event) => event.id !== 1)).length, 2,
  "deleting the primary log does not split its remaining calls");
assert.equal(groupExternalApiEvents([], "failure").length, 0);
console.log("Admin API grouping passed: exact search identity, primary handoff, secondary-only groups, filters, deletion, history and failure telemetry.");

const legacyAddress = { city: "Bălți", road_type: "strada", street: "Mihail Alexeev", house_number: "5" };
const legacyCalls = [
  { id: "legacy-nearby", service: "cadastru_nearby", endpoint: "/v1/nearby/address", status: "failure",
    request_payload: legacyAddress, created_at: "2026-10-14T07:01:10Z", duration_ms: 70_000 },
  { id: "legacy-transport", service: "cadastru_nearby", endpoint: "/v1/public-transport", status: "success",
    request_payload: legacyAddress, created_at: "2026-10-14T07:00:01Z", duration_ms: 1000 },
  { id: "legacy-main", service: "cadastru_address", endpoint: "/v1/cadastru/address", status: "success",
    request_payload: legacyAddress, created_at: "2026-10-14T07:00:00Z", duration_ms: 10_000 },
];
let legacyGroups = groupExternalApiEvents(legacyCalls);
assert.equal(legacyGroups.length, 1, "the three older Bălți calls in the screenshot form one search");
assert.equal(legacyGroups[0].events.length, 3);
assert.equal(legacyGroups[0].inferred, true);
assert.equal(legacyGroups[0].failure, 1);
assert.equal(groupExternalApiEvents(legacyCalls, "failure").length, 0, "legacy secondary errors are also excluded");
assert.equal(groupExternalApiEvents(legacyCalls.map(({ duration_ms, ...event }) => event)).length, 1,
  "older logs without durations still group within the two-minute completion window");
const numberPrimary = { ...legacyCalls[2], service: "cadastru_number", request_payload: { cadastral_number: "0100106.131.01.097" },
  response_payload: { ok: true, data: { apartment: { address: "mun. Bălți, str. Mihail Alexeev, 5, ap. 10" } } } };
assert.equal(groupExternalApiEvents([numberPrimary, ...legacyCalls.slice(0, 2)]).length, 1,
  "number lookups use their returned address to match the follow-up building requests");
assert.equal(groupExternalApiEvents(legacyCalls.slice(0, 2)).length, 1,
  "secondary-only legacy calls also group when the primary was cached");
assert.equal(groupExternalApiEvents([...legacyCalls, { ...legacyCalls[2], id: "another-primary" }]).length, 4,
  "overlapping primary searches do not guess which visitor owns secondary calls");
assert.equal(groupExternalApiEvents([...legacyCalls, { ...legacyCalls[0], id: "repeat-nearby" }]).length, 2,
  "a second call to the same endpoint is not absorbed into the first search");
assert.equal(groupExternalApiEvents(legacyCalls.map((event) => ({ ...event,
  user_id: event.service === "cadastru_address" ? "first-user" : "second-user" }))).length, 2,
  "known different users are not combined");
assert.equal(groupExternalApiEvents(legacyCalls.map((event) => ({ ...event,
  user_id: event.id === "legacy-nearby" ? "first-user" : event.id === "legacy-transport" ? "second-user" : null }))).length, 2,
  "conflicting secondary users stay separate even if the primary identity was not recorded");
assert.equal(groupExternalApiEvents([...legacyCalls, ...legacyCalls.map((event) => ({ ...event,
  id: `later-${event.id}`, created_at: new Date(Date.parse(event.created_at) + 600_000).toISOString() }))]).length, 2,
  "a later query at the same address remains a separate search");
assert.equal(groupExternalApiEvents(legacyCalls.map((event) => event.id === "legacy-nearby"
  ? { ...event, request_payload: { ...legacyAddress, house_number: "6" } } : event)).length, 2,
  "different houses stay separate");
console.log("Older API grouping passed: screenshot example, durations, number response addresses, cached primaries, filters and ambiguous/repeated searches.");

const require = createRequire(import.meta.url);
const { transform, loadBindings } = require("next/dist/build/swc");
await loadBindings();
const dashboardSource = await fs.readFile("src/app/admin/page.js", "utf8");
// Exercise dashboard content independently of the existing worker-status wrapper.
const { code } = await transform(`${dashboardSource}\nexport { DashboardContent };`, {
  filename: "src/app/admin/page.js",
  jsc: { parser: { syntax: "ecmascript", jsx: true }, transform: { react: { runtime: "automatic" } } },
  module: { type: "es6" },
});
const slots = [];
let cursor = 0;
let confirmations = 0;
const noop = () => null;
const jsx = (type, props) => ({ type, props });
const uiContext = vm.createContext({ console, Date, URLSearchParams,
  window: { confirm: () => { confirmations++; return false; } } });
const uiMocks = {
  "@/lib/cadastru-result-categories": { cadastruResultSummary: () => ({ categories: [], count: 0, cadastru: false }) },
  "@/lib/admin-periods": periods.namespace,
  "@/components/admin/AdminUserCell": { default: ({ row, name }) => name || row.user_name || row.user_id || "Anonymous", VisitorTags: () => null },
  react: { Fragment: "Fragment", useCallback: (fn) => fn, useEffect: noop,
    useState: (initial) => {
      const index = cursor++;
      if (!(index in slots)) slots[index] = initial;
      return [slots[index], (value) => { slots[index] = typeof value === "function" ? value(slots[index]) : value; }];
    }, useRef: (value) => ({ current: value }) },
  "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "Fragment" },
  "@/lib/admin-external-api-groups": { groupExternalApiEvents },
};
const uiModule = new vm.SourceTextModule(code, { context: uiContext });
await uiModule.link((name) => {
  const exports = uiMocks[name] || (name.startsWith("@/components/") ? { default: noop, VisitorTags: noop } : null);
  assert(exports, `Unexpected UI import: ${name}`);
  return new vm.SyntheticModule(Object.keys(exports), function () {
    for (const [key, value] of Object.entries(exports)) this.setExport(key, value);
  }, { context: uiContext });
});
await uiModule.evaluate();
function render() { cursor = 0; return uiModule.namespace.DashboardContent(); }
function nodes(node, predicate) {
  if (!node || typeof node !== "object") return [];
  if (Array.isArray(node)) return node.flatMap((child) => nodes(child, predicate));
  return [...(predicate(node) ? [node] : []), ...nodes(typeof node.type === "function"
    ? node.type(node.props) : node.props?.children, predicate)];
}
function textOf(node) {
  if (node == null || typeof node === "boolean") return "";
  if (Array.isArray(node)) return node.map(textOf).join(" ");
  return typeof node === "object" ? textOf(typeof node.type === "function"
    ? node.type(node.props) : node.props?.children) : String(node);
}
render();
slots[0] = false;
slots[2] = { periodLabel: "1 month", externalApiUsage: { total: recorded.length, events: recorded,
  detailsAvailable: true, byService: {} } };
let tree = render();
nodes(tree, (node) => node.props?.label === "External API")[0].props.onClick();
tree = render();
let rows = nodes(tree, (node) => node.type === "tr" && node.props.role === "button");
assert.equal(rows.length, 2, "collapsed table shows searches rather than six separate calls");
rows.find((row) => /5\s+calls/.test(textOf(row))).props.onKeyDown({ key: "Enter", preventDefault() {} });
tree = render();
rows = nodes(tree, (node) => node.type === "tr" && node.props.role === "button");
assert.equal(rows.length, 7, "expanding a search reveals all five calls");
assert(textOf(tree).includes("Public transport") && textOf(tree).includes("Municipal reports"));
rows.find((row) => textOf(row).includes("Municipal reports")).props.onClick();
tree = render();
assert(textOf(tree).includes("Worker response") && textOf(tree).includes("Diagnostic response headers"));
nodes(tree, (node) => node.type === "button" && node.props["aria-label"] === "Delete API log 5")[0]
  .props.onClick({ stopPropagation() {} });
assert.equal(confirmations, 1, "nested call deletion retains confirmation");
nodes(tree, (node) => node.type === "button" && node.props.children === "Failed")[0].props.onClick();
tree = render();
assert.equal(nodes(tree, (node) => node.type === "tr" && node.props.role === "button").length, 0,
  "Failed hides successful Cadastru searches with secondary errors");
slots[2] = { ...slots[2], externalApiUsage: { ...slots[2].externalApiUsage,
  events: recorded.map((event) => event.id === 1 ? { ...event, status: "failure" } : event) } };
tree = render();
assert.equal(nodes(tree, (node) => node.type === "tr" && node.props.role === "button").length, 1);
assert(/5\s+calls/.test(textOf(tree)), "failed main lookup retains all siblings for context");
nodes(tree, (node) => node.type === "button" && node.props.children === "All")[0].props.onClick();
console.log("Admin grouped table passed: collapsed searches, keyboard expansion, service labels, call payloads, deletion and status filters.");

slots[2] = { ...slots[2], externalApiUsage: { ...slots[2].externalApiUsage, events: legacyCalls } };
tree = render();
rows = nodes(tree, (node) => node.type === "tr" && node.props.role === "button");
assert.equal(rows.length, 1, "older logs display one combined search row in the table");
assert(textOf(tree).includes("Cadastru search (older logs)"));
assert(textOf(tree).includes("Successful"), "a successful primary stays successful despite secondary errors");
assert(/2\s+successful\s+·\s+0\s+failed\s+·\s+1 other errors/.test(textOf(tree)),
  "secondary errors stay visible without increasing failed counts");
rows[0].props.onClick();
assert.equal(nodes(render(), (node) => node.type === "tr" && node.props.role === "button").length, 4,
  "the older combined row expands into its three individual calls");

// The API column reports the responding worker, with the attempted host as a
// fallback for older workers and network failures. Missing history stays unknown.
slots[2] = { ...slots[2], externalApiUsage: { ...slots[2].externalApiUsage,
  events: recorded.slice(0, 3).map((event, index) => ({ ...event,
    response_headers: { ...event.response_headers,
      "x-catdai-target-node": index === 2 ? "curiosity" : "pi",
      ...(index === 1 ? { "x-catdai-node": "mac" } : {}),
    },
  })) } };
tree = render();
rows = nodes(tree, (node) => node.type === "tr" && node.props.role === "button");
assert.equal(textOf(nodes(rows[0], (node) => node.type === "td")[2]), "pi, mac, curiosity");
assert(nodes(tree, (node) => node.type === "th" && textOf(node) === "API").length > 0);
rows[0].props.onClick();
tree = render();
rows = nodes(tree, (node) => node.type === "tr" && node.props.role === "button");
assert.deepEqual(rows.slice(1).map((row) => textOf(nodes(row, (node) => node.type === "td")[2])),
  ["pi", "mac", "curiosity"], "nested calls show their own worker rather than just the group summary");
assert(nodes(tree, (node) => node.type === "td" && node.props.colSpan === 6).length > 0);
slots[2] = { ...slots[2], externalApiUsage: { ...slots[2].externalApiUsage, events: historical } };
assert(textOf(render()).includes("Not recorded"), "older logs do not invent a worker identity");
console.log("Admin API column passed: serving host, attempted host, multiple workers and unknown history.");

const cachedSearch = { id: 900, lookup_id: crypto.randomUUID(), search_type: "address",
  search_address: query, lookup_source: "cache", result_type: "full_data", user_name: "Cached visitor",
  created_at: "2026-10-22T16:00:00Z" };
let cachedGroups = groupExternalApiEvents([], "all", [cachedSearch]);
assert.equal(cachedGroups.length, 1);
assert.equal(cachedGroups[0].query, query);
assert.equal(cachedGroups[0].events.length, 0, "cache hits do not fabricate worker calls");
assert.equal(cachedGroups[0].success, 0);
assert.equal(groupExternalApiEvents([], "success", [cachedSearch]).length, 1);
assert.equal(groupExternalApiEvents([], "failure", [cachedSearch]).length, 0);
assert.equal(groupExternalApiEvents([], "success", [{ ...cachedSearch, result_type: "error" }]).length, 0,
  "a failure after cache retrieval is not shown as a successful cached search");
assert.equal(groupExternalApiEvents([], "success", [{ ...cachedSearch, result_type: "no_data" }]).length, 0);
const cachedNumber = { ...cachedSearch, id: 901, lookup_id: null, search_type: "number",
  cadastral_number: "0100106.131.01.097" };
assert.equal(groupExternalApiEvents([], "all", [cachedNumber])[0].query, cachedNumber.cadastral_number);
const secondary = { ...recorded[2], response_headers: { ...recorded[2].response_headers,
  "x-catdai-lookup-id": cachedSearch.lookup_id } };
cachedGroups = groupExternalApiEvents([secondary], "all", [cachedSearch]);
assert.equal(cachedGroups.length, 1, "cached primary and linked secondary calls share one row");
assert.equal(cachedGroups[0].events.length, 1);
assert.equal(groupExternalApiEvents([secondary], "all", [cachedNumber]).length, 2,
  "cache rows without search IDs never guess a match by address or timing");
assert.equal(groupExternalApiEvents([], "all", [{ ...cachedSearch, lookup_source: "api" }]).length, 0);

slots[2] = { ...slots[2], externalApiUsage: { total: 0, events: [], cachedSearches: [cachedSearch], byService: {} } };
tree = render();
rows = nodes(tree, (node) => node.type === "tr" && node.props.role === "button");
assert.equal(rows.length, 1, "cache-only activity remains visible even with zero external calls");
assert.equal(textOf(nodes(rows[0], (node) => node.type === "td")[2]), "Cached");
assert(/0\s+calls/.test(textOf(rows[0])));
assert(textOf(rows[0]).includes("Cached visitor"));
assert(!nodes(tree, (node) => node.type === "button" && node.props["aria-label"]?.startsWith("Delete API log")).length,
  "cached search rows cannot delete worker logs or change their counters");
rows[0].props.onKeyDown({ key: "Enter", preventDefault() {} });
assert(textOf(render()).includes("Loading search details"), "cached rows open existing saved-search details");
slots[2] = { ...slots[2], externalApiUsage: { ...slots[2].externalApiUsage, total: 1, events: [secondary] } };
tree = render();
rows = nodes(tree, (node) => node.type === "tr" && node.props.role === "button");
assert.equal(rows.length, 2, "the expanded cached search contains one secondary worker call");
assert.equal(textOf(nodes(rows[1], (node) => node.type === "td")[2]), "pi");
assert.equal(textOf(nodes(rows[0], (node) => node.type === "td")[2]), "Cached, pi",
  "a cached primary still identifies the worker used for secondary data");
console.log("Cached API rows passed: cache-only activity, linked secondary calls, filters, safe grouping and saved details.");

// Daily aggregates include history beyond the latest 200 event details.
const searchQueries = [];
let legacySearchSchema = false;
mocks["@/lib/supabase-admin"] = { supabaseAdmin: { from(table) {
  assert.equal(table, "cadastru_search_events");
  const query = { table };
  searchQueries.push(query);
  const builder = {
    select(columns) { query.columns = columns; return builder; },
    is(column, value) { assert.equal(column, "duplicate_of"); assert.equal(value, null); return builder; },
    gte(column, value) { query.since = [column, value]; return builder; },
    order() { return builder; },
    range() { return legacySearchSchema && query.columns.includes("lookup_id")
      ? { data: null, error: { code: "42703", message: "column lookup_id does not exist" } }
      : { data: [legacySearchSchema ? { ...cachedSearch, lookup_id: undefined } : cachedSearch], error: null }; },
  };
  return builder;
} } };
mocks["@/lib/admin-auth"] = { requireAdminApiAuth: () => null };
// Category hydration is exercised by test-cadastru-result-categories.mjs.
mocks["@/lib/admin-cadastru-result-categories"] = { loadCadastruResultCategories: async (rows) => rows };
mocks["@/lib/admin-guest-visitors"] = { loadGuestVisitors: async () => new Map() };
mocks["@/lib/admin-cadastru-favorites"] = { loadCadastruFavorites: async (rows) => rows };
mocks["@/lib/admin-cadastru-suggestion-activity"] = { countCadastruSuggestionRecoveries: async () => 0, loadCadastruSuggestionActivity: async (rows) => rows };
mocks["@/lib/cadastru-share-statistics"] = { loadCadastruShareStatistics: async (rows) => rows };
mocks["next/server"] = { NextResponse: {} };
const { buildExternalApiUsageStats, fetchCadastruSearchEvents, buildCadastruSearchStats } = await load("src/app/api/admin/stats/route.js",
  "\nexport { buildExternalApiUsageStats, fetchCadastruSearchEvents, buildCadastruSearchStats };");
const since = "2026-10-21T21:00:00Z";
assert.equal((await fetchCadastruSearchEvents({ since }))[0].lookup_id, cachedSearch.lookup_id);
assert.deepEqual(searchQueries[0].since, ["created_at", since], "cache history uses the selected period");
assert(searchQueries[0].columns.includes("lookup_id"));
legacySearchSchema = true;
assert.equal((await fetchCadastruSearchEvents({ since })).length, 1, "older schema still supplies cached searches");
assert(!searchQueries.at(-1).columns.includes("lookup_id"));
const daily = [
  { service: "cadastru_address", status: "success", count: 300 },
  { service: "cadastru_address", status: "failure", count: 3 },
  { service: "cadastru_number", status: "failure", count: "2" },
  { service: "cadastru_nearby", status: "failure", count: 7 },
  { service: "999_listing", status: "failure", count: 4 },
];
const usage = buildExternalApiUsageStats(daily, { available: true, rows: recorded });
assert.equal(usage.total, 316, "all worker calls remain counted");
assert.equal(usage.success, 300);
assert.equal(usage.failure, 5, "only address/number failures enter the key failed counter");
assert.equal(usage.otherFailure, 11, "secondary and listing errors remain separately visible");
assert.equal(usage.byService.cadastru_nearby.failure, 7, "raw per-service diagnostics stay intact");
assert.equal(usage.total, usage.success + usage.failure + usage.otherFailure);
assert.equal(buildExternalApiUsageStats(daily, { available: false, rows: [] }).failure, 5,
  "aggregate-only history uses the same classification when event details are unavailable");
assert.equal(buildExternalApiUsageStats([], { available: true, rows: [] }).failure, 0);
console.log("Admin API failure totals passed: primary failures, other errors, historical totals and unavailable details.");

const withCache = buildExternalApiUsageStats(daily, { available: true, rows: recorded },
  [cachedSearch, { ...cachedSearch, id: 902, lookup_source: "api" }]);
assert.equal(withCache.cachedSearches.length, 1);
assert.equal(withCache.total, usage.total, "cached searches do not increase API totals");
assert.equal(withCache.success, usage.success);
assert.equal(withCache.failure, usage.failure);
assert.equal(buildExternalApiUsageStats([], { available: true, rows: [] },
  Array.from({ length: 205 }, (_, id) => ({ ...cachedSearch, id }))).cachedSearches.length, 200,
  "the response bounds cached history independently of worker logs");
console.log("Cached stats query passed: search IDs, selected period, old schema fallback and unchanged API counters.");

const propertyCounts = buildCadastruSearchStats([
  { search_type: "address", search_request: { apartment_number: "12" }, result_type: "error" },
  { search_type: "address", search_address: "Chișinău, str. Test 10, ap. 5", result_type: "land_only" },
  { search_type: "address", cadastral_number: "0100201.999.01.0101", lookup_source: "cache" },
  { search_type: "number", cadastral_number: "010020199901101", result_type: "no_data" },
  { search_type: "number", cadastral_number: "1014203.418", lookup_source: "cache" },
  { search_type: "number", cadastral_number: "1014203418", result_type: "error" },
  { search_type: "address", result_type: "land_only" },
  { search_type: "address", result_type: "apartment_only" },
  { search_type: "address", result_type: "no_data" },
  { search_type: "number", cadastral_number: "0100201.999.01", result_type: "land_only" },
], {}).byPropertyType;
assert.equal(propertyCounts.apartment.total, 4, "explicit apartment requests include failed attempts and cached journeys");
assert.equal(propertyCounts.apartment.address, 3);
assert.equal(propertyCounts.apartment.number, 1);
assert.equal(propertyCounts.land.total, 3, "parcel numbers and land-only address results identify land searches");
assert.equal(propertyCounts.land.address, 1);
assert.equal(propertyCounts.land.number, 2);
assert.equal(propertyCounts.land.total + propertyCounts.apartment.total, 7,
  "building-only and untyped searches are not guessed; apartment requests never become land fallbacks");
console.log("Property search counts passed: request intent, legacy labels, parcel/unit numbers, cache, failures and unknown types.");

const weekNow = new Date("2026-11-04T12:00:00Z");
const week = periods.namespace.adminPeriod("week", weekNow);
const addressSearch = { ...cachedSearch, search_address: "Chișinău, str Test 10 ap 5", user_id: "a" };
const activity = [
  ...Array.from({ length: 52 }, (_, index) => ({ ...addressSearch, id: index + 1, created_at: "2026-11-03T22:05:00Z" })),
  { ...addressSearch, id: 53, search_address: " CHIȘINĂU, str  Test 10 ap 5 ", result_type: "no_data", created_at: "2026-11-03T21:55:00Z" },
  { ...addressSearch, id: 54, search_address: "Chișinău, str Test 10 ap 6", result_type: "error", created_at: "2026-11-02T21:00:00Z" },
  { ...cachedNumber, id: 55, user_id: "b", result_type: "address_only", created_at: "2026-11-02T21:00:00Z" },
  { ...cachedNumber, id: 56, user_id: "b", cadastral_number: "010010613101097", result_type: "no_data", created_at: "2026-11-02T21:00:00Z" },
  { ...addressSearch, id: 57, user_id: null, result_type: "apartment_only", created_at: "2026-10-28T13:00:00Z" },
  { ...addressSearch, id: 58, user_id: "c", search_address: null, result_type: null, created_at: "2026-10-28T13:00:00Z" },
];
const searchStats = buildCadastruSearchStats(activity, {}, week, weekNow);
assert.equal(searchStats.total, 58);
assert.equal(searchStats.recent.length, 50);
assert.equal(searchStats.averageDaily, 58 / 7, "rolling week averages over seven days despite two partial calendar dates");
assert.equal(searchStats.averageUniquePerAccount, 1.5, "repeats collapse per account, including undotted numbers and address formatting");
assert.equal(searchStats.daily.length, 8);
assert.equal(searchStats.daily[0].day, "2026-10-28");
assert.equal(searchStats.daily.at(-1).day, "2026-11-04");
assert.equal(searchStats.daily.at(-1).count, 52, "all events after local midnight count, beyond the visible table");
assert.equal(searchStats.daily.at(-2).count, 1);
assert.equal(searchStats.daily.find(({ day }) => day === "2026-10-31").count, 0);
const previousMonth = periods.namespace.adminPeriod("previous_month", weekNow);
const emptyMonth = buildCadastruSearchStats([], {}, previousMonth, weekNow);
assert.equal(emptyMonth.daily.length, 31, "calendar buckets survive the fall DST change");
assert.equal(emptyMonth.daily.at(-1).day, "2026-10-31", "the exclusive month end does not add the first of this month");
assert.equal(emptyMonth.averageDaily, 0);
assert.equal(emptyMonth.averageUniquePerAccount, null);

const correctedAddress = 'Bălți, str Tudor Vladimirescu 6 ap 16';
const suggestionRetryId = crypto.randomUUID();
const recoveredEvent = { ...recorded[0], status: 'failure', suggestion_recovery: {
  clicked_at: '2026-11-02T08:23:00Z', recovered_at: '2026-11-02T08:23:01Z',
  resolved_address: correctedAddress, retry_lookup_id: suggestionRetryId, lookup_source: 'cache',
} };
const suggestionRetryEvent = { ...recorded[0], id: 999, created_at: '2026-11-02T08:23:01Z',
  response_headers: { ...recorded[0].response_headers, 'x-catdai-lookup-id': suggestionRetryId } };
const suggestionGroups = groupExternalApiEvents([recoveredEvent, suggestionRetryEvent]);
assert.equal(suggestionGroups.find(g => g.events.includes(recoveredEvent)).outcome, 'recovered');
assert.equal(suggestionGroups.find(g => g.events.includes(suggestionRetryEvent)).suggestion_activity.role, 'retry');
assert.equal(groupExternalApiEvents([recoveredEvent], 'failure').length, 1, 'raw worker failure filter retains recovered attempts');
assert.equal(groupExternalApiEvents(legacyCalls)[0].outcome, 'success', 'secondary errors do not make the primary fail');
const copiedRetry = { ...suggestionRetryEvent, visitor: { device_id: 'other-browser' } };
const isolated = groupExternalApiEvents([{ ...recoveredEvent, visitor: { device_id: 'original-browser' } }, copiedRetry]);
assert.equal(isolated.find(g => g.events.includes(copiedRetry)).suggestion_activity, null, 'copied lookup IDs do not borrow click activity');
slots[2] = { ...slots[2], externalApiUsage: { total: 2, events: [recoveredEvent, suggestionRetryEvent], byService: {} } };
tree = render();
rows = nodes(tree, node => node.type === 'tr' && node.props.role === 'button');
assert.equal(rows.length, 2);
assert(textOf(tree).includes('Recovered with suggestion') && textOf(tree).includes('From suggestion'));
assert(textOf(tree).includes(correctedAddress), 'collapsed groups display the full correction, including house and apartment');
const selectedEvent = { ...recoveredEvent, suggestion_recovery: { ...recoveredEvent.suggestion_recovery, recovered_at: undefined } };
slots[2] = { ...slots[2], externalApiUsage: { total: 1, events: [selectedEvent], byService: {} } };
tree = render();
assert(textOf(tree).includes('Suggestion selected'));
assert(textOf(tree).includes('No successful retry recorded'));
assert(!textOf(tree).includes('Recovered with suggestion'), 'selection alone never claims recovery');
console.log('Collapsed API suggestion activity passed: recovery, selection, retry origin, full address and browser isolation.');

const lateFailure = { ...recoveredEvent, suggestion_recovery: undefined, id: 1000,
  created_at: '2026-11-02T08:24:00Z' };
const earlierSuccess = { ...lateFailure, id: 1001, status: 'success', created_at: '2026-11-02T08:23:00Z' };
assert.equal(groupExternalApiEvents([earlierSuccess, lateFailure])[0].outcome, 'failure',
  'an earlier success cannot hide a later failed primary');
assert.equal(groupExternalApiEvents([{ ...lateFailure, created_at: '2026-11-02T08:22:00Z' }, earlierSuccess])[0].outcome, 'recovered',
  'a later successful primary recovers the same lookup');

nodes(render(), (node) => node.props?.label === "External API")[0].props.onClick();
slots[2] = { periodLabel: "Last week", cadastruSearches: { ...searchStats, recoveredCount: 1 } };
assert(!textOf(render()).includes("Daily usage"), "the Cadastru summary starts collapsed");
nodes(render(), (node) => node.props?.label === "Cadastru Searches")[0].props.onClick();
tree = render();
assert(textOf(tree).includes("Last week") && textOf(tree).includes("Daily usage"));
const dailyTiles = nodes(tree, (node) => node.type === "time");
assert.equal(dailyTiles.length, 8);
assert.equal(dailyTiles[0].props.dateTime, "2026-10-28");
assert.equal(dailyTiles.at(-1).props.dateTime, "2026-11-04");
assert.equal(nodes(tree, (node) => node.props?.label === "Avg. unique searches")[0].props.value, "1,5");
assert.equal(textOf(nodes(tree, (node) => node.props?.label === "Successful")[0].props.value), "54");
const unsuccessfulCard = nodes(tree, (node) => node.props?.label === "Unsuccessful")[0];
assert.equal(textOf(unsuccessfulCard.props.value), "3");
assert.equal(textOf(unsuccessfulCard.props.detail).replace(/\s+/g, " "), "1 error · 2 no data · 1 recovered");
assert(nodes(unsuccessfulCard.props.detail, (node) => node.props?.className?.includes("text-orange-700")).length);
slots[2] = { periodLabel: "Previous month", cadastruSearches: emptyMonth };
tree = render();
assert.equal(nodes(tree, (node) => node.type === "time").length, 31, "the open summary updates when the period response changes");
assert.equal(nodes(tree, (node) => node.props?.label === "Avg. per day")[0].props.value, "0");
console.log("Cadastru usage summary passed: period boundaries, zero days, full search history, account deduplication and expanded metrics.");
