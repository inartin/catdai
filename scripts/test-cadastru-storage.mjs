// Isolated storage/route regression tests. No network or live database writes.
// pnpm exec node --experimental-vm-modules scripts/test-cadastru-storage.mjs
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
      ilike(key, value) { filters.push(row => typeof row[key] === "string" && row[key].toUpperCase() === value.toUpperCase()); return query; },
      gte(key, value) { filters.push((row) => row[key] >= value); return query; },
      lt(key, value) { filters.push((row) => row[key] < value); return query; },
      like(key, value) {
        const pattern = new RegExp(`^${value.replace(/\./g, "\\.").replace(/_/g, ".").replace(/%/g, ".*")}$`);
        filters.push((row) => pattern.test(row[key])); return query;
      },
      is(key, value) { filters.push((row) => ((key.includes("->>") ? row[key.split("->>")[0]]?.[key.split("->>")[1]] : row[key]) ?? null) === value); return query; },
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
  if (mocks["@/lib/cadastru-external-api"]) mocks["@/lib/cadastru-external-api"] = {
    fetchExternalCadastralData: async () => { throw new Error("Unexpected number refresh"); },
    fetchExternalStreetSuggestions: async () => ({ streets: [] }),
    ...mocks["@/lib/cadastru-external-api"],
  };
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
const storage = await load("@/lib/cadastru-records");
const caching = await load("@/lib/cadastru-cache");
const address = "Chișinău, str Ștefan cel Mare 9 ap 12";
const structuredAddress = { city: "Chișinău", street: "Strada Ștefan cel Mare", houseNumber: "9", apartmentNumber: "12" };
const number = "0100201.999.01.012";
const payload = { cadastral_number: number, apartment: { address, area_m2: 64, unknown_field: { nested: [0, false, null] } }, building: { address: "Chișinău, str Ștefan cel Mare 9", construction_year: 1981 }, novel: { records: [{ value: "unexpected" }] }, access_tier: "paid", access_limit: { reason: "private" }, locked_sections: {} };
payload.map_location = { latitude: 47.14, longitude: 28.86 };
const mapShape = { type: "Polygon", coordinates: [[[28.8, 47], [28.801, 47], [28.801, 47.001], [28.8, 47]]] };
payload.map_geometry = mapShape;
payload.building.map_geometry = mapShape;
const expected = clone(payload);
delete expected.access_tier; delete expected.access_limit; delete expected.locked_sections;
await storage.persistCadastruRecord(payload, { officialFetch: true, structuredAddress });
assert.deepEqual(clone((await storage.getCadastruRecordByNumber(number)).payload), expected);
assert.deepEqual(clone((await storage.getCadastruRecordByAddress("chisinau STR. Stefan cel Mare 9 AP. 12", { structuredAddress })).payload), expected);
const firstExpiry = tables.cadastru_records[0].next_refresh_after;
await storage.persistCadastruRecord(payload, { officialFetch: false });
assert.equal(tables.cadastru_records[0].next_refresh_after, firstExpiry, "reads must not renew freshness");
cache.clear();
assert.deepEqual(clone((await storage.getCadastruRecordByAddress(address, { structuredAddress })).payload), expected, "DB restores full JSON");
assert.equal(await storage.getCadastruRecordByAddress("Chișinău str Other 9 ap 12", { structuredAddress: { ...structuredAddress, street: "Strada Other" } }), null, "same house/apartment on a different street must miss");
assert.equal(await storage.getCadastruRecordByAddress("Bălți str Ștefan cel Mare 9 ap 12", { structuredAddress: { ...structuredAddress, city: "Bălți" } }), null);
assert.equal(storage.recordMatchesStructuredAddress(tables.cadastru_records[0], "", { ...structuredAddress, houseNumber: "9/5" }), false);
assert.equal(storage.recordMatchesStructuredAddress(tables.cadastru_records[0], "", { ...structuredAddress, apartmentNumber: "13" }), false);
{
  const label = "Chișinău, str Ștefan cel Mare 9 ap. 4/a";
  const unitNumber = "0100201.999.01.014";
  const row = { ...tables.cadastru_records[0], cadastral_number:unitNumber, cadastral_number_digits:unitNumber.replace(/\D/g,""),
    apartment_number:"4/a", full_address:label, address_ro:label,
    raw_payload:{ cadastral_number:unitNumber, apartment:{ address:label, area_m2:40 } } };
  tables.cadastru_records.push(row);
  try {
    const lookup = apartmentNumber => storage.getCadastruRecordByAddress(`Chișinău, str Ștefan cel Mare 9 ap ${apartmentNumber}`,
      { structuredAddress:{ ...structuredAddress, apartmentNumber } });
    assert.equal((await lookup("4/A")).payload.cadastral_number,unitNumber,"legacy lowercase labels are found");
    for (const other of ["4","4A","4-A"]) assert.equal(await lookup(other),null);
  } finally {
    tables.cadastru_records.pop();
    const alias = tables.cadastru_address_aliases.findIndex(row => row.address_key.endsWith("ap 4/a"));
    if (alias >= 0) tables.cadastru_address_aliases.splice(alias,1);
  }
}
assert.equal(await storage.getCadastruRecordByAddress("Chișinău str Ștefan cel Mare 9", { structuredAddress: { ...structuredAddress, apartmentNumber: "" } }), null);

// Legacy snapshots may have a district only in the typed DB column while both Redis payloads are older.
const columnOnlyAddress = "Chișinău, bd. Decebal 63, ap. 4";
const columnOnlyNumber = "0100106.131.01.004";
await storage.persistCadastruAddressResult({
  cadastral_number: columnOnlyNumber,
  method: "address",
  apartment: { address: columnOnlyAddress, area_m2: 44.1 },
}, {
  requestAddress: columnOnlyAddress,
  structuredAddress: { city: "Chișinău", street: "Bulevard Decebal", houseNumber: "63", apartmentNumber: "4" },
  officialFetch: true,
});
const columnOnlyRow = tables.cadastru_records.find((row) => row.cadastral_number === columnOnlyNumber);
columnOnlyRow.district = "Botanica";
assert.equal((await caching.readCadastruCache("number", columnOnlyNumber)).payload.district, undefined);
assert.equal((await storage.getCadastruRecordByAddress(columnOnlyAddress)).payload.district, "Botanica", "address cache recovers the saved DB district");
assert.equal((await caching.readCadastruCache("number", columnOnlyNumber)).payload.district, "Botanica", "the repaired canonical result is cached");
cache.clear();
assert.equal((await storage.getCadastruRecordByAddress(columnOnlyAddress)).payload.district, "Botanica", "DB hydration includes column-only districts");

const russian = "Кишинев, ул Штефан чел Маре 9 кв 12";
await storage.persistCadastruAddressResult({ ...expected, method: "address", request_address: russian }, { requestAddress: russian, structuredAddress: { ...structuredAddress, street: "Strada Штефан чел Маре" }, officialFetch: true });
const updated = { ...expected, apartment: { ...expected.apartment, area_m2: 70 } };
await storage.persistCadastruRecord(updated, { officialFetch: true });
assert.equal((await storage.getCadastruRecordByAddress(russian)).payload.apartment.area_m2, 70, "old RO/RU aliases resolve the current canonical record");
cache.clear();
assert.equal((await storage.getCadastruRecordByAddress(russian)).payload.apartment.area_m2, 70);

const aggregateAddress = "Chișinău, bd Moscova 9/5";
const aggregate = { status: "success", matched_address: aggregateAddress, extra: { unknown: [false, 0] }, lands: [{ cadastral_number: "0100201.555", address: aggregateAddress, custom: { x: 1 } }], buildings: [{ cadastral_number: "0100201.555.01", address: aggregateAddress, unusual: [1, 2] }, { cadastral_number: "0100201.555.02", address: aggregateAddress, restrictions: "test" }] };
aggregate.lands[0].map_location = { latitude: 47.085198405, longitude: 28.89167763 };
aggregate.buildings[0].map_location = { latitude: 47.08525032, longitude: 28.89172716 };
await storage.persistCadastruAddressResult(aggregate, { requestAddress: aggregateAddress, structuredAddress: { city: "Chișinău", street: "Bulevard Moscova", houseNumber: "9/5", apartmentNumber: "" }, officialFetch: true });
cache.clear();
assert.deepEqual(clone((await storage.getCadastruRecordByAddress(aggregateAddress)).payload), aggregate);
assert.deepEqual(clone((await storage.getCadastruRecordByNumber(aggregate.lands[0].cadastral_number)).payload.map_location), aggregate.lands[0].map_location, "land coordinates belong to their own number record");
assert.deepEqual(clone((await storage.getCadastruRecordByNumber(aggregate.lands[0].cadastral_number)).payload.buildings), aggregate.buildings,
  "a parcel-number result includes the constructions verified by address lookup");
assert.deepEqual(clone((await storage.getCadastruRecordByNumber(aggregate.buildings[0].cadastral_number)).payload.map_location), aggregate.buildings[0].map_location, "building coordinates belong to their own number record");
const single = (await storage.getCadastruRecordByNumber("0100201.555.02")).payload;
assert.equal(single.buildings.length, 1); assert.equal(single.buildings[0].restrictions, "test");
assert.equal(single.lands, undefined, "individual numbers cannot return neighboring properties");
await storage.persistCadastruRecord(single, { officialFetch: false });
cache.clear();
assert.deepEqual(clone((await storage.getCadastruRecordByAddress(aggregateAddress)).payload), aggregate, "a number read must not replace its building-wide address snapshot");

// Older saved parcels and collector records keep constructions as separate number records.
{
  const parcelNumber = aggregate.lands[0].cadastral_number;
  const parcelRow = tables.cadastru_records.find(row => row.cadastral_number === parcelNumber);
  delete parcelRow.raw_payload.buildings;
  await storage.persistCadastruRecord({ cadastral_number: `${parcelNumber}.01.001`, apartment: { area_m2: 42 } }, { officialFetch: true });
  await storage.persistCadastruRecord({ cadastral_number: `${parcelNumber}1.01`, buildings: [{ cadastral_number: `${parcelNumber}1.01` }] }, { officialFetch: true });
  cache.clear();
  for (let attempt = 0; attempt < 2; attempt++) {
    assert.deepEqual(clone((await storage.getCadastruRecordByNumber(parcelNumber)).payload.buildings), aggregate.buildings,
      "DB and Redis parcel reads recover only exact child constructions, excluding apartments and neighbouring parcels");
  }
  const childRow = tables.cadastru_records.find(row => row.cadastral_number === `${parcelNumber}.02`);
  childRow.next_refresh_after = "2020-01-01T00:00:00Z";
  cache.clear();
  assert.equal((await storage.getCadastruRecordByNumber(parcelNumber)).payload.buildings.length, 1, "fresh-only reads exclude expired child records");
  const staleParcel = await storage.getCadastruRecordByNumber(parcelNumber, { allowExpired: true });
  assert.equal(staleParcel.payload.buildings.length, 2, "normal saved-data lookups retain expired child snapshots");
  assert.equal(staleParcel.expiresAt, childRow.next_refresh_after, "expired child data keeps the parcel result eligible for refresh");
  childRow.next_refresh_after = caching.cadastruExpiresAt();
}
const numericStreet = "Chișinău, str. 31 August 1989 14, ap. 7";
await storage.persistCadastruRecord({ cadastral_number: "0100201.888.01.007", apartment: { address: numericStreet, area_m2: 40 } }, { officialFetch: true });
const numericRow = tables.cadastru_records.find((row) => row.cadastral_number === "0100201.888.01.007");
assert.equal(numericRow.street, "str. 31 August 1989");
assert.equal(numericRow.house_number, "14");
assert.equal(numericRow.apartment_number, "7");

// Address-only refreshes keep richer details while saving the latest map location.
const coordinateNumber = "0100201.777.01.007";
const coordinateLocation = { latitude: 47.14, longitude: 28.86 };
await storage.persistCadastruRecord({ cadastral_number: coordinateNumber, apartment: { area_m2: 40 } }, { officialFetch: true });
const coordinateRow = tables.cadastru_records.find((row) => row.cadastral_number === coordinateNumber);
const coordinateExpiry = coordinateRow.next_refresh_after;
const originalHash = coordinateRow.payload_hash;
await storage.persistCadastruRecord({ cadastral_number: coordinateNumber, method: "address", district: "bOTANICA", map_location: coordinateLocation,
  map_geometry: mapShape, building: { map_geometry: mapShape } }, { officialFetch: true });
cache.clear();
let coordinatePayload = (await storage.getCadastruRecordByNumber(coordinateNumber)).payload;
assert.deepEqual(clone(coordinatePayload.map_location), coordinateLocation, "DB retains new coordinates alongside existing details");
assert.deepEqual(clone(coordinatePayload.map_geometry), mapShape, "DB retains new parcel geometry alongside existing details");
assert.deepEqual(clone(coordinatePayload.building.map_geometry), mapShape, "DB retains the separately identified building footprint");
assert.equal(coordinatePayload.district, "bOTANICA", "DB retains the worker district alongside existing details");
assert.equal(coordinateRow.district, "bOTANICA", "DB indexes the fresh worker district");
assert.equal(coordinatePayload.apartment.area_m2, 40);
assert.equal(coordinateRow.next_refresh_after, coordinateExpiry, "location update does not renew old detail freshness");
assert.notEqual(coordinateRow.payload_hash, originalHash);
await storage.persistCadastruRecord({ cadastral_number: coordinateNumber, method: "address" }, { officialFetch: true });
assert.deepEqual(clone((await storage.getCadastruRecordByNumber(coordinateNumber)).payload.map_location), coordinateLocation, "omitted coordinates preserve saved location");
await storage.persistCadastruRecord({ cadastral_number: coordinateNumber, method: "address", map_location: null,
  map_geometry: null, building: { map_geometry: null } }, { officialFetch: true });
cache.clear();
coordinatePayload = (await storage.getCadastruRecordByNumber(coordinateNumber)).payload;
assert.equal(coordinatePayload.map_location, null, "explicitly unavailable location survives DB reload");
assert.deepEqual(clone(coordinatePayload.map_geometry), mapShape, "an optional geometry miss cannot erase a saved outline");
assert.deepEqual(clone(coordinatePayload.building.map_geometry), mapShape);
assert.equal(coordinatePayload.apartment.area_m2, 40);

await storage.persistCadastruRecord({ cadastral_number: "0100201.111", mystery: { no_address: true } }, { officialFetch: true });
assert.equal((await storage.getCadastruRecordByNumber("0100201.111")).payload.mystery.no_address, true);
for (const row of tables.cadastru_records) row.next_refresh_after = "2020-01-01T00:00:00Z";
for (const row of tables.cadastru_address_aliases) row.expires_at = "2020-01-01T00:00:00Z";
cache.clear();
assert.equal(await storage.getCadastruRecordByNumber(number), null);
assert.equal(await storage.getCadastruRecordByAddress(address, { structuredAddress }), null);
assert.equal(await storage.getCadastruRecordByAddress(aggregateAddress), null);
assert.equal(caching.isFreshCadastru("invalid"), false);

persistEnabled = false;
await storage.persistCadastruAddressResult(aggregate, { requestAddress: aggregateAddress });
assert.deepEqual(clone((await storage.getCadastruRecordByAddress(aggregateAddress)).payload), aggregate, "Redis-only operation");
const aliasOnlyAddress = "Chișinău, bd. Decebal 63, ap. 5";
const aliasOnlyNumber = "0100106.131.01.005";
const aliasExpiry = caching.cadastruExpiresAt();
await caching.writeCadastruCache("number", aliasOnlyNumber, { payload: { cadastral_number: aliasOnlyNumber }, expiresAt: aliasExpiry });
await caching.writeCadastruCache("address", storage.normalizeCadastruAddressForDb(aliasOnlyAddress), {
  payload: { cadastral_number: aliasOnlyNumber, district: "bOTANICA" }, expiresAt: aliasExpiry,
});
assert.equal((await storage.getCadastruRecordByAddress(aliasOnlyAddress)).payload.district, "bOTANICA", "address alias district survives a Redis-only canonical hit");
persistEnabled = true;
console.log("Storage regressions passed: full JSON, number/address parity, aggregates, RO/RU aliases, exact matching, expiry, Redis fallback.");

