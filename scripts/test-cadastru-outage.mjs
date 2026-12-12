// Isolated outage recovery/credit/storage regressions. No network or live database writes.
// pnpm exec node --experimental-vm-modules scripts/test-cadastru-outage.mjs
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import vm from "node:vm";
import crypto from "node:crypto";
import path from "node:path";
import * as validation from "../src/lib/validation.js";

const deferredRefreshes = [];
async function flushRefreshes() { while (deferredRefreshes.length) await deferredRefreshes.shift()(); }
const cache = new Map();
const tables = { cadastru_records: [], cadastru_address_aliases: [], external_api_usage_events: [], cadastru_public_transport: [], cadastru_nearby: [], cadastru_buildings: [], cadastru_building_addresses: [], cadastru_municipal_reports: [] };
let persistEnabled = true;
const clone = (value) => JSON.parse(JSON.stringify(value));
const supabaseAdmin = {
  rpc: async () => ({ error: null }),
  from(table) {
    const filters = [];
    let operation = "select", values, conflictKey = "address_key", limit = Infinity;
    const query = {
      select() { return query; },
      eq(key, value) { filters.push((row) => row[key] === value); return query; },
      gte(key, value) { filters.push((row) => row[key] >= value); return query; },
      lt(key, value) { filters.push((row) => row[key] < value); return query; },
      like(key, value) {
        const pattern = new RegExp(`^${value.replace(/\./g, "\\.").replace(/_/g, ".").replace(/%/g, ".*")}$`);
        filters.push((row) => pattern.test(row[key])); return query;
      },
      is(key, value) { filters.push((row) => (row[key] ?? null) === value); return query; },
      limit(value) { limit = value; return query; },
      insert(value) { operation = "insert"; values = value; return query; },
      update(value) { operation = "update"; values = value; return query; },
      upsert(value, options = {}) { operation = "upsert"; values = value; conflictKey = options.onConflict || "address_key"; return query; },
      then(resolve, reject) {
        try {
          let rows = tables[table].filter((row) => filters.every((filter) => filter(row)));
          if (operation === "insert") {
            const row = { id: tables[table].length + 1, saved_at: new Date().toISOString(), ...clone(values), ...(values.cadastral_number ? { cadastral_number_digits: values.cadastral_number.replace(/\D/g, "") } : {}) };
            tables[table].push(row); rows = [row];
          }
          if (operation === "update") rows.forEach((row) => Object.assign(row, clone(values)));
          if (operation === "upsert") {
            let row = tables[table].find((item) => item[conflictKey] === values[conflictKey]);
            if (row) Object.assign(row, clone(values));
            else { row = clone(values); tables[table].push(row); }
            rows = [row];
          }
          return Promise.resolve({ data: clone(rows.slice(0, limit)), error: null }).then(resolve, reject);
        } catch (error) { return Promise.reject(error).then(resolve, reject); }
      },
    };
    return query;
  },
};
const baseMocks = {
  "@/lib/statistics-context": { getStatisticsVisitor: () => null, getStatisticsUserId: () => null, shouldCollectStatistics: () => true, withStatisticsContext: handler => handler },
  "node:crypto": { default: crypto },
  "@/lib/runtime-persistence": { shouldPersistRuntimeData: () => persistEnabled },
  "@/lib/supabase-admin": { supabaseAdmin },
  "@/lib/validation": { ...validation, matchDistrict: () => null },
  "@/lib/cache": {
    getSharedCacheClient: async () => null,
    getSharedCache: async (key) => cache.has(key) ? { value: clone(cache.get(key)) } : null,
    setSharedCache: async (key, value, ttl) => {
      assert(ttl > 0 && ttl <= 180 * 86400); cache.set(key, clone(value)); return true;
    },
  },
};
async function load(entry, extraMocks = {}, globals = {}) {
  const context = vm.createContext({ console, Date, URL, URLSearchParams, Request, Response, Headers, AbortSignal, Buffer, setTimeout, clearTimeout, process, ...globals });
  const modules = new Map(), mocks = { ...baseMocks, ...extraMocks };
  if (mocks["@/lib/cadastru-records"]) mocks["@/lib/cadastru-records"] = { persistCadastruRecord: async () => { throw new Error("Unexpected number persistence"); }, ...mocks["@/lib/cadastru-records"] };
  if (mocks["@/lib/cadastru-external-api"]) mocks["@/lib/cadastru-external-api"] = { fetchExternalCadastralData: async () => { throw new Error("Unexpected number refresh"); }, ...mocks["@/lib/cadastru-external-api"] };
  if (mocks["next/server"]) mocks["next/server"] = { after: callback => deferredRefreshes.push(callback), ...mocks["next/server"] };
  async function moduleFor(id) {
    if (modules.has(id)) return modules.get(id);
    let loadedModule;
    if (mocks[id]) {
      const exports = mocks[id];
      loadedModule = new vm.SyntheticModule(Object.keys(exports), function () {
        for (const [key, value] of Object.entries(exports)) this.setExport(key, value);
      }, { context });
    } else {
      const file = id.startsWith("@/") ? `src/${id.slice(2)}.js` : id;
      const source = await fs.readFile(file, "utf8");
      loadedModule = file.endsWith(".json")
        ? new vm.SyntheticModule(["default"], function () { this.setExport("default", JSON.parse(source)); }, { context })
        : new vm.SourceTextModule(source, { context, identifier: file });
    }
    modules.set(id, loadedModule);
    return loadedModule;
  }
  const loadedModule = await moduleFor(entry);
  // Let the VM link the whole graph once, including shared dependencies.
  await loadedModule.link((specifier, parent) => moduleFor(specifier.startsWith(".")
    ? path.posix.normalize(path.posix.join(path.posix.dirname(parent.identifier), specifier)) : specifier));
  await loadedModule.evaluate();
  return loadedModule.namespace;
}

