// Isolated dashboard checks; no network or live database writes.
// pnpm exec node --experimental-vm-modules scripts/test-admin-user-stats.mjs
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import vm from "node:vm";

let now = Date.parse("2026-10-18T10:00:00Z");
class FixedDate extends Date {
  constructor(...args) { super(...(args.length ? args : [now])); }
  static now() { return now; }
}
let authorized = true;
let activityError = null;
let missingStats = false;
let failingUserPage = null;
let pdfCountError = null;
let mapBuildingClickCountError = null;
let exampleClickError = null;
const pdfDates = [
  "2026-08-31T20:59:59.000Z",
  "2026-08-31T21:00:00.000Z",
  "2026-09-30T21:00:00.000Z",
  "2026-10-17T20:59:59.000Z",
  "2026-10-17T21:00:00.000Z",
  "2026-10-18T08:00:00.000Z",
];
const mapBuildingClickDates = [
  "2026-08-31T20:59:59.000Z",
  "2026-08-31T21:00:00.000Z",
  "2026-10-11T09:59:59.999Z",
  "2026-10-11T10:00:00.000Z",
  "2026-10-17T21:00:00.000Z",
];
let users = [
  { id: "returning", created_at: "2026-09-01T12:00:00Z" },
  { id: "new", created_at: "2026-10-17T21:00:00Z" },
  { id: "yesterday", created_at: "2026-10-17T20:59:59Z" },
  { id: "never-visited", created_at: "2026-08-01T12:00:00Z" },
];
const activityQueries = [];
const json = (data, { status = 200 } = {}) => Response.json(data, { status });
const mocks = {
  "next/server": { NextResponse: { json } },
  "@/lib/admin-guest-visitors": { loadGuestVisitors: async () => new Map() },
  "@/lib/admin-auth": { requireAdminApiAuth: () => authorized ? null : json({ error: "Unauthorized" }, { status: 401 }) },
  "@/lib/admin-cadastru-favorites": { loadCadastruFavorites: async (rows) => rows },
  "@/lib/cadastru-share-statistics": { loadCadastruShareStatistics: async (rows) => rows },
  "@/lib/supabase-admin": {
    supabaseAdmin: {
      auth: { admin: { listUsers: async ({ page, perPage }) => page === failingUserPage
        ? { data: null, error: { message: "User read failed" } }
        : { data: { users: users.slice((page - 1) * perPage, page * perPage) } } } },
      async rpc(name, args) {
        if (name === "admin_external_api_usage_since") return { data: [], error: null };
        if (name === "admin_cadastru_example_click_stats") {
          const rows = [
            { date: "2026-09-10T12:00:00.000Z", path: "/cadastru" },
            { date: "2026-10-17T20:59:59.999Z", path: "/cadastru" },
            { date: "2026-10-17T21:00:00.000Z", path: "/cadastru" },
            { date: "2026-10-18T09:00:00.000Z", path: "/" },
          ];
          const counts = new Map();
          for (const { date, path } of rows) {
            if ((args.p_since && date < args.p_since) || (args.p_until && date >= args.p_until)) continue;
            counts.set(path, (counts.get(path) || 0) + 1);
          }
          return {
            data: Array.from(counts, ([source_path, count]) => ({ source_path, click_count: String(count) })),
            error: exampleClickError,
          };
        }
        assert.equal(name, "admin_active_user_stats");
        activityQueries.push(args);
        const today = args.p_since === "2026-10-17T21:00:00.000Z";
        return { data: missingStats ? [] : [{
          active_users: today ? 5 : 6,
          new_registered_users: today ? 1 : args.p_since ? 2 : 4,
          old_registered_users: today ? 1 : args.p_since ? 1 : 0,
        }], error: activityError };
      },
      from(table) {
        const query = { filters: [] };
        const builder = {
          select(columns, options) { Object.assign(query, { columns, options }); return builder; },
          gte(column, value) { query.filters.push([column, ">=", value]); return builder; },
          lt(column, value) { query.filters.push([column, "<", value]); return builder; },
          is() { return builder; },
          in() { return builder; },
          eq() { return builder; },
          order() { return builder; },
          range() { return builder; },
          then(resolve, reject) {
            const result = { data: [], count: 0, error: null };
            if (table === "cadastru_pdf_events" || table === "cadastru_map_building_clicks") {
              assert.equal(query.options?.count, "exact");
              assert.equal(query.options?.head, true);
              const dates = table === "cadastru_pdf_events" ? pdfDates : mapBuildingClickDates;
              result.count = dates.filter((date) => query.filters.every(([column, op, value]) => {
                assert.equal(column, "created_at");
                return op === ">=" ? date >= value : date < value;
              })).length;
              result.error = table === "cadastru_pdf_events" ? pdfCountError : mapBuildingClickCountError;
            }
            return Promise.resolve(result).then(resolve, reject);
          },
        };
        return builder;
      },
    },
  },
};
const context = vm.createContext({ console: { error() {} }, Date: FixedDate });
const periods = new vm.SourceTextModule(await fs.readFile("src/lib/admin-periods.js", "utf8"), { context });
await periods.link(() => { throw new Error("Unexpected period dependency"); });
await periods.evaluate();
mocks["@/lib/admin-periods"] = periods.namespace;
mocks["@/lib/admin-cadastru-suggestion-activity"] = { countCadastruSuggestionRecoveries: async () => 0, loadCadastruSuggestionActivity: async (rows) => rows };
mocks["@/lib/admin-cadastru-result-categories"] = { loadCadastruResultCategories: async (rows) => rows };
const route = new vm.SourceTextModule(await fs.readFile("src/app/api/admin/stats/route.js", "utf8"), { context });
await route.link((id) => {
  const mock = mocks[id];
  assert.ok(mock, `Unexpected import: ${id}`);
  return new vm.SyntheticModule(Object.keys(mock), function () {
    for (const [key, value] of Object.entries(mock)) this.setExport(key, value);
  }, { context });
});
await route.evaluate();
const get = (params = "period=day&fresh=1") => route.namespace.GET({ nextUrl: new URL(`https://catdai.md/api/admin/stats?${params}`) });