cache.clear(); tables.cadastru_records.length = 0; tables.cadastru_address_aliases.length = 0;
let addressFetches = 0, numberFetches = 0, enrichFetches = 0;
let hasCredit = false;
const searchLogs = [], creditCalls = [];
let workerDistrict = "bOTANICA", workerError = null;
const routeMocks = {
  "next/server": { NextResponse: { json: (data, init) => Response.json(data, init) } },
  "@/lib/rate-limit": { rateLimit: () => ({ check: () => ({ allowed: true, remaining: 14 }) }) },
  "@/lib/access-tier": { resolveAccessTier: async () => ({ tier: "free", user_id: hasCredit ? "test-user" : null }) },
  "@/lib/paid-feature-usage": {
    checkFeatureAccess: async () => ({ allowed: hasCredit, reason: "no_credit" }),
    consumeFeatureCredit: async (args) => { creditCalls.push(args); return { allowed: hasCredit, reason: "no_credit" }; },
    makePaidFeatureUsageKey: (_feature, params) => JSON.stringify(params),
    buildFeatureCreditRequiredPayload: (_feature, reason) => ({ reason }),
  },
  "@/lib/cadastru-search-events": { logCadastruSearchEvent: async (_request, type, options) => { searchLogs.push({ type, ...options }); } },
  "@/lib/cadastru-external-api": {
    fetchExternalCadastruAddressData: async () => {
      addressFetches++;
      if (workerError) throw workerError;
      return { ...expected, ...(workerDistrict ? { district: workerDistrict } : {}), matched_address: address };
    },
    fetchExternalCadastralData: async () => { numberFetches++; if (workerError) throw workerError; return { ...expected, ...(workerDistrict ? { district: workerDistrict } : {}) }; },
  },
  "@/lib/cadastru-address-search": { getVerifiedAddressAlternative: () => null,
    findCadastralByAddress: async () => { throw Error("Unexpected local fallback"); },
    fetchCadastruDetailData: async () => { enrichFetches++; return null; },
  },
};
const addressRoute = await load("src/app/api/cadastru/address/route.js", routeMocks);
const numberRoute = await load("src/app/api/cadastral/route.js", routeMocks);
const request = (body) => new Request("http://localhost/api/cadastral", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ search_context: "cadastru", ...body }) });
// An unconfirmed unit can offer only its exact verified parent address without a unit.
const withoutApartmentFields = { city: 'Chișinău', road_type: 'strada', street: 'Maria Tănase', house_number: '15', apartment_number: '2', skip_cache: true };
const withoutApartmentChoice = { city: 'Chișinău', road_type: 'strada', street: 'Maria Tănase', house_number: '15' };
let withoutApartmentSelected = false, withoutApartmentWrites = 0, withoutApartmentCredits = 0;
const withoutApartmentRoute = await load('src/app/api/cadastru/address/route.js', {
  ...routeMocks,
  '@/lib/cadastru-records': { getCadastruRecordByAddress: async () => null,
    persistCadastruAddressResult: async (payload, options) => {
      withoutApartmentWrites++;
      assert.equal(options.requestAddress, 'Chișinău, str Maria Tănase 15');
      return payload;
    } },
  '@/lib/paid-feature-usage': { ...routeMocks['@/lib/paid-feature-usage'],
    checkFeatureAccess: async () => { withoutApartmentCredits++; return { allowed: true }; },
    consumeFeatureCredit: async () => { withoutApartmentCredits++; return { allowed: true }; } },
  '@/lib/cadastru-external-api': { fetchExternalCadastruAddressData: async (fields) => {
    if (withoutApartmentSelected) {
      assert.equal(fields.apartment_number, undefined);
      assert.equal(fields.house_number, '15');
      return { lands: [{ cadastral_number: '0100517.170', address: 'Chișinău, str Maria Tănase 15' }],
        buildings: [{ cadastral_number: '0100517.170.01', address: 'Chișinău, str Maria Tănase 15' }] };
    }
    assert.equal(fields.apartment_number, '2');
    throw Object.assign(new Error('confirm without unit'), { code: 'address_confirmation_required', status: 422,
      addressSuggestions: [withoutApartmentChoice, { ...withoutApartmentChoice, city: 'Bălți' },
        { ...withoutApartmentChoice, street: 'Maria Tănase Nouă' }, { ...withoutApartmentChoice, house_number: '15/1' },
        { ...withoutApartmentChoice, road_type: 'bulevard' }, { ...withoutApartmentChoice, apartment_number: '3' }] });
  } },
});
const letteredChoice = { ...withoutApartmentChoice, house_number:"15/1", apartment_number:"4/a" };
const letteredRoute = await load("src/app/api/cadastru/address/route.js", {
  ...routeMocks,
  "@/lib/cadastru-records": { getCadastruRecordByAddress:async () => null,
    persistCadastruAddressResult:async () => assert.fail("confirmation does not persist a result") },
  "@/lib/cadastru-search-events": { logCadastruSearchEvent:async () => {} },
  "@/lib/cadastru-external-api": { fetchExternalCadastruAddressData:async fields => {
    assert.equal(fields.apartment_number,"4/A");
    throw Object.assign(new Error("confirm a known unit"), { code:"address_confirmation_required",status:422,
      addressSuggestions:[letteredChoice,{ ...letteredChoice, house_number:"15/2", apartment_number:"4A" }] });
  } },
});
const letteredResponse = await letteredRoute.POST(request({ ...withoutApartmentFields, apartment_number:"4 / a" }));
assert.equal(letteredResponse.status,422);
assert.deepEqual(clone((await letteredResponse.json()).address_suggestions),[letteredChoice]);

const withoutApartmentResponse = await withoutApartmentRoute.POST(request(withoutApartmentFields));
assert.equal(withoutApartmentResponse.status, 422);
const withoutApartmentPayload = await withoutApartmentResponse.json();
assert.deepEqual(clone(withoutApartmentPayload.address_suggestions), [withoutApartmentChoice]);
assert.equal(withoutApartmentPayload.data, undefined);
assert.equal(withoutApartmentWrites, 0); assert.equal(withoutApartmentCredits, 0);
withoutApartmentSelected = true;
const withoutApartmentConfirmed = await withoutApartmentRoute.POST(request({ ...withoutApartmentFields, apartment_number: undefined }));
assert.equal(withoutApartmentConfirmed.status, 200);
const withoutApartmentResult = await withoutApartmentConfirmed.json();
assert.equal(withoutApartmentResult.buildings.length, 1);
assert.equal(withoutApartmentResult.cadastral_number, undefined);
assert.equal(withoutApartmentResult.request_address, 'Chișinău, str Maria Tănase 15');
assert.equal(withoutApartmentWrites, 1); assert.equal(withoutApartmentCredits, 1);
console.log('Unconfirmed-unit route passed: only exact parent address accepted, no persistence or credits before selection and ordinary house/land result afterward.');

// The new choice uses actual signed recovery tokens and the existing telemetry writer.
{
  const trackingMocks = { ...routeMocks,
    '@/lib/cadastru-records': { getCadastruRecordByAddress: async () => null,
      persistCadastruAddressResult: async payload => payload },
  };
  delete trackingMocks['@/lib/cadastru-external-api'];
  const trackingEnv = { NODE_ENV: 'production', CADASTRU_EXTERNAL_API_BASE_URL: 'https://worker.test/',
    CADASTRU_EXTERNAL_API_SECRET: 'without-apartment-tracking-test' };
  let retrySucceeds = false;
  const trackedRoute = await load('src/app/api/cadastru/address/route.js', trackingMocks, {
    process: { env: trackingEnv },
    fetch: async (_url, options) => {
      const fields = JSON.parse(options.body);
      assert.equal(fields.suggestion_recovery_token, undefined, 'recovery token never reaches the worker');
      if (fields.apartment_number) return Response.json({ ok: false, error: 'address_confirmation_required',
        address_suggestions: [withoutApartmentChoice] }, { status: 422 });
      if (!retrySucceeds) return Response.json({ ok: false, error: 'service_unavailable' }, { status: 503 });
      return Response.json({ ok: true, data: { lands: [{ cadastral_number: '0100517.170' }],
        buildings: [{ cadastral_number: '0100517.170.01' }] } });
    },
  });
  const originalLookupId = crypto.randomUUID();
  const failedResponse = await trackedRoute.POST(request({ ...withoutApartmentFields, lookup_id: originalLookupId }));
  assert.equal(failedResponse.status, 422);
  const failedPayload = await failedResponse.json();
  assert(failedPayload.suggestion_recovery_token, 'the failed worker row is recorded before returning the choice');
  const event = tables.external_api_usage_events.at(-1);
  assert.equal(event.service, 'cadastru_address');
  assert.equal(event.status, 'failure');
  assert.equal(event.http_status, 422);
  assert.equal(event.request_payload.apartment_number, '2');
  assert.equal(event.response_headers['x-catdai-lookup-id'], originalLookupId);
  assert.equal(searchLogs.at(-1).lookupId, originalLookupId);
  assert.equal(searchLogs.at(-1).resultType, 'no_data', 'the unconfirmed original stays in unsuccessful search usage');
  assert.equal(searchLogs.at(-1).searchRequest.apartment_number, '2');
  assert.equal(event.suggestion_recovery, undefined);
  const selected = { ...withoutApartmentFields, apartment_number: undefined,
    suggestion_recovery_token: failedPayload.suggestion_recovery_token };
  assert.equal((await trackedRoute.POST(request(selected))).status, 503);
  assert(event.suggestion_recovery.clicked_at);
  assert.equal(event.suggestion_recovery.recovered_at, undefined, 'a click whose lookup fails is not recovered');
  retrySucceeds = true;
  assert.equal((await trackedRoute.POST(request(selected))).status, 200);
  assert.equal(event.status, 'failure', 'the original failure remains in the admin Failed filter');
  assert.equal(event.suggestion_recovery.suggested_street, 'Maria Tănase');
  assert.equal(event.suggestion_recovery.resolved_address, 'Chișinău, str Maria Tănase 15');
  assert.equal(event.suggestion_recovery.lookup_source, 'api');
  assert(event.suggestion_recovery.recovered_at);
  console.log('Without-apartment admin recovery passed: actual worker telemetry, signed click correlation, failed-click suppression and successful house/land recovery on the original failed row.');
}

const addressBody = { city: "Chisinau", road_type: "strada", street: "Ștefan cel Mare", house_number: "9", apartment_number: "012" };
await storage.persistCadastruAddressResult({ ...expected, method: "address", request_address: address }, {
  requestAddress: address, resolvedAddress: address, structuredAddress, lookupSource: "api", officialFetch: true,
});
const preview = await (await addressRoute.POST(request(addressBody))).json();
assert.equal(preview.full_access, false);
assert.equal(preview.district, null, "saved previews return before the district refresh");
assert.equal(numberFetches, 0);
await flushRefreshes();
assert.equal(numberFetches, 1, "legacy district refresh runs once after the response");
assert.equal((await storage.getCadastruRecordByNumber(number)).payload.district_lookup_checked, true);
assert.deepEqual(preview.map_location, expected.map_location, "address previews retain map coordinates");
assert.notEqual(preview.apartment.area_m2, 64);
assert.equal(tables.cadastru_records[0].raw_payload.apartment.area_m2, 64, "anonymous lookups store unmasked JSON");
assert.equal(tables.cadastru_records[0].raw_payload.access_limit, undefined);
const numberPreview = await (await numberRoute.POST(request({ cadastral_number: number }))).json();
assert.equal(numberPreview.full_access, false);
assert.deepEqual(numberPreview.map_location, expected.map_location, "number previews retain stored map coordinates");
assert.equal(numberFetches, 1, "address-saved details satisfy number lookup");
assert.equal(numberPreview.district, "bOTANICA", "the next result receives the refreshed district");
assert.equal(enrichFetches, 0, "fresh snapshots must not call enrichment again");
hasCredit = true;
const full = await (await numberRoute.POST(request({ cadastral_number: number }))).json();
assert.equal(full.apartment.area_m2, 64);
assert.equal(full.district_lookup_checked, undefined, "internal district refresh state is not exposed");
assert.deepEqual(full.map_location, expected.map_location, "full results retain stored map coordinates");
assert.equal(full.novel.records[0].value, "unexpected");
const searchId = crypto.randomUUID();
await addressRoute.POST(request({ ...addressBody, lookup_id: searchId }));
assert.equal(searchLogs.at(-1).lookupId, searchId, "cached address route forwards search identity");
const addressCreditKey = creditCalls.at(-1).idempotencyKey;
await addressRoute.POST(request({ ...addressBody, lookup_id: crypto.randomUUID() }));
assert.equal(creditCalls.at(-1).idempotencyKey, addressCreditKey, "new analytics IDs do not change credit idempotency");
await numberRoute.POST(request({ cadastral_number: number, lookup_id: searchId }));
assert.equal(searchLogs.at(-1).lookupId, searchId, "number route forwards search identity");
assert.equal(creditCalls.at(-1).idempotencyKey, addressCreditKey, "address-to-number credit key remains shared");
await addressRoute.POST(request({ ...addressBody, street: "Stefan cel Mare" }));
assert.equal(addressFetches, 0, "diacritic variants share a snapshot");
await addressRoute.POST(request({ ...addressBody, skip_cache: true }));
assert.equal(addressFetches, 1, "address skipcache bypasses Redis and DB");
await numberRoute.POST(request({ cadastral_number: number, skipcache: true }));
assert.equal(numberFetches, 2, "number skipcache bypasses Redis and DB");
assert.equal(enrichFetches, 0, "AWS detail enrichment is disabled even on fresh worker results");
for (const code of ["external_cadastru_timeout", "external_cadastru_unreachable", "service_unavailable", "external_cadastru_not_configured"]) {
  let localFetches = 0;
  const unavailable = await load("src/app/api/cadastral/route.js", {
    ...routeMocks,
    "@/lib/cadastru-external-api": { fetchExternalCadastralData: async () => {
      throw Object.assign(new Error("worker unavailable"), { code, fallbackEligible: true });
    } },
  }, { fetch: async () => { localFetches++; throw new Error("Unexpected local request"); } });
  const response = await unavailable.POST(request({ cadastral_number: number, skip_cache: true }));
  assert.equal(response.status, 503);
  assert.equal(localFetches, 0);
  assert.equal(enrichFetches, 0);
}
hasCredit = false;
await numberRoute.POST(request({ cadastral_number: number, skip_cache: true }));
assert.equal(numberFetches, 3);
assert.equal(tables.cadastru_records[0].raw_payload.apartment.area_m2, 64);
console.log("Route regressions passed: anonymous persistence, masked previews, cross-query hits, no live enrichment on hits, skipcache.");
// Saved non-block properties and full address aggregates also return before refresh.
{
hasCredit = true;
const oldFetch = new Date(Date.now() - 91 * 86400_000).toISOString();
const expiredAt = new Date(Date.now() - 86400_000).toISOString();
const parcel = { cadastral_number: "0100201.987", lands: [{ cadastral_number: "0100201.987", address: aggregateAddress, area_m2: 100 }] };
await storage.persistCadastruRecord(parcel, { officialFetch: true });
const parcelRow = tables.cadastru_records.find(row => row.cadastral_number === parcel.cadastral_number);
parcelRow.last_official_fetch_at = oldFetch;
parcelRow.next_refresh_after = expiredAt;
cache.clear();
let parcelCalls = 0;
const parcelRoute = await load("src/app/api/cadastral/route.js", { ...routeMocks,
  "@/lib/cadastru-external-api": { fetchExternalCadastralData: async (_number, options) => {
    parcelCalls++;
    assert.equal(options.trackUsage, false);
    return { ...parcel, lands: [{ ...parcel.lands[0], area_m2: 101 }] };
  } },
});
const parcelResponse = await (await parcelRoute.POST(request({ cadastral_number: parcel.cadastral_number }))).json();
assert.equal(parcelResponse.lands[0].area_m2, 100);
assert.equal(parcelResponse.data_freshness.property.stale, true);
assert.equal(parcelResponse.data_freshness.property.fetched_at, oldFetch);
assert.equal(parcelCalls, 0, "expired land data returns before any worker request");
const parcelCredits = creditCalls.length, parcelEvents = searchLogs.length, parcelLookups = parcelRow.lookup_count;
await flushRefreshes();
assert.equal(parcelCalls, 1);
assert.equal((await storage.getCadastruRecordByNumber(parcel.cadastral_number)).payload.lands[0].area_m2, 101);
assert.equal(creditCalls.length, parcelCredits, "background refresh consumes no extra credit");
assert.equal(searchLogs.length, parcelEvents, "background refresh is not a second user search");
assert.equal(parcelRow.lookup_count, parcelLookups);
await storage.persistCadastruAddressResult(aggregate, { requestAddress: aggregateAddress, officialFetch: true });
const aggregateAlias = tables.cadastru_address_aliases.find(row => row.address_key === storage.normalizeCadastruAddressForDb(aggregateAddress));
aggregateAlias.fetched_at = oldFetch;
aggregateAlias.expires_at = expiredAt;
cache.clear();
let aggregateCalls = 0;
const aggregateRoute = await load("src/app/api/cadastru/address/route.js", { ...routeMocks,
  "@/lib/cadastru-external-api": { fetchExternalCadastruAddressData: async (_input, options) => {
    aggregateCalls++;
    assert.equal(options.trackUsage, false);
    return aggregate;
  } },
});
const aggregateBody = { city: "Chișinău", road_type: "bulevard", street: "Moscova", house_number: "9/5" };
const aggregateResponse = await (await aggregateRoute.POST(request(aggregateBody))).json();
assert.equal(aggregateResponse.data_freshness.property.stale, true);
assert.equal(aggregateCalls, 0, "expired address aggregates return before the worker request");
assert.equal(aggregateResponse.buildings.length, 2);
await flushRefreshes();
assert.equal(aggregateCalls, 1);
assert(caching.isFreshCadastru(aggregateAlias.expires_at));
hasCredit = false;
console.log("Main refresh regressions passed: expired land and aggregates return immediately; refresh preserves access rules, dates and lookup counters.");
}