const number = "3126213.009";
const shape = { type: "Polygon", coordinates: [[[28, 47], [28.01, 47], [28.01, 47.01], [28, 47]]] };
const partial = { status: "success", cadastral_number: number, source: "geodata_wfs",
  registry_unavailable: true, partial: true, building: {}, apartment: {}, form_fields: {}, buildings: [],
  lands: [{ cadastral_number: number, area_m2: "1000", partial: true,
    object_type: "Teren", traffic_intensity: "medie", utilities: { water: "Da", gas: "Nu" },
    map_location: { latitude: 47, longitude: 28 }, map_geometry: shape }] };
const complete = { ...partial, source: "cadastru_md_detail", lands: [{ ...partial.lands[0],
  address: "Orhei, str. Test 1", ownership_type: "Private" }] };
delete complete.partial; delete complete.registry_unavailable; delete complete.lands[0].partial;
let allowed = true, credits = 0, fetches = 0, workerPayload = partial, workerError;
let latestSearchEvent;
const overrides = {
  "next/server": { NextResponse: { json: (data, init) => Response.json(data, init) } },
  "@/lib/rate-limit": { rateLimit: () => ({ check: () => ({ allowed: true, remaining: 14 }) }) },
  "@/lib/access-tier": { resolveAccessTier: async () => ({ tier: "free", user_id: allowed ? "test-user" : null }) },
  "@/lib/paid-feature-usage": {
    checkFeatureAccess: async () => ({ allowed, reason: "no_credit" }),
    consumeFeatureCredit: async () => { credits++; return { allowed, reason: "no_credit" }; },
    makePaidFeatureUsageKey: (_feature, params) => JSON.stringify(params),
    buildFeatureCreditRequiredPayload: (_feature, reason) => ({ reason, purchase: { product_key: "cadastru_lookup_single" } }),
  },
  "@/lib/cadastru-search-events": { logCadastruSearchEvent: async (_request, _type, event) => {
    latestSearchEvent = event;
    return null;
  } },
  "@/lib/cadastru-external-api": { fetchExternalCadastralData: async () => {
    fetches++; if (workerError) throw workerError; return clone(workerPayload);
  } },
  "@/lib/cadastru-address-search": { fetchCadastruDetailData: async () => assert.fail("disabled local fallback") },
};
const route = await load("src/app/api/cadastral/route.js", overrides);
const storage = await load("@/lib/cadastru-records", overrides);
const caching = await load("@/lib/cadastru-cache");
const refresh = await load("@/lib/cadastru-refresh", overrides);
async function lookup(extra = {}) {
  return route.POST(new Request("http://localhost/api/cadastral", { method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ cadastral_number: number, search_context: "cadastru", search_type: "number", ...extra }) }));
}
let response = await lookup();
assert.equal(response.status, 200);
let data = await response.json();
assert.equal(data.registry_unavailable, true);
assert.equal(data.lands[0].area_m2, "1000");
assert.deepEqual(data.lands[0].map_geometry, shape);
assert.equal(credits, 0, "fresh verified outage data does not spend an unlock");
let row = tables.cadastru_records[0];
const initialExpiry = row.next_refresh_after;
assert.ok(Date.parse(initialExpiry) - Date.now() <= 300_000);
assert.ok(Date.parse(initialExpiry) - Date.now() > 290_000);
assert.equal(row.raw_payload.registry_unavailable, true);
assert.equal(row.raw_payload.lands[0].area_m2, "1000");
await lookup();
assert.equal(fetches, 1, "a fresh partial snapshot is reusable without repeated source calls");
assert.equal(credits, 0, "reading cached outage data also leaves credits untouched");
allowed = false;
data = await (await lookup()).json();
assert.equal(data.registry_unavailable, true, "preview retains the outage notice");
assert.equal(data.access_limit.purchase, null, "bare recovery has no purchase offer");
assert.equal(data.full_access, false);
assert.equal(data.locked_sections.map, true);
assert.notEqual(data.lands[0].area_m2, "1000", "existing preview masking is retained");
assert.deepEqual(data.lands[0].utilities, { water: "||||", gas: "||||" });
assert.equal(data.lands[0].traffic_intensity, "||||||||||");
assert.equal(data.lands[0].map_geometry, undefined, "preview never leaks geometry");
assert.equal(credits, 0);
allowed = true;
row.next_refresh_after = new Date(Date.now() - 1000).toISOString();
cache.clear();
workerError = Object.assign(new Error("Source offline"), { status: 503, code: "service_unavailable", fallbackEligible: true });
response = await lookup();
assert.equal(response.status, 200, "expired partial data is served before background refresh");
data = await response.json();
assert.equal(data.lands[0].area_m2, "1000");
assert.equal(data.data_freshness.property.stale, true);
await flushRefreshes();
assert.equal(credits, 0, "failed background refresh never consumes credits");
assert.equal(row.raw_payload.lands[0].area_m2, "1000");
workerError = null;
workerPayload = complete;
response = await lookup({ skip_cache: true });
assert.equal(response.status, 200);
data = await response.json();
assert.equal(data.registry_unavailable, undefined);
assert.equal(data.lands[0].ownership_type, "Private");
assert.deepEqual(data.lands[0].utilities, { water: "Da", gas: "Nu" });
assert.equal(data.lands[0].traffic_intensity, "medie");
assert.equal(credits, 1, "a recovered full result uses the existing unlock path");
row = tables.cadastru_records[0];
assert.ok(Date.parse(row.next_refresh_after) - Date.now() > 89 * 86400_000);
const fullDate = row.last_official_fetch_at, fullExpiry = row.next_refresh_after;
workerPayload = partial;
data = await (await lookup({ skip_cache: true })).json();
assert.equal(data.lands[0].ownership_type, "Private", "an outage never replaces richer saved registry fields");
assert.equal(row.last_official_fetch_at, fullDate);
assert.equal(row.next_refresh_after, fullExpiry, "outage lookup cannot renew the richer snapshot's dates");
assert.equal(await refresh.isUsableCadastruRefresh(partial, complete), true, "recovery can remove per-property partial flags");
assert.equal(await refresh.isUsableCadastruRefresh(complete, partial), false, "background outages cannot downgrade saved results");
persistEnabled = false;
cache.clear();
credits = 0;
data = await (await lookup({ skip_cache: true })).json();
assert.equal(data.registry_unavailable, true);
assert.equal(credits, 0);
const cached = await caching.readCadastruCache("number", number, { allowExpired: true });
assert.ok(Date.parse(cached.expiresAt) - Date.now() <= 300_000, "Redis-only recovery uses the same early refresh deadline");