authorized = false;
assert.equal((await get()).status, 401);
assert.equal(activityQueries.length, 0);
authorized = true;
let response = await (await get()).json();
assert.equal(response.activeUsers, 5, "Total includes anonymous visitors and registered users");
assert.equal(response.newUsers, 1, "New registrations use local midnight");
assert.equal(response.oldUsers, 1, "Returning registered users are shown separately");
assert.equal(response.totalUsers, 4, "Total users includes every registration");
assert.equal(response.cadastruSearches.total, 0, "PDF generation does not add searches");
assert.equal(response.cadastruSearches.pdfCount, 2, "Today counts PDFs from Chișinău midnight");
assert.equal(response.cadastruSearches.mapBuildingClickCount, 1, "Today counts building clicks from Chișinău midnight");
assert.deepEqual(response.cadastruExampleClicks, {
  total: 2,
  bySource: [{ sourcePath: "/cadastru", count: 1 }, { sourcePath: "/", count: 1 }],
});
assert.equal("dailyActiveUsers" in response, false, "Chart data loads independently of dashboard statistics");
assert.deepEqual(JSON.parse(JSON.stringify(activityQueries.at(-1))), {
  p_since: "2026-10-17T21:00:00.000Z",
}, "Aggregate every visitor with the selected local-midnight cutoff");
for (const period of ["week", "month", "previous_month", "all"]) {
  response = await (await get(`period=${period}&fresh=1`)).json();
  assert.equal(response.activeUsers, 6);
  assert.equal(response.newUsers, period === "all" ? 4 : 2);
  assert.equal(response.oldUsers, period === "all" ? 0 : 1);
  assert.equal(response.totalUsers, 4);
  assert.equal(response.cadastruSearches.pdfCount, { week: 3, month: 4, previous_month: 1, all: 6 }[period]);
  assert.equal(response.cadastruSearches.mapBuildingClickCount, { week: 2, month: 3, previous_month: 1, all: 5 }[period]);
  assert.equal(response.cadastruExampleClicks.total, { week: 3, month: 3, previous_month: 1, all: 4 }[period]);
}
await get("period=previous_month&fresh=1");
assert.deepEqual(JSON.parse(JSON.stringify(activityQueries.at(-1))), {
  p_since: "2026-08-31T21:00:00.000Z", p_until: "2026-09-30T21:00:00.000Z",
}, "Previous month sends both boundaries to the active-user RPC");
pdfCountError = { message: "PDF statistics query failed" };
response = await (await get()).json();
assert.equal(response.cadastruSearches.pdfCount, null, "A failed PDF count is unavailable");
assert.equal(response.cadastruSearches.total, 0, "Search statistics still load after a PDF count failure");
pdfCountError = null;
mapBuildingClickCountError = { message: "Map click statistics query failed" };
response = await (await get()).json();
assert.equal(response.cadastruSearches.mapBuildingClickCount, null, "A failed map click count is unavailable");
assert.equal(response.cadastruSearches.pdfCount, 2);
assert.equal(response.cadastruSearches.total, 0, "Map clicks do not add searches");
mapBuildingClickCountError = null;
exampleClickError = { message: "Example clicks RPC unavailable" };
response = await (await get()).json();
assert.equal(response.cadastruExampleClicks, null, "An unavailable example count cannot look like zero");
assert.equal(response.cadastruSearches.mapBuildingClickCount, 1, "Other stats still load");
exampleClickError = null;
activityError = { message: "Activity read failed" };
assert.equal((await (await get()).json()).activeUsers, null, "Read failure cannot appear as zero");
assert.equal((await (await get()).json()).newUsers, null);
assert.equal((await (await get()).json()).oldUsers, null);
activityError = null;
assert.equal((await (await get()).json()).activeUsers, 5, "Hard refresh recovers after a failure");
missingStats = true;
assert.equal((await (await get()).json()).activeUsers, null, "Missing aggregation cannot appear as zero");
missingStats = false;
users = Array.from({ length: 1001 }, (_, index) => ({ id: String(index), created_at: "2026-10-18T09:00:00Z" }));
response = await (await get()).json();
assert.equal(response.totalUsers, 1001);
assert.equal(response.newUsers, 1, "The breakdown comes from eligible active accounts, not every auth account");
failingUserPage = 2;
assert.equal((await get()).status, 500, "A failed user page cannot return partial registration totals");
failingUserPage = null;
for (const [date, midnight] of [
  ["2026-03-29T10:00:00Z", "2026-03-28T22:00:00.000Z"],
  ["2026-10-25T10:00:00Z", "2026-10-24T21:00:00.000Z"],
]) {
  now = Date.parse(date);
  assert.equal((await (await get()).json()).periodSince, midnight, "Today remains correct on DST transition dates");
}
now = Date.parse("2026-10-18T20:59:59Z");
await get("period=day");
now += 2000;
assert.equal((await (await get("period=day")).json()).periodSince, "2026-10-18T21:00:00.000Z", "Cached Today counts reset across local midnight");
now = Date.parse("2026-10-31T21:59:30Z");
await get("period=month");
await get("period=previous_month");
now += 60000;
assert.equal((await (await get("period=month")).json()).periodSince, "2026-10-31T22:00:00.000Z");
assert.equal((await (await get("period=previous_month")).json()).periodSince, "2026-09-30T21:00:00.000Z");
console.log("Admin user stats checks passed.");