cache.clear(); tables.cadastru_records.length = 0; tables.cadastru_address_aliases.length = 0;
await storage.persistCadastruAddressResult({ ...expected, method: "address", request_address: address }, {
  requestAddress: address, resolvedAddress: address, structuredAddress, lookupSource: "api", officialFetch: true,
});
workerDistrict = null;
const missingDistrictPreview = await (await addressRoute.POST(request(addressBody))).json();
assert.equal(missingDistrictPreview.district, null);
const fetchesAfterMissingDistrict = addressFetches;
await addressRoute.POST(request(addressBody));
assert.equal(addressFetches, fetchesAfterMissingDistrict, "a checked result without a district does not refresh repeatedly");
cache.clear(); tables.cadastru_records.length = 0; tables.cadastru_address_aliases.length = 0;
await storage.persistCadastruAddressResult({ ...expected, method: "address", request_address: address }, {
  requestAddress: address, resolvedAddress: address, structuredAddress, lookupSource: "api", officialFetch: true,
});
workerError = Object.assign(new Error("offline"), { code: "service_unavailable", fallbackEligible: true });
const staleFallback = await addressRoute.POST(request(addressBody));
assert.equal(staleFallback.status, 200, "a failed district refresh still serves the stored result");
workerDistrict = "bOTANICA"; workerError = null;
const { buildCadastruPreviewPayload } = await load("@/lib/cadastru-preview", routeMocks);
assert.equal(buildCadastruPreviewPayload({ map_location: null }).map_location, null);
assert.equal(buildCadastruPreviewPayload({}).map_location, null);
const aggregatePreview = buildCadastruPreviewPayload(aggregate);
assert.deepEqual(clone(aggregatePreview.lands[0].map_location), aggregate.lands[0].map_location, "land preview coordinates survive masking");
assert.deepEqual(clone(aggregatePreview.buildings[0].map_location), aggregate.buildings[0].map_location, "building preview coordinates survive masking");
assert.notEqual(aggregatePreview.lands[0].cadastral_number, aggregate.lands[0].cadastral_number, "property registry details remain masked");

// Street resolution happens before cache access and is shared by worker/fallback paths.
cache.clear(); tables.cadastru_records.length = 0; tables.cadastru_address_aliases.length = 0;
let streetFetches = 0, fallbackCalls = 0, externalFailure = null;
const grenobleAddress = "Chișinău, str Grenoble 259/14 ap 18";
const grenoblePayload = { cadastral_number: "0100201.999.01.018", apartment: { address: grenobleAddress, area_m2: 50 } };
const streetRoute = await load("src/app/api/cadastru/address/route.js", {
  ...routeMocks,
  "@/lib/cadastru-external-api": { fetchExternalCadastruAddressData: async (fields) => {
    streetFetches++;
    assert.equal(fields.street, "Grenoble");
    assert.equal(fields.house_number, "259/14");
    assert.equal(fields.apartment_number, "18");
    if (externalFailure) throw externalFailure;
    return grenoblePayload;
  } },
  "@/lib/cadastru-address-search": { getVerifiedAddressAlternative: () => null, findCadastralByAddress: async (address) => {
    fallbackCalls++; assert.equal(address, grenobleAddress); return grenoblePayload;
  } },
});
const streetBody = { city: "Chișinău", road_type: "strada", street: "гренобля", house_number: "259/14", apartment_number: "18" };
hasCredit = false;
let streetResponse = await (await streetRoute.POST(request(streetBody))).json();
assert.equal(streetResponse.street_resolution.resolved, "Grenoble");
assert.equal(streetResponse.full_access, false);
assert(tables.cadastru_address_aliases.some((row) => row.address_key.includes("гренобля")));
assert(tables.cadastru_address_aliases.some((row) => row.address_key.includes("grenoble")));
hasCredit = true;
streetResponse = await (await streetRoute.POST(request({ ...streetBody, street: "гренобле" }))).json();
assert.equal(streetResponse.street_resolution.original, "гренобле", "cache metadata belongs to this request");
assert.equal(streetResponse.apartment.area_m2, 50);
assert.equal(streetFetches, 1, "different aliases share the canonical cache");
let ambiguous = await streetRoute.POST(request({ ...streetBody, street: "Belgra" }));
assert.equal(ambiguous.status, 422);
assert.deepEqual((await ambiguous.json()).suggestions, ["Belgrad", "Bulgară"]);
assert.equal(streetFetches, 1);
externalFailure = Object.assign(new Error("choose"), { code: "ambiguous_street", status: 422, suggestions: ["Grenoble"] });
ambiguous = await streetRoute.POST(request({ ...streetBody, skip_cache: true }));
assert.equal(ambiguous.status, 422);
assert.deepEqual((await ambiguous.json()).suggestions, ["Grenoble"]);
assert.equal(fallbackCalls, 0);
externalFailure = Object.assign(new Error("offline"), { fallbackEligible: true });
streetResponse = await (await streetRoute.POST(request({ ...streetBody, skip_cache: true }))).json();
assert.equal(fallbackCalls, 0, "AWS backup remains disabled for canonical street lookups");
assert.equal(streetResponse.error, "service_unavailable");
console.log("Street route regressions passed: shared cache, aliases, previews, ambiguity, worker errors, disabled fallback.");

const adapter = await load("@/lib/cadastru-external-api", {
  "@/lib/external-api-usage": { getExternalApiDiagnosticHeaders: () => ({}), trackExternalApiUsage: () => {} },
}, {
  process: { env: { CADASTRU_EXTERNAL_API_BASE_URL: "https://worker.test/", CADASTRU_EXTERNAL_API_SECRET: "test-only" } },
  fetch: async () => Response.json({ ok: false, error: "ambiguous_street", suggestions: ["Belgrad", null, 42, "Bulgară"] }, { status: 422 }),
});
await assert.rejects(adapter.fetchExternalCadastruAddressData(streetBody), (error) => {
  assert.equal(error.code, "ambiguous_street");
  assert.equal(error.status, 422);
  assert.equal(error.fallbackEligible, false);
  assert.deepEqual([...error.suggestions], ["Belgrad", "Bulgară"]);
  return true;
});
const aliasesBeforeFailure = clone(tables.cadastru_address_aliases);
externalFailure = Object.assign(new Error("missing"), { status: 404, code: "not_found" });
assert.equal((await streetRoute.POST(request({ ...streetBody, skip_cache: true }))).status, 404);
assert.deepEqual(tables.cadastru_address_aliases, aliasesBeforeFailure);
console.log("Worker adapter regressions passed: typed suggestions, no fallback on ambiguity, no alias writes after failure.");

// Suggestions are generated only after the actual address has no result.
const { suggestRoadTypes, suggestStreets } = await load("@/lib/cadastru-street-suggestions");
for (const street of ["Radiceva", "Radischev", "Radișcev", "Радищева", "Radishcheva"]) {
  const suggestions = clone(suggestStreets({ city: "Balti", roadType: "str", street }));
  assert.equal(suggestions[0], "Alexandr Radișcev", street);
  assert(suggestions.length <= 3);
}
for (const street of ["G. Cosbuc", "G Cosbuc", "G. Coșbuk", "Д. Кошбука"]) {
  assert.equal(suggestStreets({ city: "Balti", roadType: "str", street })[0], "George Coșbuc", street);
}
assert(!suggestStreets({ city: "Balti", roadType: "str", street: "X. Cosbuc" }).includes("George Coșbuc"));
assert.deepEqual(clone(suggestStreets({ city: "Balti", roadType: "bd", street: "G. Cosbuc" })), []);
assert.deepEqual(clone(suggestStreets({ city: "Unknown", roadType: "str", street: "G. Cosbuc" })), []);
assert.deepEqual(clone(suggestStreets({ city: "Balti", roadType: "bd", street: "Radischev" })), []);
assert.deepEqual(clone(suggestStreets({ city: "Unknown", roadType: "str", street: "Radischev" })), []);
assert.deepEqual(clone(suggestStreets({ city: "Balti", roadType: "str", street: "xyzqwk" })), []);
assert.deepEqual(clone(suggestStreets({ city: "Balti", roadType: "str", street: "Ra" })), []);
assert(!suggestStreets({ city: "Balti", roadType: "str", street: "Alexandr Radișcev" }).includes("Alexandr Radișcev"));
assert(!suggestStreets({ city: "Chișinău", roadType: "str", street: "31 August 1988" }).includes("31 August 1989"));
assert.deepEqual(clone(suggestRoadTypes({ city: "Chișinău", roadType: "bd", street: "Miron costin" })),
  [{ road_type: "strada", street: "Miron Costin" }]);
assert.deepEqual(clone(suggestRoadTypes({ city: "Chișinău", roadType: "str", street: "Decebal" })),
  [{ road_type: "bulevard", street: "Decebal" }]);
assert.deepEqual(clone(suggestRoadTypes({ city: "Chișinău", roadType: "str", street: "Miron Costin" })), []);
assert.deepEqual(clone(suggestRoadTypes({ city: "Chișinău", roadType: "bd", street: "Decebal" })), []);
assert.deepEqual(clone(suggestRoadTypes({ city: "Unknown", roadType: "bd", street: "Miron Costin" })), []);

let suggestionFailure = Object.assign(new Error("missing"), { status: 404, code: "not_found" });
let backupFailure = Object.assign(new Error("Could not match land or buildings for Balti."), { code: "not_found" });
let backupLookups = 0;
const submitted = [];
const suggestionsRoute = await load("src/app/api/cadastru/address/route.js", {
  ...routeMocks,
  "@/lib/cadastru-external-api": { fetchExternalCadastruAddressData: async (fields) => {
    submitted.push(fields);
    if (suggestionFailure) throw suggestionFailure;
    return { lands: [{ cadastral_number: "0300101.001", address: `Bălți, str ${fields.street} ${fields.house_number}` }] };
  }, fetchExternalStreetSuggestions: async ({ city }) => ({ city, streets: city === "Stăuceni"
    ? [{ street: "Luceafărul", road_type: "strada" }, { street: "Other Type", road_type: "bulevard" }]
    : [] }) },
  "@/lib/cadastru-address-search": { getVerifiedAddressAlternative: () => null, findCadastralByAddress: async () => { backupLookups++; throw backupFailure; } },
});
const baltiRequest = { city: "Bălți", road_type: "strada", street: "Radiceva", house_number: "28", apartment_number: "7", skip_cache: true, search_context: "cadastru" };
const abbreviatedBody = { ...baltiRequest, street: "G. Cosbuc", house_number: "13", apartment_number: "18" };
let abbreviated = await suggestionsRoute.POST(request(abbreviatedBody));
assert.equal(abbreviated.status, 404);
assert.equal(submitted.at(-1).street, "George Coșbuc", "initials expand before the external lookup");
assert.equal(submitted.at(-1).house_number, "13");
assert.equal(submitted.at(-1).apartment_number, "18");
suggestionFailure = null;
abbreviated = await suggestionsRoute.POST(request(abbreviatedBody));
assert.equal(abbreviated.status, 200);
const abbreviatedPayload = await abbreviated.json();
assert.equal(abbreviatedPayload.request_address, "Bălți, str G. Cosbuc 13 ap 18");
assert.equal(abbreviatedPayload.resolved_address, "Bălți, str George Coșbuc 13 ap 18");
assert.equal(abbreviatedPayload.street_resolution.status, "abbreviation");
const misspelledInitials = await suggestionsRoute.POST(request({ ...abbreviatedBody, street: "G. Cosbcu" }));
assert.equal(misspelledInitials.status, 200);
const misspelledPayload = await misspelledInitials.json();
assert.equal(misspelledPayload.street_resolution.status, "typo");
assert.equal(submitted.at(-1).street, "George Coșbuc");
assert.equal(submitted.at(-1).house_number, abbreviatedBody.house_number);
assert.equal(submitted.at(-1).apartment_number, abbreviatedBody.apartment_number);
suggestionFailure = Object.assign(new Error("missing"), { status: 404, code: "not_found" });
submitted.length = 0;
const aliasesBeforeSuggestions = clone(tables.cadastru_address_aliases);
let suggested = await suggestionsRoute.POST(request(baltiRequest));
assert.equal(suggested.status, 404);
assert.equal((await suggested.json()).suggestions[0], "Alexandr Radișcev");
assert.equal(submitted[0].street, "Radiceva", "original spelling is attempted before suggesting alternatives");
assert.equal(submitted.length, 1, "suggestions do not trigger speculative lookups");
assert.deepEqual(tables.cadastru_address_aliases, aliasesBeforeSuggestions);
suggestionFailure = null;
suggested = await suggestionsRoute.POST(request({ ...baltiRequest, street: "Alexandr Radișcev" }));
assert.equal(suggested.status, 200);
assert.equal((await suggested.json()).suggestions, undefined);
assert.equal(submitted.at(-1).house_number, "28");
assert.equal(submitted.at(-1).apartment_number, "7");
suggestionFailure = Object.assign(new Error("offline"), { status: 502 });
suggested = await suggestionsRoute.POST(request(baltiRequest));
assert.equal(suggested.status, 502);
assert.equal((await suggested.json()).suggestions, undefined);
suggestionFailure.fallbackEligible = true;
suggested = await suggestionsRoute.POST(request(baltiRequest));
assert.equal(suggested.status, 503);
assert.equal((await suggested.json()).suggestions, undefined);
assert.equal(backupLookups, 0);
backupFailure = Object.assign(new Error("timeout"), { name: "TimeoutError" });
suggested = await suggestionsRoute.POST(request(baltiRequest));
assert.equal(suggested.status, 503);
const timeoutPayload = await suggested.json();
assert.equal(timeoutPayload.error, "service_unavailable");
assert.equal(timeoutPayload.suggestions, undefined);
const wrongRoadType = { city: "Chișinău", road_type: "bulevard", street: "Miron costin",
  house_number: "114", apartment_number: "24", skip_cache: true, search_context: "cadastru" };
suggestionFailure = Object.assign(new Error("missing"), { status: 404, code: "not_found" });
let roadTypeResponse = await suggestionsRoute.POST(request(wrongRoadType));
assert.equal(roadTypeResponse.status, 404);
assert.deepEqual(clone((await roadTypeResponse.json()).road_type_suggestions),
  [{ road_type: "strada", street: "Miron Costin" }]);
assert.equal(submitted.at(-1).road_type, "bulevard", "the original road type is searched first");
suggestionFailure = Object.assign(new Error("timeout"), { code: "external_cadastru_timeout", fallbackEligible: true });
const previousBackupLookups = backupLookups;
roadTypeResponse = await suggestionsRoute.POST(request(wrongRoadType));
assert.equal(roadTypeResponse.status, 503);
assert.deepEqual(clone((await roadTypeResponse.json()).road_type_suggestions),
  [{ road_type: "strada", street: "Miron Costin" }]);
assert.equal(submitted.at(-1).road_type, "bulevard", "the timeout does not trigger an automatic retry");
assert.equal(backupLookups, previousBackupLookups, "known road-type mismatch skips the repeated slow local lookup after worker timeout");
const providerOnly = await suggestionsRoute.POST(request({ city: "Stăuceni", road_type: "strada", street: "Luceafarul Nou", house_number: "10", skip_cache: true }));
assert.equal(providerOnly.status, 404);
assert.deepEqual((await providerOnly.json()).suggestions, ["Luceafărul"], "provider-only streets are offered after local suggestions are exhausted");
console.log("Did-you-mean regressions passed: RO/RU spellings, scope, original lookup first, no-data-only suggestions, retry identity and timeout exclusion.");

// Ambiguous initials must offer full names before any cache or provider lookup.
const { createStreetResolver, normalizeStreetName, inspectStreetAddress } = await load("@/lib/cadastru-streets/street-resolver");
const initialsResolver = createStreetResolver([
  { city: "Bălți", road_type: "str", street: "George Coșbuc" },
  { city: "Bălți", road_type: "str", street: "Gheorghe Coșbuc" },
  { city: "Bălți", road_type: "str", street: "Nikolai Zelinski" },
]);
const ambiguousInitialsRoute = await load("src/app/api/cadastru/address/route.js", {
  ...routeMocks,
  "@/lib/cadastru-streets/street-resolver": { resolveStreet: initialsResolver, normalizeStreetName, inspectStreetAddress },
  "@/lib/cadastru-records": { getCadastruRecordByAddress: () => { throw new Error("Ambiguity must not read cache"); }, persistCadastruAddressResult: () => { throw new Error("Ambiguity must not write cache"); } },
  "@/lib/cadastru-external-api": { fetchExternalCadastruAddressData: () => { throw new Error("Ambiguity must not query worker"); } },
});
const ambiguousInitials = await ambiguousInitialsRoute.POST(request(abbreviatedBody));
assert.equal(ambiguousInitials.status, 422);
assert.deepEqual((await ambiguousInitials.json()).suggestions, ["George Coșbuc", "Gheorghe Coșbuc"]);
for (const [street, choices] of [
  ["G. Cosbcu", ["George Coșbuc", "Gheorghe Coșbuc"]],
  ["N. Zelinschi", ["Nikolai Zelinski"]],
  ["Nikolai Zelinschi", ["Nikolai Zelinski"]],
]) {
  const uncertain = await ambiguousInitialsRoute.POST(request({ ...abbreviatedBody, street }));
  assert.equal(uncertain.status, 422);
  const payload = await uncertain.json();
  assert.equal(payload.error, "ambiguous_street");
  assert.deepEqual(payload.suggestions, choices);
}
console.log("Combined spelling regressions passed: automatic clear correction, bounded choices without aliases or provider/cache access, and exact house/apartment forwarding.");