workerPayload = { ...partial, lands: [{ ...partial.lands[0],
  address: "Orhei, str. Test 1", estimated_value_lei: "120000" }] };
allowed = false;
data = await (await lookup({ skip_cache: true })).json();
assert.equal(data.registry_unavailable, true, "a usable report retains its early refresh flag");
assert.equal(data.access_limit.purchase.product_key, "cadastru_lookup_single");
assert.match(data.lands[0].estimated_value_lei, /^\|+$/, "assessed value remains masked");
assert.equal(data.lands[0].address, "Orhei, str. Test 1", "number preview shows the sourced address");
assert.equal(credits, 0);
allowed = true;
data = await (await lookup()).json();
assert.equal(data.lands[0].estimated_value_lei, "120000");
assert.equal(data.lands[0].address, "Orhei, str. Test 1");
assert.equal(credits, 1, "a verified report uses the normal credit path despite optional registry failure");
persistEnabled = true;
const construction = "4801106.235.01";
const previous = { cadastral_number: construction, matched_address: "Glodeni, str. Alecu Russo 23",
  buildings: [{ cadastral_number: construction, construction_year: "1980", estimated_value_lei: "20 747" }] };
await storage.persistCadastruRecord(previous, { officialFetch: true });
const constructionRow = tables.cadastru_records.find(record => record.cadastral_number === construction);
const previousDate = constructionRow.last_official_fetch_at;
workerPayload = {
  status: "success", cadastral_number: construction, registry_unavailable: true, partial: true,
  lands: [{ cadastral_number: "4801106.235", area_m2: "1000", partial: true }],
  buildings: [
    { cadastral_number: "4801106.0235.01", construction_year: null, footprint_area_m2: "119", partial: true },
    { cadastral_number: "4801106.235.02", partial: true },
    { cadastral_number: "4801106.235.03", partial: true },
  ],
};
data = await (await lookup({ cadastral_number: construction })).json();
assert.equal(data.lands[0].cadastral_number, "4801106.235");
assert.equal(data.buildings.length, 3, "newly verified constructions are shown during a registry outage");
assert.equal(data.buildings[0].construction_year, "1980", "keep saved registry fields when the fresh field is missing");
assert.equal(data.buildings[0].footprint_area_m2, "119");
assert.equal(data.matched_address, previous.matched_address);
assert.equal(constructionRow.last_official_fetch_at, previousDate);
assert.ok(Date.parse(constructionRow.next_refresh_after) - Date.now() <= 300_000);
cache.clear();
const savedConstruction = await storage.getCadastruRecordByNumber(construction);
assert.equal(savedConstruction.payload.buildings.length, 3, "persist the same cards for repeat reads and reports");
workerPayload.buildings.pop();
data = await (await lookup({ cadastral_number: construction, skip_cache: true })).json();
assert.equal(data.buildings.length, 3, "a later outage cannot erase verified construction cards");
assert.equal(data.buildings[0].estimated_value_lei, "20 747");
assert.equal(constructionRow.last_official_fetch_at, previousDate);
allowed = false;
data = await (await lookup({ cadastral_number: construction })).json();
assert.equal(data.buildings.length, 3);
assert.notEqual(data.buildings[0].estimated_value_lei, "20 747", "preview masks retained registry values");