// Pasted street/house conflicts are input errors, before cache and provider calls.
let inputConflictPending = true;
const inputSubmissions = [];
const inputRoute = await load("src/app/api/cadastru/address/route.js", {
  ...routeMocks,
  "@/lib/cadastru-records": {
    getCadastruRecordByAddress: async () => { assert.equal(inputConflictPending, false, "conflict must not read cache"); return null; },
    persistCadastruAddressResult: async (payload) => { assert.equal(inputConflictPending, false, "conflict must not save aliases"); return payload; },
  },
  "@/lib/cadastru-external-api": { fetchExternalCadastruAddressData: async (fields) => {
    assert.equal(inputConflictPending, false, "conflict must not call provider");
    inputSubmissions.push(fields);
    return { cadastral_number: "0100111.083.01.016", apartment: { address: `Chișinău, bd Dacia ${fields.house_number} ap 16`, area_m2: 60 } };
  } },
});
const pastedBody = { city: "Chișinău", road_type: "bulevard", street: "DACIA BD. 47/2", house_number: "47", apartment_number: "16", search_context: "cadastru" };
let inputResponse = await inputRoute.POST(request(pastedBody));
assert.equal(inputResponse.status, 422);
const inputConflict = await inputResponse.json();
assert.equal(inputConflict.error, "address_fields_conflict");
assert.deepEqual(inputConflict.corrections, [{ street: "Dacia", house_number: "47/2" }, { street: "Dacia", house_number: "47" }]);
assert.equal(inputSubmissions.length, 0);
inputConflictPending = false;
for (const correction of inputConflict.corrections) {
  inputResponse = await inputRoute.POST(request({ ...pastedBody, ...correction, skip_cache: true }));
  assert.equal(inputResponse.status, 200);
  assert.equal(inputSubmissions.at(-1).street, "Dacia");
  assert.equal(inputSubmissions.at(-1).house_number, correction.house_number);
  assert.equal(inputSubmissions.at(-1).apartment_number, "16");
}
inputResponse = await inputRoute.POST(request({ ...pastedBody, house_number: "47/2", skip_cache: true }));
const cleanedInput = await inputResponse.json();
assert.equal(inputResponse.status, 200);
assert.equal(cleanedInput.street_resolution.status, "cleaned");
assert.equal(cleanedInput.request_address, "Chișinău, bd DACIA BD. 47/2 47/2 ap 16");
assert.equal(cleanedInput.resolved_address, "Chișinău, bd Dacia 47/2 ap 16");
console.log("Pasted address regressions passed: no calls/cache on conflict, explicit choices, unchanged apartments, redundant cleanup.");

// Exercise actual worker telemetry, signed correlation and route recovery with isolated DB/fetch mocks.
cache.clear(); tables.cadastru_records.length = 0; tables.cadastru_address_aliases.length = 0;
tables.external_api_usage_events.length = 0;
const recoveryMocks = { ...routeMocks };
delete recoveryMocks["@/lib/cadastru-external-api"];
let backupHasResult = false;
recoveryMocks["@/lib/cadastru-address-search"] = {
  getVerifiedAddressAlternative: () => null,
  findCadastralByAddress: async () => {
    if (!backupHasResult) throw Object.assign(new Error("Could not match land or buildings for Balti."), { code: "not_found" });
    return { lands: [{ cadastral_number: "0300101.001", address: "Bălți, str Alexandr Radișcev 28" }] };
  },
};
const recoveryEnv = { NODE_ENV: "production", CADASTRU_EXTERNAL_API_BASE_URL: "https://worker.test/", CADASTRU_EXTERNAL_API_SECRET: "test-only" };
let workerMissing = true, workerUnavailable = false, workerRequests = 0;
const workerFetch = async (_url, options) => {
  workerRequests++;
  const fields = JSON.parse(options.body);
  assert.equal(fields.suggestion_recovery_token, undefined, "correlation is never sent to the worker");
  if (workerUnavailable) return Response.json({ ok: false, error: "offline" }, { status: 502 });
  if (workerMissing) return Response.json({ ok: false, error: "not_found" }, { status: 404 });
  return Response.json({ ok: true, data: { cadastral_number: "0300101.001.01.007", apartment: { address: "Bălți, str Alexandr Radișcev 28 ap 7", area_m2: 50 } } });
};
const recoveryRoute = await load("src/app/api/cadastru/address/route.js", recoveryMocks, { process: { env: recoveryEnv }, fetch: workerFetch });
const createFailure = async () => {
  workerMissing = true;
  const response = await recoveryRoute.POST(request(baltiRequest));
  assert.equal(response.status, 404);
  const failure = await response.json();
  assert(failure.suggestion_recovery_token, "failed event exists before returning its retry token");
  const event = tables.external_api_usage_events.at(-1);
  assert.equal(event.status, "failure");
  assert.equal(event.request_payload.street, "Radiceva");
  assert.equal(event.request_payload.apartment_number, "7", "failed worker logs retain the submitted apartment number");
  return { failure, event };
};
const retryLookupId = crypto.randomUUID();
const retryBody = (failure) => ({ ...baltiRequest, lookup_id: retryLookupId, street: failure.suggestions[0], suggestion_recovery_token: failure.suggestion_recovery_token });
let failed = await createFailure();
const buildingFailure = await recoveryRoute.POST(request({ ...baltiRequest, apartment_number: "" }));
assert.equal(buildingFailure.status, 404);
assert.equal(Object.hasOwn(tables.external_api_usage_events.at(-1).request_payload, "apartment_number"), false, "building-only failures omit an apartment that was not entered");
let retry = await recoveryRoute.POST(request(retryBody(failed.failure)));
assert.equal(retry.status, 404);
assert(failed.event.suggestion_recovery.clicked_at, "failed suggestion retries still record the selection");
assert.equal(failed.event.suggestion_recovery.recovered_at, undefined, "a clicked suggestion that fails is not recovery");
workerMissing = false;
hasCredit = false;
retry = await recoveryRoute.POST(request(retryBody(failed.failure)));
assert.equal(retry.status, 200);
assert.equal((await retry.json()).full_access, false, "masked previews still count as found results");
assert.equal(failed.event.status, "failure", "recovered rows remain in the Failed filter");
assert.equal(failed.event.suggestion_recovery.suggested_street, "Alexandr Radișcev");
assert.equal(failed.event.suggestion_recovery.lookup_source, "api");
assert.equal(failed.event.suggestion_recovery.retry_lookup_id, retryLookupId);
assert(failed.event.suggestion_recovery.clicked_at);
const firstRecovery = clone(failed.event.suggestion_recovery);
await recoveryRoute.POST(request(retryBody(failed.failure)));
assert.deepEqual(failed.event.suggestion_recovery, firstRecovery, "first successful retry is retained");

failed = await createFailure();
workerMissing = false;
const callsBeforeCacheRetry = workerRequests;
retry = await recoveryRoute.POST(request({ ...retryBody(failed.failure), skip_cache: false }));
assert.equal(retry.status, 200);
assert.equal(workerRequests, callsBeforeCacheRetry, "corrected address may come from the cache");
assert.equal(failed.event.suggestion_recovery.lookup_source, "cache");

failed = await createFailure();
workerUnavailable = true;
backupHasResult = true;
retry = await recoveryRoute.POST(request(retryBody(failed.failure)));
assert.equal(retry.status, 503, "worker outage never invokes the retained local backup");
assert(failed.event.suggestion_recovery.clicked_at);
assert.equal(failed.event.suggestion_recovery.recovered_at, undefined);
workerUnavailable = false;
backupHasResult = false;

failed = await createFailure();
workerMissing = false;
await recoveryRoute.POST(request({ ...retryBody(failed.failure), suggestion_recovery_token: undefined }));
assert.equal(failed.event.suggestion_recovery, undefined, "manual corrected searches do not mark the failed call");
await recoveryRoute.POST(request({ ...retryBody(failed.failure), house_number: "29" }));
assert.equal(failed.event.suggestion_recovery, undefined, "a different property cannot recover the failed call");
await recoveryRoute.POST(request({ ...retryBody(failed.failure), suggestion_recovery_token: `${failed.failure.suggestion_recovery_token}x` }));
assert.equal(failed.event.suggestion_recovery, undefined, "tampered tokens cannot annotate telemetry");
const recoveryHelpers = await load("@/lib/cadastru-suggestion-recovery", {}, { process: { env: recoveryEnv } });
const tokenAddress = { city: "Bălți", roadType: "str", street: "Alexandr Radișcev", houseNumber: "28", apartmentNumber: "7" };
assert(recoveryHelpers.readSuggestionRecoveryToken(failed.failure.suggestion_recovery_token, tokenAddress));
for (const changes of [{ city: "Chișinău" }, { roadType: "bd" }, { apartmentNumber: "8" }, { street: "Grenoble" }]) {
  assert.equal(recoveryHelpers.readSuggestionRecoveryToken(failed.failure.suggestion_recovery_token, { ...tokenAddress, ...changes }), null);
}
const futureHelpers = await load("@/lib/cadastru-suggestion-recovery", {}, {
  process: { env: recoveryEnv }, Date: class extends Date { static now() { return Date.now() + 61 * 60 * 1000; } },
});
assert.equal(futureHelpers.readSuggestionRecoveryToken(failed.failure.suggestion_recovery_token, tokenAddress), null, "tokens expire after one hour");

const developmentRoute = await load("src/app/api/cadastru/address/route.js", recoveryMocks, {
  process: { env: { ...recoveryEnv, NODE_ENV: "development" } }, fetch: workerFetch,
});
const eventsBeforeDev = tables.external_api_usage_events.length;
await developmentRoute.POST(request(retryBody(failed.failure)));
assert.equal(tables.external_api_usage_events.length, eventsBeforeDev);
assert.equal(failed.event.suggestion_recovery, undefined, "development retries do not update production statistics");
workerMissing = true;
const devFailure = await (await developmentRoute.POST(request(baltiRequest))).json();
assert.equal(devFailure.suggestion_recovery_token, undefined);
console.log("Suggestion recovery regressions passed: failed versus successful clicks, previews, cache results, disabled local fallback, original status, first success, manual edits, token tampering/expiry, property identity and development suppression.");

// A confirmation response does not persist a property result or consume a credit.
const houseFields = { city: "Chișinău", road_type: "strada", street: "Ion Creangă", house_number: "82", apartment_number: "167", skip_cache: true };
const houseAlternative = { city: "Chișinău", road_type: "strada", street: "Ion Creangă", house_number: "82/1", apartment_number: "167" };
let houseWrites = 0, houseCredits = 0, houseBackup = 0, houseWorkerCalls = 0, houseUnavailable = false, houseConfirmed = false, houseCachedMatch = null;
const houseRoute = await load("src/app/api/cadastru/address/route.js", {
  ...routeMocks,
  "@/lib/cadastru-records": { getCadastruRecordByAddress: async () => null,
    persistCadastruAddressResult: async (payload, options) => {
      houseWrites++; assert.equal(options.requestAddress, "Chișinău, str Ion Creangă 82/1 ap 167"); return payload;
    } },
  "@/lib/paid-feature-usage": { ...routeMocks["@/lib/paid-feature-usage"],
    checkFeatureAccess: async () => { houseCredits++; return { allowed: true }; },
    consumeFeatureCredit: async () => { houseCredits++; return { allowed: true }; } },
  "@/lib/cadastru-external-api": { fetchExternalCadastruAddressData: async (fields) => {
    houseWorkerCalls++;
    if (houseConfirmed) {
      assert.equal(fields.house_number, "82/1");
      return { cadastral_number: "0100511.115.01.167", matched_address: "Chișinău, str Ion Creangă 82/1" };
    }
    if (houseUnavailable) throw Object.assign(new Error("offline"), { code: "service_unavailable", fallbackEligible: true });
    assert.equal(fields.house_number, "82");
    throw Object.assign(new Error("confirm"), { code: "address_confirmation_required", status: 422,
      addressSuggestions: [houseAlternative, { ...houseAlternative, city: "Bălți" }, { ...houseAlternative, house_number: "83/1" },
        { ...houseAlternative, apartment_number: "168" }] });
  } },
  "@/lib/cadastru-address-search": { getVerifiedAddressAlternative: (address) => {
    if (houseCachedMatch) assert.equal(address, "Chișinău, str Ion Creangă 82/1 ap 167");
    return houseCachedMatch;
  }, findCadastralByAddress: async () => {
    houseBackup++;
    throw Object.assign(new Error("confirm"), { code: "address_confirmation_required", address_suggestions: [houseAlternative] });
  } },
});
let houseResponse = await houseRoute.POST(request(houseFields));
assert.equal(houseResponse.status, 422);
assert.deepEqual(clone((await houseResponse.json()).address_suggestions), [houseAlternative]);
assert.equal(houseWrites, 0); assert.equal(houseCredits, 0); assert.equal(houseBackup, 0);
houseUnavailable = true;
houseResponse = await houseRoute.POST(request(houseFields));
assert.equal(houseResponse.status, 503, "worker failure does not trigger local suggestion lookups");
assert.equal(houseWrites, 0); assert.equal(houseCredits, 0); assert.equal(houseBackup, 0);
houseConfirmed = true;
houseResponse = await houseRoute.POST(request({ ...houseFields, house_number: "82/1" }));
assert.equal(houseResponse.status, 200);
assert.equal(houseWrites, 1); assert.equal(houseCredits, 1);

houseConfirmed = false;
houseCachedMatch = { cadastral_number: "0100511.115.01.167", matched_address: "Chișinău, str Ion Creangă 82/1" };
const houseCallsBeforeCache = houseWorkerCalls;
houseResponse = await houseRoute.POST(request({ ...houseFields, house_number: "82/1" }));
assert.equal(houseResponse.status, 200, "cached local confirmation skips the unavailable worker");
assert.equal(houseWorkerCalls, houseCallsBeforeCache);
assert.equal(houseBackup, 0); assert.equal(houseWrites, 2); assert.equal(houseCredits, 2);
houseCachedMatch = null;

let houseTimeout;
const houseAdapter = await load("@/lib/cadastru-external-api", {
  "@/lib/external-api-usage": { getExternalApiDiagnosticHeaders: () => ({}), trackExternalApiUsage: () => {} },
}, {
  process: { env: { CADASTRU_EXTERNAL_API_BASE_URL: "https://worker.test/", CADASTRU_EXTERNAL_API_SECRET: "test-only" } },
  AbortSignal: { timeout: (ms) => { houseTimeout = ms; return AbortSignal.timeout(ms); } },
  fetch: async () => Response.json({ ok: false, error: "address_confirmation_required",
    address_suggestions: [houseAlternative, null, { city: "Chișinău" }] }, { status: 422 }),
});
await assert.rejects(houseAdapter.fetchExternalCadastruAddressData(houseFields, { trackUsage: false }), (error) => {
  assert.equal(error.code, "address_confirmation_required"); assert.equal(error.status, 422);
  assert.equal(error.fallbackEligible, false); assert.deepEqual(clone(error.addressSuggestions), [houseAlternative]); return true;
});
assert.equal(houseTimeout, 45_000, "address lookups allow the registry fallback to finish");