const parcel = "3153208.081";
const savedAddress = "22, Strada Luceafărul, Stăuceni, Municipiul Chișinău, MD-4839, Moldova";
await storage.persistCadastruRecord({ cadastral_number: parcel, source: "geodata_wfs", matched_address: savedAddress,
  lands: [{ cadastral_number: parcel, address: savedAddress, area_m2: "607" }] },
  { structuredAddress: { city: "Stăuceni" }, officialFetch: true });
const legacyParcelEntry = await caching.readCadastruCache("number", parcel);
delete legacyParcelEntry.city;
await caching.writeCadastruCache("number", parcel, legacyParcelEntry);
const beforeParcelLookups = fetches;
for (const cacheState of ["legacy cache", "warmed cache"]) {
  data = await (await lookup({ cadastral_number: parcel })).json();
  assert.equal(data.lands[0].address, savedAddress, cacheState);
  assert.equal(data.matched_address, savedAddress, cacheState);
  assert.match(data.lands[0].area_m2, /^\|+$/, cacheState);
}
assert.equal(fetches, beforeParcelLookups, "the saved address needs no provider lookup");
assert.equal((await caching.readCadastruCache("number", parcel)).city, "Stăuceni");
console.log("Parcel-number preview shows the full saved Stăuceni address.");
console.log("Outage checks passed: masking, purchase eligibility, early refresh, registry recovery and construction parcel upgrades.");

const danceniNumber = "5516110.0453";
const approximateLocation = "r-nul Ialoveni, sat. Dănceni, extravilan";
const legacyPortalResult = { cadastral_number: danceniNumber, partial: true,
  source: "eservicii_gov_md", address_source: "eservicii_gov_md", matched_address: approximateLocation,
  building: {}, apartment: {}, form_fields: {} };
const locationOnly = { cadastral_number: danceniNumber, partial: true, location_only: true,
  approximate_location: approximateLocation };
allowed = true;
const beforeLocationCredits = credits;
const beforeLocationRecords = tables.cadastru_records.length;
const beforeLocationAliases = tables.cadastru_address_aliases.length;
const locationCacheKey = caching.cadastruCacheKey("number", danceniNumber);
const addressKey = storage.normalizeCadastruAddressForDb(approximateLocation);
const addressCacheKey = caching.cadastruCacheKey("address", addressKey);

for (const payload of [locationOnly, legacyPortalResult]) {
  workerPayload = payload;
  const result = await lookup({ cadastral_number: danceniNumber });
  assert.equal(result.status, 200);
  assert.equal(result.headers.get("Cache-Control"), "private, no-store");
  assert.equal(latestSearchEvent.resultType, "error", "a location without property data counts as an error");
  data = await result.json();
  assert.equal(data.cadastral_number, danceniNumber);
  assert.equal(data.location_only, true);
  assert.equal(data.approximate_location, approximateLocation);
  assert.equal(data.matched_address, undefined);
  assert.equal(data.access_limit, undefined, "an approximate location has no purchase offer");

  const legacyEntry = { ...legacyParcelEntry, payload };
  await caching.writeCadastruCache("number", danceniNumber, legacyEntry);
  assert.equal(cache.has(locationCacheKey), false, "location-only data cannot enter Redis");
  assert.equal(await storage.persistCadastruRecord(payload, { officialFetch: true }), null);
  await storage.persistCadastruAddressResult(payload, { requestAddress: approximateLocation });
  assert.equal(cache.has(addressCacheKey), false);

  cache.set(locationCacheKey, legacyEntry);
  cache.set(addressCacheKey, legacyEntry);
  assert.equal(await storage.getCadastruRecordByNumber(danceniNumber, { allowExpired: true }), null);
  assert.equal(await storage.getCadastruRecordByAddress(approximateLocation, { allowExpired: true }), null);
  cache.delete(locationCacheKey);
  cache.delete(addressCacheKey);
}
assert.equal(credits, beforeLocationCredits, "the location-only result is free for callers with credit");
assert.equal(tables.cadastru_records.length, beforeLocationRecords, "no official record is written for location alone");
assert.equal(tables.cadastru_address_aliases.length, beforeLocationAliases, "no address alias is written for location alone");