let houseLocalCalls = 0, houseLocalDown = false, houseLocalNow = Date.now();
const houseLocal = await load("@/lib/cadastru-address-search", {}, { Date: class extends Date { static now() { return houseLocalNow; } }, fetch: async (url, options = {}) => {
  houseLocalCalls++;
  if (houseLocalDown) throw new Error("offline");
  const host = new URL(url).hostname;
  if (host === "nominatim.openstreetmap.org") return Response.json([]);
  assert.equal(host, "www.cadastru.md");
  if (options.method !== "POST") return new Response('<input name="p_instance" value="12345">');
  const body = new URLSearchParams(options.body);
  if (body.get("p_request") === "APPLICATION_PROCESS=jQuery_Auto") return new Response("0100511115: mun. Chișinău, str. Ion Creangă 82/1");
  assert.equal(body.get("p_request"), "APPLICATION_PROCESS=GET_INFO_RBI");
  return new Response('<div class="infoConstr">Adresa: mun. Chișinău, str. Ion Creangă 82/1<br><a onclick="getDetailedInfo(\'0100511.115.01.167\',3)"><i>167</i></a></div>');
} });
await assert.rejects(houseLocal.findCadastralByAddress("Chișinău, str Ion Creangă 82 ap 167"), (error) => {
  assert.equal(error.code, "address_confirmation_required");
  assert.deepEqual(clone(error.address_suggestions), [houseAlternative]); return true;
});
houseLocalDown = true;
const houseLocalCallsBeforeConfirm = houseLocalCalls;
const confirmedLocal = await houseLocal.findCadastralByAddress("Chișinău, str Ion Creangă 82/1 ap 167");
assert.equal(confirmedLocal.cadastral_number, "0100511.115.01.167");
assert.equal(confirmedLocal.parsed_input.houseNumber, "82/1");
confirmedLocal.cadastru_search_candidate.address = "changed";
assert.notEqual(houseLocal.getVerifiedAddressAlternative("Chișinău, str Ion Creangă 82/1 ap 0167").cadastru_search_candidate.address, "changed");
for (const input of ["Chișinău, str Ion Creangă 82 ap 167", "Chișinău, str Ion Creangă 82/2 ap 167", "Chișinău, str Ion Creangă 82/1 ap 168", "Bălți, str Ion Creangă 82/1 ap 167", "Chișinău, bd Ion Creangă 82/1 ap 167", "Chișinău, str Mihail Lomonosov 82/1 ap 167"]) {
  assert.equal(houseLocal.getVerifiedAddressAlternative(input), null, "different addresses miss the confirmation cache");
}
assert.equal(houseLocalCalls, houseLocalCallsBeforeConfirm, "local confirmation makes no upstream requests");
houseLocalNow += 5 * 60_000 - 1;
assert(houseLocal.getVerifiedAddressAlternative("Chișinău, str Ion Creangă 82/1 ap 167"));
houseLocalNow++;
assert.equal(houseLocal.getVerifiedAddressAlternative("Chișinău, str Ion Creangă 82/1 ap 167"), null, "cache reads do not extend expiry");
await assert.rejects(houseLocal.findCadastralByAddress("Chișinău, str Ion Creangă 82/1 ap 167"), (error) => error.code === "service_unavailable");
assert(houseLocalCalls > houseLocalCallsBeforeConfirm, "expired confirmation performs a fresh lookup");
console.log("House confirmation regressions passed: exact official alternative, worker/local forwarding, bounded address timeout, five-minute match reuse without upstream calls, normal confirmed saves and credits.");

// Recorded registry addresses exercise locality validation, signing and storage.
const localityCases = [
  { city: "Vadul lui Vodă", street: "Mircea cel Bătrân", house_number: "6", number: "3158206.066",
    official: "mun. Chișinău, or. Vadul lui Vodă, str. Mircea cel Bătrân 6" },
  { city: "Tohatin", street: "Mihail Sadoveanu", house_number: "45", number: "0146114.036",
    official: "mun. Chișinău, com. Tohatin, sat. Tohatin, str. Mihail Sadoveanu 45" },
];
for (const record of localityCases) {
  let detailAddress = record.official;
  let parentGeocode = false;
  const lookup = await load("@/lib/cadastru-address-search", {}, {
    fetch: async (url, options = {}) => {
      const host = new URL(url).hostname;
      if (host === "nominatim.openstreetmap.org") return Response.json(parentGeocode ? [{ lat: "47", lon: "28",
        address: { village: record.city, city: "Chișinău", road: `Strada ${record.street}`, house_number: record.house_number } }] : []);
      assert.equal(host, "www.cadastru.md", "No live upstream calls");
      if (options.method !== "POST") return new Response('<input name="p_instance" value="12345">');
      const body = new URLSearchParams(options.body);
      switch (body.get("p_request")) {
        case "APPLICATION_PROCESS=jQuery_Auto": return new Response(`${record.number.replaceAll(".", "")} : ${record.official}`);
        case "APPLICATION_PROCESS=GET_INFO_RBI": return new Response(`<a onclick="getDetailedInfo('${record.number}',1)">Land</a><a onclick="getDetailedInfo('${record.number}.01',2)">Building</a>`);
        case "APPLICATION_PROCESS=GET_DETAIL_DATA": return new Response(`<table><tr><td>Adresa</td><td>${detailAddress}</td></tr></table>`);
        default: throw new Error(`Unexpected upstream: ${body}`);
      }
    },
  });
  const input = `${record.city}, str ${record.street} ${record.house_number}`;
  const result = await lookup.findCadastralByAddress(input);
  assert.equal(result.lands[0].cadastral_number, record.number);
  assert.equal(result.buildings[0].cadastral_number, `${record.number}.01`);
  parentGeocode = true;
  await assert.rejects(lookup.findCadastralByAddress(input.replace(record.city, "Chișinău")), /Could not match/);
  parentGeocode = false;
  await assert.rejects(lookup.findCadastralByAddress(`${input}/1`), /Could not match/);
  detailAddress = `mun. Chișinău, or. Orhei, str. ${record.street} ${record.house_number}`;
  await assert.rejects(lookup.findCadastralByAddress(input), /Could not match/);

  const fields = { city: record.city, road_type: "str", street: record.street, house_number: record.house_number };
  const signedAdapter = await load("@/lib/cadastru-external-api", {
    "@/lib/external-api-usage": { getExternalApiDiagnosticHeaders: () => ({}), trackExternalApiUsage: () => {} },
  }, {
    process: { env: { CADASTRU_EXTERNAL_API_BASE_URL: "https://worker.test/", CADASTRU_EXTERNAL_API_SECRET: "locality-only-test" } },
    fetch: async (url, options) => {
      assert.equal(url, "https://worker.test/v1/cadastru/address");
      assert.equal(options.method, "POST");
      assert.deepEqual(JSON.parse(options.body), fields);
      const signature = crypto.createHmac("sha256", "locality-only-test")
        .update(options.headers["X-Catdai-Timestamp"]).update("\n").update(options.body).digest("hex");
      assert.equal(options.headers["X-Catdai-Signature"], `sha256=${signature}`);
      return Response.json({ ok: true, data: clone(result) });
    },
  });
  assert.deepEqual(clone(await signedAdapter.fetchExternalCadastruAddressData(fields, { trackUsage: false })), clone(result));
  await storage.persistCadastruRecord({ cadastral_number: record.number, address: record.official }, { officialFetch: true });
  const row = tables.cadastru_records.find((row) => row.cadastral_number === record.number);
  assert.equal(row.city, record.city);
  assert.equal(row.region, "mun. Chișinău", "settlement and parent municipality stay separate");
}
await storage.persistCadastruRecord({ cadastral_number: "0146114.999", address: "mun. Chișinău, sat. Unknown, str. Florilor 6" }, { officialFetch: true });
assert.equal(tables.cadastru_records.find((row) => row.cadastral_number === "0146114.999").city, null, "unknown settlements cannot become the parent city");
console.log("Locality regressions passed: signed worker fields, local land/building fallback, parent/suffix/detail rejection and separate stored city/region.");

// Worker outages must stay distinct from confirmed empty local lookups.
for (const mode of ["http503", "gateway", "network", "timeout", "invalid"]) {
  let localCalls = 0;
  const outageRoute = await load("src/app/api/cadastru/address/route.js", {
    ...recoveryMocks,
    "@/lib/cadastru-address-search": { getVerifiedAddressAlternative: () => null, findCadastralByAddress: async () => {
      localCalls++;
      throw Object.assign(new Error("Could not match apartment 59."), { code: "not_found" });
    } },
  }, {
    process: { env: recoveryEnv }, fetch: async () => {
      if (mode === "network") throw new TypeError("fetch failed");
      if (mode === "timeout") throw Object.assign(new Error("timed out"), { name: "TimeoutError" });
      if (mode === "invalid") return new Response("<html>Maintenance</html>");
      if (mode === "gateway") return new Response("Bad Gateway", { status: 502 });
      return Response.json({ ok: false, error: "service_unavailable" }, { status: 503 });
    },
  });
  const response = await outageRoute.POST(request({ city: "Chișinău", road_type: "bulevard", street: "Decebal", house_number: "63", apartment_number: "59", search_context: "cadastru", skip_cache: true }));
  const payload = await response.json();
  assert.equal(response.status, 503, mode);
  assert.equal(localCalls, 0, "no local lookup on worker failure");
  assert.equal(payload.error, "service_unavailable");
  assert.equal(payload.suggestions, undefined);
  assert.equal(payload.suggestion_recovery_token, undefined);
  assert.equal(tables.external_api_usage_events.at(-1).request_payload.apartment_number, "59");
  assert.match(tables.external_api_usage_events.at(-1).response_headers["x-request-id"], /^[a-f0-9-]{36}$/);
}

// Exercise actual local upstream handling, not only the route's error mapping.
for (const mode of ["empty", "http503", "timeout", "session", "apex", "geodata", "fallback"]) {
  const localLookup = await load("@/lib/cadastru-address-search", {}, {
    fetch: async (url, options = {}) => {
      const host = new URL(url).hostname;
      if (host === "nominatim.openstreetmap.org") return Response.json(["geodata", "fallback"].includes(mode) ? [{ lat: "47", lon: "28.8",
        display_name: "63, Bulevardul Decebal, Chișinău", address: { city: "Chișinău", road: "Bulevardul Decebal", house_number: "63" } }] : []);
      if (host === "geodata.gov.md") return new Response("Bad Gateway", { status: 502 });
      assert.equal(host, "www.cadastru.md");
      if (mode === "http503") return new Response("Unavailable", { status: 503 });
      if (mode === "timeout") throw Object.assign(new Error("timed out"), { name: "TimeoutError" });
      if (options.method !== "POST") return new Response(mode === "session" ? "<html>Maintenance</html>" : '<input name="p_instance" value="12345">');
      if (mode === "apex") return new Response("ORA-12541: TNS:no listener");
      const body = new URLSearchParams(options.body);
      if (body.get("p_request") === "APPLICATION_PROCESS=jQuery_Auto") return new Response(mode === "fallback" ? "0100106.131: mun. Chișinău, bd. Decebal 63" : "");
      return new Response('<div class="infoConstr">Adresa: mun. Chișinău, bd. Decebal 63<br><a onclick="getDetailedInfo(\'0100106.131.01.059\',3)"><i>59</i></a></div>');
    },
  });
  if (mode === "fallback") {
    assert.equal((await localLookup.findCadastralByAddress("Chișinău, bd Decebal 63 ap 59")).cadastral_number, "0100106.131.01.059");
  } else {
    for (const address of ["Chișinău, bd Decebal 63", "Chișinău, bd Decebal 63 ap 59"]) {
      await assert.rejects(localLookup.findCadastralByAddress(address), (error) => error.code === (mode === "empty" ? "not_found" : "service_unavailable"), `${mode}: ${address}`);
    }
  }
}
console.log("Outage regressions passed: real no-data, provider failures, worker transport, apartment telemetry, no suggestions and successful fallback.");

// Nearby enrichment runs after the cadastral result and keeps the original snapshot expiry.
const nearbyNumber = "0100106.131.01.099";
const nearbyParsing = await load("@/lib/cadastru-nearby");
const parcelLocation = { latitude: 46.88383418, longitude: 29.296051565 };
const nearbyParcelPayload = { cadastral_number: "1014203.418", lands: [{ cadastral_number: "1014203.418",
  address: "r-nul Anenii Noi, sat. Bulboaca", map_location: parcelLocation }] };
assert.deepEqual(clone(nearbyParsing.nearbyInputFromCadastru(nearbyParcelPayload)), parcelLocation);
for (const payload of [
  { map_location: parcelLocation }, { building: { map_location: parcelLocation } },
  { apartment: { map_location: parcelLocation } }, { buildings: [{ map_location: parcelLocation }] },
  { map_location: { latitude: null, longitude: 29 }, ...nearbyParcelPayload },
]) assert.deepEqual(clone(nearbyParsing.nearbyInputFromCadastru(payload)), parcelLocation);
assert.deepEqual(clone(nearbyParsing.nearbyInputFromCadastru({ map_location: parcelLocation,
  request_address: "Chișinău, bd Decebal 63" })),
{ city: "Chișinău", road_type: "bulevard", street: "Decebal", house_number: "63" }, "exact house address keeps precedence");
for (const point of [null, { latitude: "47", longitude: 29 }, { latitude: 91, longitude: 29 },
  { latitude: 47, longitude: -181 }, { latitude: 47 }, { latitude: NaN, longitude: 29 },
  { latitude: 47, longitude: Infinity }]) {
  assert.equal(nearbyParsing.nearbyInputFromCadastru({ map_location: point }), null);
}
assert.equal(nearbyParsing.nearbyInputFromCadastru({ request_address: "r-nul Anenii Noi, sat. Bulboaca" }), null);
assert.deepEqual(clone(nearbyParsing.nearbyInputFromCadastru({ map_location: { latitude: 0, longitude: 0 } })),
  { latitude: 0, longitude: 0 });
assert.deepEqual(clone(nearbyParsing.nearbyAddressFromCadastru({
  apartment: { address: "mun. Chișinău, sect. Botanica, bd. Decebal 63, ap. 99" },
})), { city: "Chișinău", road_type: "bulevard", street: "Decebal", house_number: "63" });
assert.deepEqual(clone(nearbyParsing.nearbyAddressFromCadastru({
  request_address: "Chișinău, str 31 August 1989 14 ap 7",
})), { city: "Chișinău", road_type: "strada", street: "31 August 1989", house_number: "14" });
assert.deepEqual(clone(nearbyParsing.nearbyAddressFromCadastru({
  matched_address: "Chișinău, Bulevard Decebal, 63",
})), { city: "Chișinău", road_type: "bulevard", street: "Decebal", house_number: "63" });
await storage.persistCadastruRecord({ cadastral_number: nearbyNumber,
  apartment: { address: "mun. Chișinău, sect. Botanica, bd. Decebal 63, ap. 99", area_m2: 41 },
}, { officialFetch: true });
const nearbyRow = tables.cadastru_records.find((row) => row.cadastral_number === nearbyNumber);
const nearbyExpiry = nearbyRow.next_refresh_after;
const nearbyData = {
  attribution: "© OpenStreetMap contributors",
  categories: Object.fromEntries(["schools", "supermarkets", "pharmacies", "food", "parks", "public_transport"]
    .map((category) => [category, { available: ["schools", "food"].includes(category), places: category === "schools"
      ? [{ name: "School", osm_type: "node", osm_id: 1, walking_distance_m: 250, walking_duration_min: 3 }]
      : category === "food"
        ? [{ name: "Cafe", food_type: "cafe", osm_type: "node", osm_id: 2, walking_distance_m: 350, walking_duration_min: 4 }]
        : [] }])),
};
const legacyNearbyData = { ...nearbyData, categories: { ...nearbyData.categories } };
delete legacyNearbyData.categories.food;
assert.equal(nearbyParsing.validNearbyResult(legacyNearbyData), false, "nearby without food must be refreshed");
assert.equal(nearbyParsing.validNearbyResult(nearbyData), true);
await storage.persistCadastruNearby(await storage.getCadastruRecordByNumber(nearbyNumber), legacyNearbyData);
const nearbyUsage = await load("@/lib/external-api-usage");
const nearbyEventsBefore = tables.external_api_usage_events.length;
const signedNearby = await load("@/lib/cadastru-external-api", {
  "@/lib/external-api-usage": nearbyUsage,
}, {
  process: { env: { CADASTRU_EXTERNAL_API_BASE_URL: "https://worker.test/", CADASTRU_EXTERNAL_API_SECRET: "nearby-test" } },
  fetch: async (url, options) => {
    assert.equal(url, "https://worker.test/v1/nearby/address");
    assert.equal(options.method, "POST");
    assert.deepEqual(JSON.parse(options.body), { city: "Chișinău", road_type: "bulevard", street: "Decebal", house_number: "63" });
    const signature = crypto.createHmac("sha256", "nearby-test")
      .update(options.headers["X-Catdai-Timestamp"]).update("\n").update(options.body).digest("hex");
    assert.equal(options.headers["X-Catdai-Signature"], `sha256=${signature}`);
    return Response.json({ ok: true, data: nearbyData });
  },
});
assert.deepEqual(clone(await signedNearby.fetchExternalNearbyData({ city: "Chișinău", road_type: "bulevard", street: "Decebal", house_number: "63" })), nearbyData);
await new Promise((resolve) => setTimeout(resolve, 0));
assert.equal(tables.external_api_usage_events.length, nearbyEventsBefore + 1);
assert.equal(tables.external_api_usage_events.at(-1).service, "cadastru_nearby");
assert.equal(tables.external_api_usage_events.at(-1).status, "success");
const failedSignedNearby = await load("@/lib/cadastru-external-api", {
  "@/lib/external-api-usage": nearbyUsage,
}, {
  process: { env: { CADASTRU_EXTERNAL_API_BASE_URL: "https://worker.test/", CADASTRU_EXTERNAL_API_SECRET: "nearby-test" } },
  fetch: async () => Response.json({ ok: false, error: "routing_unavailable", message: "Walking routes are temporarily unavailable." }, { status: 503 }),
});
await assert.rejects(failedSignedNearby.fetchExternalNearbyData({ city: "Chișinău", road_type: "bulevard", street: "Decebal", house_number: "63" }),
  (error) => error.code === "routing_unavailable" && error.status === 503);