const legacyFetchedAt = "2026-11-01T00:00:00.000Z";
const legacyExpiresAt = caching.cadastruExpiresAt();
await supabaseAdmin.from("cadastru_records").insert({
  cadastral_number: danceniNumber, source: legacyPortalResult.source, full_address: approximateLocation,
  raw_payload: legacyPortalResult, last_official_fetch_at: legacyFetchedAt, next_refresh_after: legacyExpiresAt,
});
await supabaseAdmin.from("cadastru_address_aliases").insert({
  address_key: addressKey, raw_payload: legacyPortalResult, fetched_at: legacyFetchedAt, expires_at: legacyExpiresAt,
});
assert.equal(await storage.getCadastruRecordByNumber(danceniNumber, { allowExpired: true }), null);
assert.equal(await storage.getCadastruRecordByAddress(approximateLocation, { allowExpired: true }), null);
assert.equal(cache.has(locationCacheKey), false, "a legacy row does not refill Redis");
assert.equal(cache.has(addressCacheKey), false);

const beforeLegacyLookup = fetches;
workerPayload = locationOnly;
data = await (await lookup({ cadastral_number: danceniNumber })).json();
assert.equal(fetches, beforeLegacyLookup + 1, "an old locality-only parcel is retried for map recovery");
assert.equal(data.location_only, true, "a map miss retains the available locality");
assert.equal(latestSearchEvent.resultType, "error", "a location-only result still counts as an error");
assert.equal(data.matched_address, undefined);
data = await (await lookup({ cadastral_number: danceniNumber, preview_origin: "address" })).json();
assert.equal(data.cadastral_number, undefined, "the address flow does not reveal a locked number");
assert.equal(fetches, beforeLegacyLookup + 2, "repeat searches retry the source");
assert.equal(await refresh.isUsableCadastruRefresh(complete, locationOnly), false);

workerError = Object.assign(new Error("Source offline"), { status: 503, code: "service_unavailable", fallbackEligible: true });
const danceniOutage = await lookup({ cadastral_number: danceniNumber });
assert.equal(danceniOutage.status, 503, "a source outage cannot fall back to the old locality");
workerError = null;
workerPayload = { ...partial, cadastral_number: danceniNumber, source: "geodata_fndg_wms",
  approximate_location: approximateLocation, lands: [{ ...partial.lands[0], cadastral_number: danceniNumber }] };
const beforeDanceniRecovery = fetches;
data = await (await lookup({ cadastral_number: danceniNumber })).json();
assert.equal(data.location_only, undefined);
assert.equal(data.lands[0].area_m2, "1000");
assert.equal(data.approximate_location, approximateLocation);
const recoveredRow = tables.cadastru_records.find((record) => record.cadastral_number === danceniNumber);
assert.equal(recoveredRow.source, "geodata_fndg_wms", "verified partial data replaces the old DB row");
assert.notEqual(recoveredRow.last_official_fetch_at, legacyFetchedAt);
data = await (await lookup({ cadastral_number: danceniNumber })).json();
assert.equal(data.lands[0].area_m2, "1000");
assert.equal(fetches, beforeDanceniRecovery + 1, "verified parcel data with a locality hint is reusable");

const leovaNumber = "5701212.054";
const leovaAddress = "r-nul Leova, or. Leova, str. Mihai Eminescu 70";
await storage.persistCadastruRecord({
  cadastral_number: leovaNumber, source: "eservicii_gov_md",
  address_source: "eservicii_gov_md", matched_address: leovaAddress, partial: true,
  buildings: [{ cadastral_number: leovaNumber + ".01", construction_year: "1979" }],
}, { officialFetch: true });
workerPayload = {
  cadastral_number: leovaNumber, source: "geodata_evaluation_wms", address_source: "eservicii_gov_md",
  matched_address: leovaAddress, registry_unavailable: true, partial: true, portal_evaluation_attempted: true,
  lands: [{ cadastral_number: leovaNumber, area_m2: "611", estimated_value_lei: "59 098" }],
  buildings: [{ cadastral_number: leovaNumber + ".01", exterior_area_m2: "52.6" }],
};
allowed = true;
const beforeLeova = fetches;
data = await (await lookup({ cadastral_number: leovaNumber })).json();
assert.equal(fetches, beforeLeova + 1, "a saved portal result without the parcel is retried immediately");
assert.equal(latestSearchEvent.resultType, "address_only", "verified property details still count as a successful search");
assert.equal(data.lands[0].area_m2, "611");
assert.equal(data.lands[0].estimated_value_lei, "59 098");
assert.equal(data.buildings[0].construction_year, "1979", "retain the previously verified construction fields");
assert.equal(data.buildings[0].exterior_area_m2, "52.6");
data = await (await lookup({ cadastral_number: leovaNumber })).json();
assert.equal(fetches, beforeLeova + 1, "the recovered parcel is reused");
assert.equal(data.lands[0].area_m2, "611");

{
  const parcelNumber = "6470101.147";
  const officialAddress = "r-nul Orhei, sat. Teleșeu, str. Donici 84";
  const searchAddress = "Teleșeu, str. Donici 84";
  const structured = { city: "Teleșeu", street: "Strada Donici", houseNumber: "84", apartmentNumber: "" };
  const fields = { city: "Teleșeu", road_type: "strada", street: "Donici", house_number: "84" };
  const parcelPayload = {
    status: "success", source: "geodata_fndg_wms", address_source: "eservicii_gov_md",
    cadastral_number: parcelNumber, matched_address: officialAddress,
    lands: [{ cadastral_number: parcelNumber, address: officialAddress, area: "0.12 ha",
      estimated_value_lei: "15 399", map_geometry: shape }],
  };
  await storage.persistCadastruRecord(parcelPayload, { officialFetch: true, lookupSource: "api" });
  assert.equal(await storage.getCadastruRecordByAddress(searchAddress, { structuredAddress: structured }), null,
    "a single saved number does not replace a complete address result");

  let upstreamError = { code: "service_unavailable", status: 503, fallbackEligible: true };
  const route = await load("src/app/api/cadastru/address/route.js", {
    ...overrides,
    "@/lib/cadastru-address-search": { getVerifiedAddressAlternative: () => null,
      findCadastralByAddress: async () => assert.fail("disabled local fallback") },
    "@/lib/cadastru-external-api": {
      fetchExternalCadastruAddressData: async () => { throw Object.assign(new Error("Address provider unavailable"), upstreamError); },
      fetchExternalStreetSuggestions: async () => ({ streets: [] }),
    },
  });
  const addressLookup = (extra = {}) => route.POST(new Request("http://localhost/api/cadastru/address", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...fields, search_context: "cadastru", ...extra }),
  }));
  allowed = true;
  const result = await addressLookup();
  const report = await result.json();
  assert.equal(result.status, 200);
  assert.equal(report.cadastral_number, parcelNumber);
  assert.equal(report.matched_address, officialAddress);
  assert.equal(report.partial, true);
  assert.equal(report.registry_unavailable, true);
  assert.deepEqual(report.lands[0].map_geometry, shape);
  assert.equal(report.lands[0].estimated_value_lei, "15 399");
  for (const street of ["Alexandru Donici", "A. Donici"]) {
    const alias = await (await addressLookup({ street })).json();
    assert.equal(alias.cadastral_number, parcelNumber);
    assert.equal(alias.resolved_address, "Teleșeu, str Donici 84");
  }

  allowed = false;
  const preview = await (await addressLookup()).json();
  assert.equal(preview.lands[0].map_geometry, undefined, "the saved fallback keeps map access controls");
  assert.match(preview.lands[0].estimated_value_lei, /^[|]+$/);
  allowed = true;
  for (const change of [{ skip_cache: true }, { apartment_number: "1" }, { house_number: "84/1" }]) {
    assert.equal((await addressLookup(change)).status, 503);
  }

  const fallback = { structuredAddress: structured, allowSavedParcelFallback: true, allowExpired: true };
  const row = tables.cadastru_records.find((record) => record.cadastral_number === parcelNumber);
  for (const different of [null, "r-nul Orhei, sat. Teleșeu, str-la Donici 84",
    "r-nul Orhei, sat. Teleșeu, str. Donici 84/1", "r-nul Orhei, sat. Donici, str. Donici 84"]) {
    row.raw_payload.lands[0].address = different;
    assert.equal(await storage.getCadastruRecordByAddress(searchAddress, fallback), null);
  }
  row.raw_payload.lands[0].address = officialAddress;

  upstreamError = { code: "not_found", status: 404, fallbackEligible: false };
  assert.equal((await addressLookup()).status, 404, "a provider miss retains its own result");

  const otherNumber = "6470101.148";
  await storage.persistCadastruRecord({ ...parcelPayload, cadastral_number: otherNumber,
    lands: [{ ...parcelPayload.lands[0], cadastral_number: otherNumber }] }, { officialFetch: true });
  assert.equal(await storage.getCadastruRecordByAddress(searchAddress, fallback), null,
    "two verified saved parcels cannot be reduced to one address hit");
  assert.equal(await storage.getCadastruRecordByAddress(searchAddress, { structuredAddress: structured }), null,
    "the outage never writes a partial address alias");
  console.log("Teleșeu regression passed: exact saved parcel, outage-only recovery, masking and ambiguity safeguards.");
}