await new Promise((resolve) => setTimeout(resolve, 0));
assert.equal(tables.external_api_usage_events.length, nearbyEventsBefore + 2);
assert.equal(tables.external_api_usage_events.at(-1).service, "cadastru_nearby");
assert.equal(tables.external_api_usage_events.at(-1).status, "failure");
assert.equal(tables.external_api_usage_events.at(-1).error_code, "routing_unavailable");
let nearbyCalls = 0;
let nearbyResult = nearbyData;
const nearbyRouteMocks = {
  "next/server": { NextResponse: { json: (data, options = {}) => Response.json(data, options) } },
  "@/lib/rate-limit": { rateLimit: () => ({ check: () => ({ allowed: true }) }) },
  "@/lib/cadastru-records": storage,
  "@/lib/cadastru-external-api": { fetchExternalNearbyData: async (fields) => {
    nearbyCalls++;
    assert.deepEqual(clone(fields), { city: "Chișinău", road_type: "bulevard", street: "Decebal", house_number: "63" });
    if (nearbyResult instanceof Error) throw nearbyResult;
    return nearbyResult;
  } },
};
let nearbyRoute = await load("src/app/api/cadastru/nearby/route.js", nearbyRouteMocks);
const nearbyRequest = () => new Request("http://localhost/api/cadastru/nearby", {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ cadastral_number: nearbyNumber }),
});
assert.equal((await nearbyRoute.POST(nearbyRequest())).status, 200);
assert.equal(nearbyCalls, 1);
assert.equal(nearbyRow.next_refresh_after, nearbyExpiry, "nearby must not extend the official snapshot TTL");
assert.deepEqual(clone(nearbyRow.raw_payload.nearby), legacyNearbyData, "new nearby data is not duplicated into property JSONB");
assert.deepEqual(clone((await caching.readCadastruCache("number", nearbyNumber)).payload.nearby), legacyNearbyData);
assert.deepEqual(tables.cadastru_nearby[0].raw_payload, nearbyData, "nearby is saved in the shared building table");
const firstNearbyRow = clone(tables.cadastru_nearby[0]);
assert.equal(Date.parse(firstNearbyRow.expires_at) - Date.parse(firstNearbyRow.fetched_at), 90 * 86400 * 1000);
nearbyResult = new Error("worker offline");
assert.equal((await nearbyRoute.POST(nearbyRequest())).status, 200);
cache.clear();
assert.equal((await nearbyRoute.POST(nearbyRequest())).status, 200);
assert.equal(nearbyCalls, 1, "Redis and DB hits must reuse nearby data");
assert.deepEqual(tables.cadastru_nearby[0], firstNearbyRow, "hits do not renew the shared nearby deadline");

const fallbackNumber = "0100106.131.01.098";
const unrelatedAddress = "Chișinău, bd Unrelated 111 ap 98";
await storage.persistCadastruRecord({ cadastral_number: fallbackNumber,
  apartment: { address: "mun. Chișinău, bd. Decebal 63, ap. 98" },
}, { officialFetch: true });
const fallbackResponse = await nearbyRoute.POST(new Request("http://localhost/api/cadastru/nearby", {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ address: unrelatedAddress, cadastral_number: fallbackNumber }),
}));
assert.equal(fallbackResponse.status, 200, "a number-backed result can recover from a missing old address alias");
assert.equal(await storage.getCadastruRecordByAddress(unrelatedAddress), null, "unverified fallback addresses must not become aliases");

const nearbyAggregateAddress = "Chișinău, bd Decebal 63";
await storage.persistCadastruAddressResult({ status: "success", matched_address: nearbyAggregateAddress,
  lands: [{ cadastral_number: "0100106.131", address: nearbyAggregateAddress }],
  buildings: [{ cadastral_number: "0100106.131.01", address: nearbyAggregateAddress }],
}, { requestAddress: nearbyAggregateAddress, officialFetch: true });
const aggregateEntry = await storage.getCadastruRecordByAddress(nearbyAggregateAddress);
const aggregateExpiry = aggregateEntry.expiresAt;
const aggregateResponse = await nearbyRoute.POST(new Request("http://localhost/api/cadastru/nearby", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address: nearbyAggregateAddress }),
}));
assert.equal(aggregateResponse.status, 200);
assert.equal(nearbyCalls, 1, "number, apartment and building-address searches share the same nearby snapshot");
assert.equal((await storage.getCadastruRecordByAddress(nearbyAggregateAddress)).expiresAt, aggregateExpiry);
assert.equal((await storage.getCadastruRecordByAddress(nearbyAggregateAddress)).payload.nearby, undefined, "new aggregates do not duplicate nearby data");
const nearbySavedRow = tables.cadastru_nearby[0];
nearbySavedRow.fetched_at = new Date(Date.now() - 31 * 86400 * 1000).toISOString();
nearbySavedRow.expires_at = new Date(Date.now() - 86400 * 1000).toISOString();
const expiredNearby = clone(nearbySavedRow);
cache.clear();
const staleNearby = (await (await nearbyRoute.POST(nearbyRequest())).json()).nearby;
assert.equal(staleNearby.cache.stale, true);
assert.deepEqual(staleNearby.categories, nearbyData.categories);
assert.equal(staleNearby.cache.fetched_at, expiredNearby.fetched_at);
assert.deepEqual(nearbySavedRow, expiredNearby, "outage preserves the last complete nearby snapshot");
assert.equal([...cache.entries()].find(([key]) => key.includes(":nearby:v1:"))[1].expiresAt, expiredNearby.expires_at, "Redis retains the stale snapshot without renewing freshness");
await flushRefreshes();
nearbyRoute = await load("src/app/api/cadastru/nearby/route.js", nearbyRouteMocks);
nearbyResult = { categories: {} };
assert.equal((await nearbyRoute.POST(nearbyRequest())).status, 200, "malformed refresh falls back to saved nearby");
await flushRefreshes();
nearbyRoute = await load("src/app/api/cadastru/nearby/route.js", nearbyRouteMocks);
nearbyResult = { ...nearbyData, incomplete: true };
assert.equal((await (await nearbyRoute.POST(nearbyRequest())).json()).nearby.cache.stale, true);
await flushRefreshes();
assert.deepEqual(nearbySavedRow, expiredNearby, "incomplete refresh cannot overwrite saved nearby");
nearbyRow.next_refresh_after = new Date(Date.now() - 86400 * 1000).toISOString();
cache.clear();
nearbyResult = new Error("worker offline");
assert.equal(await storage.getCadastruRecordByNumber(nearbyNumber), null);
assert.equal((await nearbyRoute.POST(nearbyRequest())).status, 200, "expired property can resolve nearby fallback origin");
nearbyRow.next_refresh_after = nearbyExpiry;
nearbyRoute = await load("src/app/api/cadastru/nearby/route.js", nearbyRouteMocks);
nearbyResult = { ...nearbyData, search_radius_m: 2000 };
assert.equal((await (await nearbyRoute.POST(nearbyRequest())).json()).nearby.cache.stale, true, "the expired snapshot returns before a successful refresh");
await flushRefreshes();
const refreshedNearby = (await (await nearbyRoute.POST(nearbyRequest())).json()).nearby;
assert.equal(refreshedNearby.cache.stale, false);
assert.equal(refreshedNearby.search_radius_m, 2000);
assert.equal(tables.cadastru_nearby.length, 1);
assert.equal(nearbyRow.next_refresh_after, nearbyExpiry);
// Valid legacy data is copied once with its original property deadline, never aged from today.
tables.cadastru_nearby.length = 0;
await storage.persistCadastruNearby(aggregateEntry, nearbyData, nearbyAggregateAddress);
cache.clear();
const callsBeforeLegacy = nearbyCalls;
const promotedLegacy = await nearbyRoute.POST(new Request("http://localhost/api/cadastru/nearby", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address: nearbyAggregateAddress }),
}));
assert.equal(promotedLegacy.status, 200);
assert.equal(nearbyCalls, callsBeforeLegacy);
assert.equal(tables.cadastru_nearby[0].expires_at, aggregateExpiry, "legacy promotion keeps original freshness");
tables.cadastru_nearby.length = 0;
cache.clear();
nearbyResult = new Error("worker offline");
assert.equal((await nearbyRoute.POST(nearbyRequest())).status, 503, "no complete saved data means unavailable during outage");
nearbyResult = { ...nearbyData, incomplete: true };
assert.equal((await nearbyRoute.POST(nearbyRequest())).status, 200);
assert.equal(tables.cadastru_nearby.length, 0, "incomplete data is not saved for 30 days");
assert.equal((await nearbyRoute.POST(new Request("http://localhost/api/cadastru/nearby", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cadastral_number: "bad" }),
}))).status, 400);
// Parcel-only origins use stored coordinates, never coordinates supplied by the client.
await storage.persistCadastruRecord(nearbyParcelPayload, { officialFetch: true });
let coordinateNearbyCalls = 0;
let coordinateNearbyFailure = false;
const parcelNearbyRoute = await load("src/app/api/cadastru/nearby/route.js", {
  "next/server": { NextResponse: { json: (data, options = {}) => Response.json(data, options) } },
  "@/lib/rate-limit": { rateLimit: () => ({ check: () => ({ allowed: true }) }) },
  "@/lib/cadastru-records": storage,
  "@/lib/cadastru-external-api": { fetchExternalNearbyData: async (input) => {
    coordinateNearbyCalls++;
    assert.deepEqual(clone(input), parcelLocation);
    if (coordinateNearbyFailure) throw new Error("worker offline");
    return { ...nearbyData, location: parcelLocation };
  } },
});
const parcelRequest = () => new Request("http://localhost/api/cadastru/nearby", {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ cadastral_number: "1014203.418", latitude: 0, longitude: 0 }),
});
const parcelRecord = tables.cadastru_records.find((row) => row.cadastral_number === "1014203.418");
const parcelDeadline = parcelRecord.next_refresh_after;
assert.equal((await parcelNearbyRoute.POST(parcelRequest())).status, 200);
assert.equal(coordinateNearbyCalls, 1);
const parcelNearbyRow = tables.cadastru_nearby[0];
assert.deepEqual(parcelNearbyRow.lookup_input, parcelLocation, "coordinate input is persisted with its own origin key");
assert.equal(Date.parse(parcelNearbyRow.expires_at) - Date.parse(parcelNearbyRow.fetched_at), 90 * 86400 * 1000);
assert.equal((await parcelNearbyRoute.POST(parcelRequest())).status, 200);
cache.clear();
assert.equal((await parcelNearbyRoute.POST(parcelRequest())).status, 200);
assert.equal(coordinateNearbyCalls, 1, "coordinate snapshots reuse Redis and DB hits");
parcelNearbyRow.expires_at = new Date(Date.now() - 1000).toISOString();
cache.clear();
coordinateNearbyFailure = true;
assert.equal((await (await parcelNearbyRoute.POST(parcelRequest())).json()).nearby.cache.stale, true,
  "coordinate snapshots retain stale fallback on worker failure");
assert.equal(parcelRecord.next_refresh_after, parcelDeadline, "nearby never renews the property snapshot");
assert.equal(parcelRecord.raw_payload.nearby, undefined);
assert.equal((await parcelNearbyRoute.POST(new Request("http://localhost/api/cadastru/nearby", {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ address: "r-nul Anenii Noi, sat. Bulboaca", latitude: 0, longitude: 0 }),
}))).status, 422, "a locality-only request without a property point remains unavailable");
tables.cadastru_nearby.length = 0;
cache.clear();
console.log("Nearby regressions passed: shared building persistence, 90-day freshness, legacy promotion, stale outage fallback, safe refreshes and unchanged property snapshots.");

const transportParsing = await load("@/lib/cadastru-public-transport");
assert.deepEqual(clone(transportParsing.publicTransportInputFromCadastru({
  map_location: { latitude: 47.02, longitude: 28.83 },
  apartment: { address: "mun. Chișinău, com. Tohatin, sat. Tohatin, str. Păcii 1" },
  form_fields: { city: "Chișinău" },
})), { city: "Tohatin", road_type: "strada", street: "Păcii", house_number: "1" }, "the specific house address takes precedence over property coordinates");
const transportAddress = { city: "Chișinău", road_type: "bulevard", street: "Decebal", house_number: "63" };
assert.deepEqual(clone(transportParsing.publicTransportInputFromCadastru({
  map_location: { latitude: 47.02, longitude: 28.83 },
  apartment: { address: "mun. Chișinău, bd. Decebal 63, ap. 59" },
})), transportAddress, "Decebal 63 is sent as an address even when a stored coordinate points to the city center");
assert.deepEqual(clone(transportParsing.publicTransportInputFromCadastru({
  map_location: { latitude: null, longitude: 28.83 }, form_fields: { city: "Orhei" },
})), { locality: "Orhei" }, "invalid coordinates fall back to a locality");
assert.equal(transportParsing.publicTransportInputFromCadastru({}), null);
const transportNumber = "0100106.131.01.097";
await storage.persistCadastruRecord({ cadastral_number: transportNumber,
  map_location: { latitude: 47.02, longitude: 28.83 },
  apartment: { address: "mun. Chișinău, bd. Decebal 63, ap. 97" },
}, { officialFetch: true });
const transportData = {
  location: { latitude: 46.9990547, longitude: 28.8602536, source: "nominatim" },
  scope: "nearby", search_radius_m: 750,
  route_groups: [
    { mode: "trolleybus", routes: [{ ref: "4", name: null, source: "chisinau_transport" }] },
    { mode: "bus", routes: [{ ref: "19", name: null, source: "chisinau_transport" }] },
  ],
  sources: ["chisinau_transport"], attribution: "© OpenStreetMap contributors",
};
assert.equal(transportParsing.validPublicTransportResult(transportData), true);
assert.equal(transportParsing.validPublicTransportResult({ stops: [], locality_routes: [] }), false,
  "the old stop-based response cannot be rendered as grouped routes");
const signedTransport = await load("@/lib/cadastru-external-api", {
  "@/lib/external-api-usage": nearbyUsage,
}, {
  process: { env: { CADASTRU_EXTERNAL_API_BASE_URL: "https://worker.test/", CADASTRU_EXTERNAL_API_SECRET: "transport-test" } },
  fetch: async (url, options) => {
    assert.equal(url, "https://worker.test/v1/public-transport");
    assert.deepEqual(JSON.parse(options.body), transportAddress);
    const signature = crypto.createHmac("sha256", "transport-test")
      .update(options.headers["X-Catdai-Timestamp"]).update("\n").update(options.body).digest("hex");
    assert.equal(options.headers["X-Catdai-Signature"], `sha256=${signature}`);
    return Response.json({ ok: true, data: transportData });
  },
});
assert.deepEqual(clone(await signedTransport.fetchExternalPublicTransportData(transportAddress)), transportData);
let transportCalls = 0;
let transportResult = transportData;
const transportStorage = await load("@/lib/cadastru-public-transport-storage");
const transportRouteMocks = {
  "next/server": { NextResponse: { json: (data, options = {}) => Response.json(data, options) } },
  "@/lib/rate-limit": { rateLimit: () => ({ check: () => ({ allowed: true }) }) },
  "@/lib/cadastru-records": storage,
  "@/lib/cadastru-external-api": { fetchExternalPublicTransportData: async (input) => {
    transportCalls++;
    assert.deepEqual(clone(input), transportAddress);
    if (transportResult instanceof Error) throw transportResult;
    return transportResult;
  } },
};
let transportRoute = await load("src/app/api/cadastru/public-transport/route.js", transportRouteMocks);
const transportRequest = (number) => new Request("http://localhost/api/cadastru/public-transport", {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ cadastral_number: number }),
});
const transportResponse = await transportRoute.POST(transportRequest(transportNumber));
assert.equal(transportResponse.status, 200);
const firstTransport = (await transportResponse.json()).public_transport;
assert.deepEqual({ ...firstTransport, cache: undefined }, { ...transportData, cache: undefined });
assert.equal(firstTransport.cache.stale, false);
assert.equal(Date.parse(firstTransport.cache.expires_at) - Date.parse(firstTransport.cache.fetched_at), 30 * 86400 * 1000);
assert.equal(tables.cadastru_public_transport.length, 1, "complete responses are persisted to the database");
assert.equal(transportCalls, 1);
assert.equal((await transportRoute.POST(transportRequest("bad"))).status, 400);
assert.equal((await transportRoute.POST(transportRequest("0100106.131.01.096"))).status, 404);
const transportMissingNumber = "0100106.131.01.096";
await storage.persistCadastruRecord({ cadastral_number: transportMissingNumber }, { officialFetch: true });
assert.equal((await transportRoute.POST(transportRequest(transportMissingNumber))).status, 422, "records without a location or locality do not call the worker");
assert.equal(transportCalls, 1);
const savedTransport = clone(tables.cadastru_public_transport[0]);
const transportPropertyExpiry = tables.cadastru_records.find((row) => row.cadastral_number === transportNumber).next_refresh_after;
transportResult = new Error("worker offline");
assert.equal((await transportRoute.POST(transportRequest(transportNumber))).status, 200);
assert.equal(transportCalls, 1, "fresh Redis data avoids worker calls");
cache.clear();
assert.equal((await transportRoute.POST(transportRequest(transportNumber))).status, 200);
assert.equal(transportCalls, 1, "fresh DB data avoids worker calls after Redis eviction");
assert.deepEqual(tables.cadastru_public_transport[0], savedTransport, "cache hits do not renew freshness");
assert.equal(transportStorage.publicTransportOriginKey({ ...transportAddress, city: "CHISINAU", street: " Decebal " }),
  transportStorage.publicTransportOriginKey(transportAddress), "origin keys normalize case, diacritics and whitespace");
assert.notEqual(transportStorage.publicTransportOriginKey({ ...transportAddress, house_number: "63/1" }),
  transportStorage.publicTransportOriginKey(transportAddress), "different houses never share routes");
assert.notEqual(transportStorage.publicTransportOriginKey({ latitude: 47, longitude: 28 }),
  transportStorage.publicTransportOriginKey({ latitude: 47, longitude: 29 }));
assert.notEqual(transportStorage.publicTransportOriginKey({ locality: "Orhei" }),
  transportStorage.publicTransportOriginKey(transportAddress));
const sameBuildingNumber = "0100106.131.01.098";
await storage.persistCadastruRecord({ cadastral_number: sameBuildingNumber,
  apartment: { address: "mun. Chișinău, bd. Decebal 63, ap. 98" },
}, { officialFetch: true });
assert.equal((await transportRoute.POST(transportRequest(sameBuildingNumber))).status, 200);
assert.equal(transportCalls, 1, "apartments in one building reuse the saved routes");
const transportRow = tables.cadastru_public_transport[0];
transportRow.fetched_at = new Date(Date.now() - 31 * 86400 * 1000).toISOString();
transportRow.expires_at = new Date(Date.now() - 86400 * 1000).toISOString();
const expiredTransport = clone(transportRow);
cache.clear();
const staleTransport = (await (await transportRoute.POST(transportRequest(transportNumber))).json()).public_transport;
assert.equal(staleTransport.cache.stale, true);
assert.equal(staleTransport.cache.fetched_at, expiredTransport.fetched_at);
assert.deepEqual(staleTransport.route_groups, transportData.route_groups);
assert.deepEqual(transportRow, expiredTransport, "failed refresh preserves the complete DB snapshot and its deadline");
assert.equal([...cache.entries()].find(([key]) => key.includes("public-transport"))[1].expiresAt, expiredTransport.expires_at, "Redis retains the stale snapshot without renewing freshness");
await flushRefreshes();
transportRoute = await load("src/app/api/cadastru/public-transport/route.js", transportRouteMocks);
transportResult = { scope: "broken" };
assert.equal((await transportRoute.POST(transportRequest(transportNumber))).status, 200, "malformed upstream data falls back to stored data");
await flushRefreshes();
transportRoute = await load("src/app/api/cadastru/public-transport/route.js", transportRouteMocks);
transportResult = { ...transportData, incomplete: true, route_groups: [] };
assert.equal((await (await transportRoute.POST(transportRequest(transportNumber))).json()).public_transport.cache.stale, true);
await flushRefreshes();
assert.deepEqual(transportRow, expiredTransport, "incomplete upstream data cannot erase saved routes");
const propertyRow = tables.cadastru_records.find((row) => row.cadastral_number === transportNumber);
propertyRow.next_refresh_after = new Date(Date.now() - 86400 * 1000).toISOString();
cache.clear();
assert.equal(await storage.getCadastruRecordByNumber(transportNumber), null, "storage callers can still explicitly require fresh records");
transportResult = new Error("worker offline");
assert.equal((await transportRoute.POST(transportRequest(transportNumber))).status, 200, "expired property data can resolve the transport fallback origin");
propertyRow.next_refresh_after = transportPropertyExpiry;
transportRoute = await load("src/app/api/cadastru/public-transport/route.js", transportRouteMocks);
transportResult = { ...transportData, route_groups: [{ mode: "bus", routes: [{ ref: "20" }] }] };
assert.equal((await (await transportRoute.POST(transportRequest(transportNumber))).json()).public_transport.cache.stale, true);
await flushRefreshes();
const refreshedTransport = (await (await transportRoute.POST(transportRequest(transportNumber))).json()).public_transport;
assert.equal(refreshedTransport.cache.stale, false);
assert.deepEqual(refreshedTransport.route_groups, transportResult.route_groups);
assert.equal(propertyRow.next_refresh_after, transportPropertyExpiry, "transport persistence does not renew official data");
assert.equal(tables.cadastru_public_transport.length, 1, "successful refresh updates the existing origin snapshot");
assert.deepEqual(tables.cadastru_public_transport[0].raw_payload, transportResult);
// First-time failures still return unavailable, and partial data is never stored for 30 days.
tables.cadastru_public_transport.length = 0;
cache.clear();
transportResult = new Error("worker offline");
assert.equal((await transportRoute.POST(transportRequest(transportNumber))).status, 503);
transportResult = { ...transportData, incomplete: true };
assert.equal((await transportRoute.POST(transportRequest(transportNumber))).status, 200);
assert.equal(tables.cadastru_public_transport.length, 0);
const failedTransportStorage = await load("@/lib/cadastru-public-transport-storage", {
  "@/lib/supabase-admin": { supabaseAdmin: { from: () => ({ upsert: async () => ({ error: { message: "DB offline" } }) }) } },
});
await failedTransportStorage.storePublicTransport(transportAddress, transportData);
assert(![...cache.keys()].some((key) => key.includes("public-transport")), "failed durable saves do not suppress retries behind Redis for 30 days");
console.log("Public transport regressions passed: 30-day Redis/DB reuse, shared building origins, expiry, outage fallback, incomplete/malformed refreshes and unchanged property deadlines.");

const reportsParsing = await load("@/lib/cadastru-municipal-reports");
assert.deepEqual(clone(reportsParsing.municipalReportsInputFromCadastru({
  map_location: { latitude: 47.02, longitude: 28.83 },
  apartment: { address: "mun. Chișinău, bd. Decebal 63, ap. 97" },
})), transportAddress, "municipal reports use the exact house before coordinates");
assert.deepEqual(clone(reportsParsing.municipalReportsInputFromCadastru({
  building: { map_location: { latitude: 0, longitude: 0 } }, form_fields: { city: "Chișinău" },
})), { latitude: 0, longitude: 0 }, "coordinate-only Chișinău requests omit locality fallback");
for (const city of ["Orhei", "Bălți", "Tohatin", "Stăuceni"]) {
  assert.equal(reportsParsing.municipalReportsAvailableForCadastru({ form_fields: { city } }), false);
  assert.equal(reportsParsing.municipalReportsInputFromCadastru({ form_fields: { city }, map_location: { latitude: 47, longitude: 28 } }), null);
}
assert.equal(reportsParsing.municipalReportsAvailableForCadastru({ building: { address: "mun. Chișinău, com. Tohatin, sat. Tohatin, str. Păcii 1" } }), false);
assert.equal(reportsParsing.municipalReportsInputFromCadastru({ form_fields: { city: "Chișinău" } }), null);
assert.equal(reportsParsing.municipalReportsInputFromCadastru({ map_location: { latitude: 91, longitude: 28 } }), null);
assert.equal(reportsParsing.municipalReportDate("2026-09-18T23:35:39", "ro"), "18.09.2026");
assert.equal(reportsParsing.municipalReportDate("invalid", "ro"), "");
assert.equal(reportsParsing.municipalSourceUrl("javascript:alert(1)"), null);
assert.equal(reportsParsing.municipalSourceUrl("https://eu.chisinau.md.evil.test/reports"), null);
assert.equal(reportsParsing.municipalSourceUrl("https://eu.chisinau.md/raport/test"), "https://eu.chisinau.md/raport/test");
const reportsData = {
  address_match_available: true, search_radius_m: 300,
  summary: { at_address: 0, nearby: 0, solved: 0, total: 0 },
  period: { years: 2, from: "2024-10-10", to: "2026-10-10" },
  at_address: { count: 0, reports: [], has_more: false },
  nearby: { count: 0, reports: [], has_more: false },
  cache: { fetched_at: new Date(Date.now() - 3600000).toISOString(), stale: false },
  source: { name: "eu.chisinau.md", reports_url: "https://eu.chisinau.md/reports" },
};
assert.equal(reportsParsing.validMunicipalReportsResult(reportsData), true, "empty data is a valid response");
assert.equal(reportsParsing.validMunicipalReportsResult({ ...reportsData, address_match_available: false,
  summary: { ...reportsData.summary, at_address: null }, at_address: { ...reportsData.at_address, count: null } }), true);
assert.equal(reportsParsing.validMunicipalReportsResult({ ...reportsData, summary: { ...reportsData.summary, nearby: -1 } }), false);
assert.equal(reportsParsing.validMunicipalReportsResult({ ...reportsData, nearby: { reports: [{}] } }), false);

const signedReports = await load("@/lib/cadastru-external-api", {
  "@/lib/external-api-usage": nearbyUsage,
}, {
  process: { env: { CADASTRU_EXTERNAL_API_BASE_URL: "https://worker.test/", CADASTRU_EXTERNAL_API_SECRET: "reports-test" } },
  fetch: async (url, options) => {
    assert.equal(url, "https://worker.test/v1/municipal-reports");
    assert.deepEqual(JSON.parse(options.body), transportAddress);
    const signature = crypto.createHmac("sha256", "reports-test")
      .update(options.headers["X-Catdai-Timestamp"]).update("\n").update(options.body).digest("hex");
    assert.equal(options.headers["X-Catdai-Signature"], `sha256=${signature}`);
    return Response.json({ ok: true, data: reportsData });
  },
});
assert.deepEqual(clone(await signedReports.fetchExternalMunicipalReportsData(transportAddress)), reportsData);
let reportsCalls = 0;
let reportsResult = reportsData;
const reportsRoute = await load("src/app/api/cadastru/municipal-reports/route.js", {
  "next/server": { NextResponse: { json: (data, options = {}) => Response.json(data, options) } },
  "@/lib/rate-limit": { rateLimit: () => ({ check: () => ({ allowed: true }) }) },
  "@/lib/cadastru-records": storage,
  "@/lib/cadastru-external-api": { fetchExternalMunicipalReportsData: async (input) => {
    reportsCalls++;
    assert.deepEqual(clone(input), transportAddress);
    if (reportsResult instanceof Error) throw reportsResult;
    return reportsResult;
  } },
}, { console: { ...console, error: () => {} } });
const reportsRequest = (body) => new Request("http://localhost/api/cadastru/municipal-reports", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});
const snapshotBeforeReports = clone(await storage.getCadastruRecordByNumber(transportNumber));
const reportsResponse = await reportsRoute.POST(reportsRequest({ cadastral_number: transportNumber }));
assert.equal(reportsResponse.status, 200);
const savedReports = (await reportsResponse.json()).municipal_reports;
assert.deepEqual(savedReports.summary, reportsData.summary);
assert.equal(savedReports.cache.fetched_at, reportsData.cache.fetched_at);
assert.equal(Date.parse(savedReports.cache.expires_at) - Date.parse(savedReports.cache.fetched_at), 72 * 3600000);
assert.deepEqual(clone(await storage.getCadastruRecordByNumber(transportNumber)), snapshotBeforeReports,
  "municipal reports must not persist in or extend the official snapshot");
assert.equal((await reportsRoute.POST(reportsRequest({ address: unrelatedAddress, cadastral_number: transportNumber }))).status, 200,
  "missing address aliases can fall back to the supplied cadastral number");
assert.equal((await reportsRoute.POST(reportsRequest({ address: nearbyAggregateAddress }))).status, 200,
  "building/land results use their stored address too");
assert.equal((await reportsRoute.POST(reportsRequest({ cadastral_number: "bad" }))).status, 400);
assert.equal((await reportsRoute.POST(new Request("http://localhost/api/cadastru/municipal-reports", { method: "POST", body: "{" }))).status, 400);
assert.equal((await reportsRoute.POST(reportsRequest({ cadastral_number: "0100106.131.01.095" }))).status, 404);
assert.equal((await reportsRoute.POST(reportsRequest({ cadastral_number: transportMissingNumber }))).status, 422);
assert.equal(reportsCalls, 1, "apartments at the same location share stored reports");
reportsResult = new Error("upstream unavailable");
cache.clear();
tables.cadastru_municipal_reports[0].expires_at = new Date(Date.now() - 1000).toISOString();
assert.equal((await (await reportsRoute.POST(reportsRequest({ cadastral_number: transportNumber }))).json()).municipal_reports.cache.stale, true);
reportsResult = { summary: { total: 0 } };
assert.equal((await reportsRoute.POST(reportsRequest({ cadastral_number: transportNumber }))).status, 200,
  "invalid data retains the saved snapshot");
console.log("Municipal reports regressions passed: precise origin, HMAC, stored-result lookup, unchanged snapshot and failure handling.");