// Reviewed input variants resolve before a worker call and use the canonical cache key.
{
  const queries = [];
  const request = fields => new Request("http://localhost/api/cadastru/address", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...fields, search_context: "cadastru" }),
  });
  const correctedRoute = await load("src/app/api/cadastru/address/route.js", {
    ...overrides,
    "@/lib/cadastru-address-search": { getVerifiedAddressAlternative: () => null,
      findCadastralByAddress: async () => assert.fail("disabled local fallback") },
    "@/lib/cadastru-external-api": { fetchExternalStreetSuggestions: async () => ({ streets: [] }),
      fetchExternalCadastruAddressData: async fields => {
        queries.push(fields);
        return { cadastral_number: "0100510.030.03.009", apartment: {
          address: "mun. Chișinău, str. Alba-Iulia 113, ap. 49", area_m2: "51.7",
        } };
      } },
  });
  const original = { city: "Chișinău", road_type: "bulevard", street: "Alba-Iulia",
    house_number: "113", apartment_number: "49" };
  const corrected = { ...original, road_type: "strada", street: "Alba Iulia" };
  const result = await (await correctedRoute.POST(request(original))).json();
  assert.deepEqual(clone(queries), [corrected]);
  assert.equal(result.request_address, "Chișinău, bd Alba-Iulia 113 ap 49");
  assert.equal(result.resolved_address, "Chișinău, str Alba Iulia 113 ap 49");
  assert.equal(result.resolved_road_type, "str");
  assert.equal(result.road_type_suggestions, undefined);
  const fromCache = await (await correctedRoute.POST(request(corrected))).json();
  assert.equal(fromCache.cadastral_number, result.cadastral_number);
  assert.equal(queries.length, 1);
  await correctedRoute.POST(request({ ...original, road_type: "bd", skip_cache: true }));
  assert.deepEqual(clone(queries), [corrected, corrected]);
  console.log("Alba-Iulia resolves before cache and worker lookup with the original apartment.");
}