// Secondary sources must work even when cadastral service failure left no record.
const directAddress = "Chișinău, bd Decebal 63";
for (const [endpoint, method, result] of [
  ["nearby", "fetchExternalNearbyData", nearbyData],
  ["public-transport", "fetchExternalPublicTransportData", transportData],
  ["municipal-reports", "fetchExternalMunicipalReportsData", reportsData],
]) {
  let calls = 0;
  const route = await load(`src/app/api/cadastru/${endpoint}/route.js`, {
    "next/server": { NextResponse: { json: (data, options = {}) => Response.json(data, options) } },
    "@/lib/rate-limit": { rateLimit: () => ({ check: () => ({ allowed: true }) }) },
    "@/lib/cadastru-records": { getCadastruRecordByAddress: async () => null, getCadastruRecordByNumber: async () => null },
    "@/lib/cadastru-nearby-storage": { getStoredNearby: async () => null, storeNearby: async () => null, nearbyFromStorage: () => null },
    "@/lib/cadastru-public-transport-storage": { getStoredPublicTransport: async () => null, storePublicTransport: async () => null, publicTransportFromStorage: () => null },
    "@/lib/cadastru-municipal-reports-storage": { getStoredMunicipalReports: async () => null, storeMunicipalReports: async () => null, municipalReportsFromStorage: () => null },
    "@/lib/cadastru-external-api": { [method]: async (input) => {
      calls++;
      assert.deepEqual(clone(input), transportAddress);
      return result;
    } },
  });
  const request = (body) => new Request(`http://localhost/api/cadastru/${endpoint}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  assert.equal((await route.POST(request({ address: directAddress }))).status, 200, `${endpoint} accepts an address without a stored cadastral result`);
  assert.equal((await route.POST(request({ address: directAddress, cadastral_number: number }))).status, 200, `${endpoint} still uses the address when the follow-up number has no record`);
  assert.equal((await route.POST(request({ address: "Chișinău" }))).status, 422, `${endpoint} requires a precise house address`);
  assert.equal((await route.POST(request({ cadastral_number: number }))).status, 404, `${endpoint} cannot guess a location from a number`);
  if (endpoint === "municipal-reports") {
    assert.equal((await route.POST(request({ address: "Orhei, str Vasile Lupu 1" }))).status, 422, "municipal reports remain Chișinău-only");
  }
  assert.equal(calls, 2, "invalid and number-only inputs never call the secondary worker");
}
console.log("Secondary address regressions passed: no-record address origins, precise-house validation and unchanged number/municipal restrictions.");

// Parcel-only worker successes must not be logged as empty results, including old cache entries.
cache.clear(); tables.cadastru_records.length = 0; tables.cadastru_address_aliases.length = 0;
const parcelNumber = "5520202.182";
const parcelPayload = { cadastral_number: parcelNumber, status: "success", source: "geodata_wfs",
  apartment: {}, building: {}, form_fields: {}, buildings: [],
  lands: [{ cadastral_number: parcelNumber, area_m2: "1352", object_type: "Teren" }] };
let parcelFetches = 0;
const parcelMocks = { ...routeMocks, "@/lib/cadastru-external-api": {
  fetchExternalCadastralData: async (number) => {
    parcelFetches++;
    assert.equal(number, parcelNumber, "worker receives the dotted land number");
    return parcelPayload;
  },
  fetchExternalCadastruAddressData: async () => parcelPayload,
} };
const parcelNumberRoute = await load("src/app/api/cadastral/route.js", parcelMocks);
const parcelAddressRoute = await load("src/app/api/cadastru/address/route.js", parcelMocks);
hasCredit = true;
const parcelFull = await (await parcelNumberRoute.POST(request({ cadastral_number: parcelNumber.replaceAll(".", "") }))).json();
assert.equal(parcelFull.cadastral_number, parcelNumber);
assert.equal(searchLogs.at(-1).lookupSource, "api", "fresh number search records an API result");
const parcelCreditKey = creditCalls.at(-1).idempotencyKey;
const dottedParcel = await (await parcelNumberRoute.POST(request({ cadastral_number: parcelNumber }))).json();
assert.equal(dottedParcel.cadastral_number, parcelNumber);
assert.equal(parcelFetches, 1, "compact and dotted land searches share the cache");
assert.equal(creditCalls.at(-1).idempotencyKey, parcelCreditKey, "compact and dotted land searches share the credit key");
assert.equal(tables.cadastru_records.length, 1, "compact and dotted land searches share one stored record");
assert.equal(parcelFull.lands[0].area_m2, "1352");
assert.equal(searchLogs.at(-1).resultType, "land_only", "fresh number search records land success");
assert.equal(tables.cadastru_records[0].result_type, "land_only");
await caching.writeCadastruCache("number", parcelNumber, {
  payload: parcelPayload, resultType: "no_data", lookupSource: "api", expiresAt: new Date(Date.now() + 86400000).toISOString(),
});
hasCredit = false;
const parcelPreview = await (await parcelNumberRoute.POST(request({ cadastral_number: parcelNumber }))).json();
assert.equal(searchLogs.at(-1).resultType, "land_only", "legacy cached number classification is corrected");
assert.equal(searchLogs.at(-1).lookupSource, "cache", "cached number search is explicitly labeled cached");
assert.equal(parcelPreview.full_access, false);
assert.notEqual(parcelPreview.lands[0].area_m2, "1352", "land classification preserves credit masking");
const parcelAddressBody = { ...addressBody, apartment_number: "", skip_cache: true };
await parcelAddressRoute.POST(request(parcelAddressBody));
assert.equal(searchLogs.at(-1).resultType, "land_only", "address results also classify land parcels");
await caching.writeCadastruCache("address", storage.normalizeCadastruAddressForDb(searchLogs.at(-1).searchAddress), {
  payload: parcelPayload, resultType: "no_data", lookupSource: "api", expiresAt: new Date(Date.now() + 86400000).toISOString(),
});
await parcelAddressRoute.POST(request({ ...parcelAddressBody, skip_cache: false }));
assert.equal(searchLogs.at(-1).resultType, "land_only", "legacy cached address classification is corrected");
assert.equal(searchLogs.at(-1).lookupSource, "cache", "cached address search is explicitly labeled cached");
console.log("Land regressions passed: storage, number/address searches, legacy cache metadata and preview masking.");

// Address-only confirmation uses canonical street names and never persists or charges before selection.
const buildingFields = { city: "Chișinău", road_type: "strada", street: "Киев", house_number: "6", skip_cache: true };
const buildingChoice = { city: "Chișinău", road_type: "strada", street: "Kiev", house_number: "6/1" };
let buildingWrites = 0, buildingCredits = 0, buildingSelection = false;
const buildingConfirmationRoute = await load("src/app/api/cadastru/address/route.js", {
  ...routeMocks,
  "@/lib/cadastru-records": { getCadastruRecordByAddress: async () => null,
    persistCadastruAddressResult: async (payload, options) => {
      buildingWrites++; assert.equal(options.requestAddress, "Chișinău, str Kiev 6/1"); return payload;
    } },
  "@/lib/paid-feature-usage": { ...routeMocks["@/lib/paid-feature-usage"],
    checkFeatureAccess: async () => { buildingCredits++; return { allowed: true }; },
    consumeFeatureCredit: async () => { buildingCredits++; return { allowed: true }; } },
  "@/lib/cadastru-external-api": { fetchExternalCadastruAddressData: async (fields) => {
    assert.equal(fields.street, "Kiev");
    assert.equal(fields.apartment_number, undefined);
    if (buildingSelection) {
      assert.equal(fields.house_number, "6/1");
      return { lands: [{ cadastral_number: "0100424.086", address: "Chișinău, str Kiev 6/1" }] };
    }
    throw Object.assign(new Error("confirm"), { code: "address_confirmation_required", status: 422,
      addressSuggestions: [buildingChoice, { ...buildingChoice, city: "Bălți" },
        { ...buildingChoice, house_number: "16/1" }, { ...buildingChoice, apartment_number: "7" }] });
  } },
});
let buildingResponse = await buildingConfirmationRoute.POST(request(buildingFields));
assert.equal(buildingResponse.status, 422);
assert.deepEqual(clone((await buildingResponse.json()).address_suggestions), [buildingChoice]);
assert.equal(buildingWrites, 0); assert.equal(buildingCredits, 0);
buildingSelection = true;
buildingResponse = await buildingConfirmationRoute.POST(request({ ...buildingFields, street: "Kiev", house_number: "6/1" }));
assert.equal(buildingResponse.status, 200);
assert.equal(buildingWrites, 1); assert.equal(buildingCredits, 1);
const buildingAdapter = await load("@/lib/cadastru-external-api", {
  "@/lib/external-api-usage": { getExternalApiDiagnosticHeaders: () => ({}), trackExternalApiUsage: () => {} },
}, {
  process: { env: { CADASTRU_EXTERNAL_API_BASE_URL: "https://worker.test/", CADASTRU_EXTERNAL_API_SECRET: "test-only" } },
  fetch: async () => Response.json({ ok: false, error: "address_confirmation_required",
    address_suggestions: [buildingChoice, { ...buildingChoice, apartment_number: 5 }, null] }, { status: 422 }),
});
await assert.rejects(buildingAdapter.fetchExternalCadastruAddressData(buildingFields, { trackUsage: false }), (error) => {
  assert.equal(error.code, "address_confirmation_required");
  assert.deepEqual(clone(error.addressSuggestions), [buildingChoice]);
  assert.equal(error.fallbackEligible, false); return true;
});
console.log("Building confirmation passed: Киев normalization, optional apartment, scoped choices, no writes or credits before selection, confirmed lookup and adapter propagation.");

// A locality correction changes only the city and requires the usual confirmed lookup.
const localityFields = { city: 'Chișinău', road_type: 'strada', street: 'Cartușa', house_number: '95/4', skip_cache: true };
let localityWrites = 0, localityCredits = 0;
let localityChoice;
const localityRoute = await load('src/app/api/cadastru/address/route.js', {
  ...routeMocks,
  '@/lib/cadastru-records': { getCadastruRecordByAddress: async () => null,
    persistCadastruAddressResult: async (payload, options) => {
      localityWrites++; assert(options.requestAddress.startsWith('Durlești, str Cartușa 95/4')); return payload;
    } },
  '@/lib/paid-feature-usage': { ...routeMocks['@/lib/paid-feature-usage'],
    checkFeatureAccess: async () => { localityCredits++; return { allowed: true }; },
    consumeFeatureCredit: async () => { localityCredits++; return { allowed: true }; } },
  '@/lib/cadastru-external-api': { fetchExternalCadastruAddressData: async (fields) => {
    if (fields.city === 'Durlești') return { lands: [{ cadastral_number: '0121106.001', address: 'mun. Chișinău, or. Durlești, str. Cartușa 95/4' }] };
    throw Object.assign(new Error('confirm locality'), { code: 'address_confirmation_required', status: 422,
      addressSuggestions: [localityChoice, { ...localityChoice, city: 'Unknown' }, { ...localityChoice, street: 'Cartușa Nouă' },
        { ...localityChoice, house_number: '95/5' }, { ...localityChoice, road_type: 'bulevard' },
        { ...localityChoice, apartment_number: '8' }, null] });
  } },
});
for (const apartment_number of ['', '7']) {
  localityChoice = { city: 'Durlești', road_type: 'strada', street: 'Cartușa', house_number: '95/4',
    ...(apartment_number ? { apartment_number } : {}) };
  const response = await localityRoute.POST(request({ ...localityFields, apartment_number }));
  const localityPayload = await response.json();
  assert.equal(response.status, 422, JSON.stringify(localityPayload));
  assert.deepEqual(clone(localityPayload.address_suggestions), [localityChoice]);
}
assert.equal(localityWrites, 0); assert.equal(localityCredits, 0);
const confirmedLocality = await localityRoute.POST(request({ ...localityFields, city: 'Durlești' }));
assert.equal(confirmedLocality.status, 200);
assert.equal(localityWrites, 1); assert.equal(localityCredits, 1);
console.log('Locality confirmation route passed: exact street/type/house/unit, supported city, no writes or credits before selection, normal confirmed lookup.');

// A successful snapshot must not hide a failed credit authorization in telemetry.
for (const mode of ['cached-address', 'fresh-address', 'number']) {
  const failures = [];
  const brokenCredits = await load(mode === 'number' ? 'src/app/api/cadastral/route.js' : 'src/app/api/cadastru/address/route.js', {
    ...routeMocks,
    '@/lib/paid-feature-usage': {
      ...routeMocks['@/lib/paid-feature-usage'],
      checkFeatureAccess: async () => ({ allowed: true }),
      consumeFeatureCredit: async () => { throw new Error('Credit schema incomplete'); },
    },
    '@/lib/cadastru-records': {
      ...storage,
      getCadastruRecordByAddress: async () => ({ payload: { ...expected, district: 'Botanica' }, lookupSource: 'api' }),
      getCadastruRecordByNumber: async () => ({ payload: expected, lookupSource: 'api' }),
      persistCadastruAddressResult: async value => value,
      persistCadastruRecord: async value => value,
    },
    '@/lib/cadastru-external-api': {
      fetchExternalCadastruAddressData: async () => expected,
      fetchExternalCadastralData: async () => expected,
    },
    '@/lib/cadastru-search-events': { logCadastruSearchEvent: async (_, type, options) => failures.push({ type, ...options }) },
  });
  const lookupId = crypto.randomUUID();
  const response = await brokenCredits.POST(request(mode === 'number'
    ? { cadastral_number: number, lookup_id: lookupId }
    : { ...addressBody, lookup_id: lookupId, skip_cache: mode === 'fresh-address' }));
  assert.equal(response.status,500,mode);
  assert.equal((await response.json()).error,'internal_error',mode);
  assert.equal(failures.at(-1).resultType,'error',mode);
  assert.equal(failures.at(-1).lookupId,lookupId,mode);
}
console.log('Credit failure regressions passed: cached/fresh addresses and number results report internal errors and failed search outcomes.');

// Previously guessed identities must miss both fresh and stale cache/DB reads.
for (const source of ['geodata_wms_derived', 'geodata_wfs_building_derived', 'geodata_wfs_parcel_derived']) {
  const unsafe = { ...expected, source };
  const entry = { payload: unsafe, expiresAt: new Date(Date.now() + 86400000).toISOString() };
  const savedTables = clone(tables);
  cache.clear();
  tables.cadastru_records.length = 0;
  tables.cadastru_address_aliases.length = 0;
  await caching.writeCadastruCache('number', number, entry);
  await caching.writeCadastruCache('address', storage.normalizeCadastruAddressForDb(address), entry);
  for (const allowExpired of [false, true]) {
    assert.equal(await storage.getCadastruRecordByNumber(number, { allowExpired }), null);
    assert.equal(await storage.getCadastruRecordByAddress(address, { allowExpired, structuredAddress }), null);
  }
  cache.clear();
  tables.cadastru_records.push({ ...savedTables.cadastru_records[0], cadastral_number:number,
    source, raw_payload:unsafe, next_refresh_after:entry.expiresAt });
  tables.cadastru_address_aliases.push({address_key:storage.normalizeCadastruAddressForDb(address),raw_payload:unsafe,expires_at:entry.expiresAt});
  assert.equal(await storage.getCadastruRecordByNumber(number,{allowExpired:true}),null);
  assert.equal(await storage.getCadastruRecordByAddress(address,{allowExpired:true,structuredAddress}),null);
  tables.cadastru_address_aliases.length=0; cache.clear();
  assert.equal(await storage.getCadastruRecordByAddress(address,{allowExpired:true,structuredAddress}),null);
  await assert.rejects(storage.persistCadastruAddressResult(unsafe,{requestAddress:address}),{code:'not_found'});
  assert.equal(await storage.persistCadastruRecord(unsafe),null);
  for(const key of Object.keys(tables)) tables[key].splice(0,Infinity,...savedTables[key]);
}
console.log('Derived apartment identity cache and storage regressions passed.');


// The reported Stăuceni case works through the public number route and its paywall.
{
  const propertyAddress = "Stăuceni, str. Luceafărul 22";
  const parcel = { cadastral_number: "3153208.081", address: propertyAddress, object_type: "Teren", area_m2: "607", district_lookup_checked: true };
  const construction = { cadastral_number: "3153208.081.01", address: propertyAddress, object_type: "Construcție", area_m2: "120" };
  const result = { lands: [parcel], buildings: [construction], matched_address: propertyAddress };
  await storage.persistCadastruAddressResult(result, { requestAddress: propertyAddress, officialFetch: true, lookupSource: "api" });
  const before = numberFetches;
  hasCredit = true;
  const response = await numberRoute.POST(request({ cadastral_number: parcel.cadastral_number }));
  assert.equal(response.status, 200);
  const full = await response.json();
  assert.deepEqual(full.lands.map(property => property.cadastral_number), [parcel.cadastral_number]);
  assert.deepEqual(full.buildings.map(property => property.cadastral_number), [construction.cadastral_number]);
  assert.equal(full.buildings[0].area_m2, "120");
  hasCredit = false;
  const preview = await (await numberRoute.POST(request({ cadastral_number: parcel.cadastral_number }))).json();
  assert.equal(preview.full_access, false);
  assert.equal(preview.buildings.length, 1);
  assert.notEqual(preview.buildings[0].area_m2, "120", "child construction registry details remain masked");
  assert.equal(numberFetches, before, "saved address data satisfies the parcel-number search without another provider call");
  const freshRoute = await load("src/app/api/cadastral/route.js", {
    ...routeMocks,
    "@/lib/cadastru-external-api": { fetchExternalCadastralData: async () => ({ ...result, cadastral_number: parcel.cadastral_number }) },
  });
  const oldConstruction = tables.cadastru_records.find(row => row.cadastral_number === construction.cadastral_number);
  oldConstruction.last_official_fetch_at = new Date(Date.now() - 86400_000).toISOString();
  oldConstruction.raw_payload.buildings[0].area_m2 = "80";
  hasCredit = true;
  const fresh = await (await freshRoute.POST(request({ cadastral_number: parcel.cadastral_number, skipcache: true }))).json();
  assert.deepEqual(fresh.buildings.map(property => property.cadastral_number), [construction.cadastral_number], "fresh worker results retain the parcel and its buildings through persistence");
  assert.equal(fresh.buildings[0].area_m2, "120", "older separate construction records cannot overwrite freshly fetched details");
  console.log("Parcel-number regressions passed: Stăuceni address parity, saved/fresh results and preview masking.");
}

// A legacy shared construction record must refresh into a full parcel report.
{
  const number = "9622412.025.01";
  const building = { cadastral_number: number, area_m2: "144" };
  const sibling = { cadastral_number: "9622412.025.02", area_m2: "28" };
  const land = { cadastral_number: "9622412.025", area_m2: "1239" };
  await storage.persistCadastruRecord({ cadastral_number: number, buildings: [building] }, { officialFetch: true });
  const row = tables.cadastru_records.find(row => row.cadastral_number === number);
  row.shared_building_number = number;
  tables.cadastru_buildings.push({ cadastral_number: number, raw_payload: { registry: building } });
  cache.clear();

  let unavailable = true, fetches = 0;
  const route = await load("src/app/api/cadastral/route.js", {
    ...routeMocks,
    "@/lib/cadastru-external-api": { fetchExternalCadastralData: async (queried) => {
      assert.equal(queried, number);
      fetches++;
      if (unavailable) throw Object.assign(new Error("Unavailable"), { status: 503 });
      return { cadastral_number: number, lands: [land], buildings: [building, sibling] };
    } },
  });
  const query = () => route.POST(request({ cadastral_number: number }));
  hasCredit = true;
  assert.equal((await (await query()).json()).buildings.length, 1, "keep the saved construction during an outage");
  unavailable = false;
  const report = await (await query()).json();
  assert.equal(report.cadastral_number, number);
  assert.deepEqual(report.lands, [land]);
  assert.deepEqual(report.buildings, [building, sibling]);
  assert.equal(row.shared_building_number, null);
  cache.clear();
  const saved = await (await query()).json();
  assert.deepEqual(saved.buildings, [building, sibling]);
  assert.equal(fetches, 2, "the upgraded snapshot is reused on later searches");
  hasCredit = false;
  const preview = await (await query()).json();
  assert.equal(preview.lands.length, 1);
  assert.equal(preview.buildings.length, 2);
  assert.notEqual(preview.buildings[1].area_m2, sibling.area_m2);
  console.log("Construction-number regression passed: legacy fallback, full parcel persistence and preview masking.");
}
