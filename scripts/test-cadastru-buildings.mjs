// Isolated PostgreSQL + Redis + API regression checks; no live services.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { loadAppModule } from "./lib/load-app-module.mjs";

const db = new PGlite();
await db.exec("create role anon; create role authenticated; create role service_role;");
for (const file of ["db/cadastru_records.sql", "db/cadastru_nearby.sql", "db/cadastru_public_transport.sql",
  "supabase/migrations/20261013155148_cadastru_shared_buildings.sql",
  "supabase/migrations/20261030201034_cadastru_cached_lookup_usage.sql"]) await db.exec(await fs.readFile(file, "utf8"));
const clone = (value) => JSON.parse(JSON.stringify(value));
const quote = (value) => { assert.match(value, /^[a-z_][a-z_0-9]*$/); return `"${value}"`; };
const supabase = {
  async rpc(name, values) {
    const sql = `select * from ${quote(name)}(${Object.keys(values).map((key, i) => `${quote(key)} => $${i + 1}`).join(",")})`;
    return { data: clone((await db.query(sql, Object.values(values))).rows), error: null };
  },
  from(table) {
    let op = "select", values, conflict, max = 1000;
    const filters = [];
    const query = {
      select() { return query; }, eq(key, value) { filters.push([key, value]); return query; },
      is(key, value) { filters.push([key, value]); return query; }, limit(value) { max = value; return query; },
      insert(value) { op = "insert"; values = value; return query; },
      update(value) { op = "update"; values = value; return query; },
      upsert(value, options) { op = "upsert"; values = value; conflict = options.onConflict; return query; },
      async then(resolve, reject) {
        try {
          const keys = Object.keys(values || {}), params = Object.values(values || {});
          const where = filters.map(([key, value]) => { params.push(value); return `${quote(key)} is not distinct from $${params.length}`; });
          let sql;
          if (op === "select") sql = `select * from ${quote(table)}`;
          else if (op === "update") sql = `update ${quote(table)} set ${keys.map((key, i) => `${quote(key)}=$${i + 1}`).join(",")}`;
          else {
            sql = `insert into ${quote(table)} (${keys.map(quote).join(",")}) values (${keys.map((_, i) => `$${i + 1}`).join(",")})`;
            if (op === "upsert") sql += ` on conflict (${conflict.split(",").map(quote).join(",")}) do update set ${keys.map((key) => `${quote(key)}=excluded.${quote(key)}`).join(",")}`;
          }
          if (where.length) sql += ` where ${where.join(" and ")}`;
          sql += op === "select" ? ` limit ${max}` : " returning *";
          return resolve({ data: clone((await db.query(sql, params)).rows), error: null });
        } catch (error) { return reject(error); }
      },
    };
    return query;
  },
};
const cache = new Map();
const mocks = {
  "@/lib/statistics-context": { shouldCollectStatistics: () => true, withStatisticsContext: handler => handler },
  "@/lib/supabase-admin": { supabaseAdmin: supabase },
  "@/lib/runtime-persistence": { shouldPersistRuntimeData: () => true },
  "@/lib/cache": { getSharedCache: async (key) => cache.has(key) ? { value: clone(cache.get(key)) } : null,
    setSharedCache: async (key, value) => { cache.set(key, clone(value)); return true; } },
};
const records = await loadAppModule("@/lib/cadastru-records", mocks);
const buildings = await loadAppModule("@/lib/cadastru-buildings", mocks);
const caching = await loadAppModule("@/lib/cadastru-cache", mocks);
const number = "0100106.131.01.059", parent = "0100106.131.01";
const building = { address: "Chișinău, bd Decebal 63", classifier: "Bloc cu apartamente", total_floors: "5", construction_year: "1965", water: "Da" };
const apartment = { address: `${building.address}, ap 59`, area_m2: 41.9, floor: "4" };
await records.persistCadastruRecord({ cadastral_number: number, building, apartment }, { officialFetch: true });
let row = (await db.query("select * from cadastru_records where cadastral_number=$1", [number])).rows[0];
assert.equal(row.shared_building_number, parent);
const initialBuilding = (await db.query("select * from cadastru_buildings where cadastral_number=$1", [parent])).rows[0];
assert.equal(initialBuilding.expires_at - initialBuilding.fetched_at, 180 * 86400_000, "interactive building writes use 180 days independently of the property clock");
assert.deepEqual(row.building_data, {});
assert.equal(row.raw_payload.building, undefined);
assert.equal((await records.getCadastruRecordByNumber(number)).payload.building.construction_year, "1965");
assert.equal((await caching.readCadastruCache("number", number)).payload.building, undefined, "Redis stores the unit without shared details");
await records.persistCadastruRecord({ cadastral_number: "0100106.131.01.060", building,
  apartment: { ...apartment, address: `${building.address}, ap 60`, area_m2: 70 } }, { officialFetch: true });
assert.equal((await db.query("select count(*)::int as count from cadastru_buildings")).rows[0].count, 1);
assert.equal((await records.getCadastruRecordByNumber(number)).payload.apartment.area_m2, 41.9);
const alias = (await db.query("select raw_payload from cadastru_address_aliases limit 1")).rows[0];
assert.deepEqual(alias.raw_payload, { cadastral_number: number });
await buildings.storeSharedBuilding(parent, { ...building, total_floors: "6" });
assert.equal((await records.getCadastruRecordByNumber(number)).payload.building.total_floors, "6", "cached apartments use the updated shared building");
const old = new Date(Date.now() - 60 * 86400000).toISOString();
const oldExpiry = new Date(Date.now() - 30 * 86400000).toISOString();
await buildings.storeSharedBuilding(parent, { ...building, total_floors: "1", gas: "Da" }, { fetchedAt: old, expiresAt: oldExpiry });
cache.clear();
let shared = await buildings.getSharedBuilding(parent);
assert.equal(shared.payload.total_floors, "6", "out-of-order responses cannot replace newer fields");
assert.equal(Date.parse(shared.fieldFetchedAt.gas), Date.parse(old));
assert.equal(shared.expiresAt, oldExpiry, "old fields retain their refresh deadline");
assert.equal((await buildings.getBuildingFallback({ address: `${building.address}, ap 99` })).apartment_unavailable, true);
assert.equal(await buildings.getBuildingFallback({ address: "Chișinău, bd Decebal 63/1, ap 99" }), null);
const secondParent = "0100106.131.02";
await buildings.storeSharedBuilding(secondParent, building);
assert.equal(await buildings.getBuildingFallback({ address: `${building.address}, ap 99` }), null, "ambiguous building addresses are never guessed");
const partial = await buildings.getBuildingFallback({ number: "0100106.131.01.099" });
assert.deepEqual(clone(partial.apartment), {});
assert.equal(partial.cadastral_number, undefined, "missing units are not manufactured");

await records.persistCadastruAddressResult({ buildings: [], building_bundles: [{ cadastral_number: parent, building,
  apartments: [{ cadastral_number: "0100106.131.01.061", apartment: { address: `${building.address}, ap 61`, area_m2: 55 }, partial: true },
    { cadastral_number: "0100106.999.01.061", apartment: { area_m2: 999 } }] }] }, { officialFetch: true });
assert.equal((await records.getCadastruRecordByNumber("0100106.131.01.061")).payload.apartment.area_m2, 55);
assert.equal(await records.getCadastruRecordByNumber("0100106.999.01.061"), null);
await records.persistCadastruAddressResult({ building_bundles: [{ cadastral_number: parent, building: {},
  apartments: [{ cadastral_number: "0100106.131.01.062", apartment: { address: `${building.address}, ap 62` }, unit_list_entry: true, partial: true }] }] }, { officialFetch: true });
assert(await records.getCadastruRecordByNumber("0100106.131.01.062"), "verified registry links remain stored");
assert.equal(await records.getCadastruRecordByNumber("0100106.131.01.062", { requireDetailPayload: true }), null, "an identifier list cannot satisfy an apartment detail lookup");
assert.equal(await records.getCadastruRecordByAddress(`${building.address}, ap 62`, { requireUnitDetails: true }), null);
await records.persistCadastruRecord({ cadastral_number: number, apartment: { address: apartment.address, area_m2: null }, partial: true }, { officialFetch: true });
assert.equal((await records.getCadastruRecordByNumber(number)).payload.apartment.area_m2, 41.9, "partial refresh preserves known apartment fields");
const recoveredNumber = `${parent}.098`;
await records.persistCadastruRecord({ cadastral_number: recoveredNumber, building,
  apartment: { address: `${building.address}, ap 98`, floor: "4" }, partial: true, registry_unavailable: true }, { officialFetch: true });
assert.equal((await records.getCadastruRecordByNumber(recoveredNumber)).payload.registry_unavailable, true);
await records.persistCadastruRecord({ cadastral_number: recoveredNumber, building,
  apartment: { address: `${building.address}, ap 98`, area_m2: 58, ownership_type: "Privată" } }, { officialFetch: true });
const recovered = (await records.getCadastruRecordByNumber(recoveredNumber)).payload;
assert.equal(recovered.apartment.ownership_type, "Privată");
assert.equal(recovered.apartment.floor, "4", "recovery preserves previously fetched apartment fields");
assert.equal(recovered.registry_unavailable, undefined, "successful registry recovery clears the old outage marker during apartment merges");
assert.equal(recovered.partial, undefined, "successful recovery clears the old partial marker");
cache.clear();
assert.equal((await records.getCadastruRecordByNumber(recoveredNumber)).payload.registry_unavailable, undefined,
  "DB reloads cannot restore the stale outage notice");
await records.persistCadastruRecord({ cadastral_number: "0100106.333.01.001", building: { classifier: "Casă individuală", total_floors: "2" }, apartment: { area_m2: 120 } }, { officialFetch: true });
assert.equal((await db.query("select shared_building_number from cadastru_records where cadastral_number='0100106.333.01.001'")).rows[0].shared_building_number, null);
assert.equal((await records.getCadastruRecordByNumber("0100106.333.01.001")).payload.building.total_floors, "2");
assert.equal(caching.cleanCadastruPayload({ building_bundles: [{ apartments: [apartment] }] }).building_bundles, undefined);

const property = { cadastral_number: parent, address: building.address, object_type: "Construcție", area_m2: "1000" };
const aggregate = await records.persistCadastruAddressResult({ buildings: [property], building_bundles: [{ cadastral_number: parent,
  building, apartments: [] }] }, { officialFetch: true, requestAddress: building.address });
assert.equal(aggregate.buildings[0].area_m2, "1000");
const aggregateAlias = (await db.query("select raw_payload from cadastru_address_aliases where cadastral_number is null limit 1")).rows[0];
assert.equal(aggregateAlias.raw_payload.buildings[0].shared_building_reference, true);
assert.equal(aggregateAlias.raw_payload.buildings[0].area_m2, undefined);
assert.equal((await records.getCadastruRecordByNumber(parent)).payload.buildings[0].area_m2, "1000");
await buildings.storeSharedBuilding(parent, { registry: { ...property, area_m2: "1100" } });
assert.equal((await records.getCadastruRecordByAddress(building.address)).payload.buildings[0].area_m2, "1100", "aggregate aliases follow the canonical building");

await db.query("delete from cadastru_building_addresses where building_number=$1", [secondParent]);
const refreshCallbacks = [];
let allowed = true, credits = 0, upstream = 0;
const offline = async () => { upstream++; throw Object.assign(new Error("offline"), { status: 503, code: "service_unavailable", fallbackEligible: true }); };
const routeMocks = { ...mocks,
  "@/lib/cache": { ...mocks["@/lib/cache"], getSharedCacheClient: async () => null },
  "next/server": { after: callback => refreshCallbacks.push(callback), NextResponse: { json: (data, init) => Response.json(data, init) } },
  "@/lib/rate-limit": { rateLimit: () => ({ check: () => ({ allowed: true, remaining: 14 }) }) },
  "@/lib/access-tier": { resolveAccessTier: async () => ({ tier: "free", user_id: allowed ? "test-user" : null }) },
  "@/lib/paid-feature-usage": { checkFeatureAccess: async () => ({ allowed, reason: "no_credit" }),
    consumeFeatureCredit: async () => { credits++; return { allowed }; },
    makePaidFeatureUsageKey: (_feature, params) => JSON.stringify(params),
    buildFeatureCreditRequiredPayload: (_feature, reason) => ({ reason }) },
  "@/lib/cadastru-search-events": { logCadastruSearchEvent: async () => {} },
  "@/lib/cadastru-external-api": { fetchExternalCadastralData: offline, fetchExternalCadastruAddressData: offline,
    fetchExternalStreetSuggestions: offline },
  "@/lib/cadastru-address-search": { getVerifiedAddressAlternative: () => null,
    findCadastralByAddress: offline, fetchCadastruDetailData: offline },
};
const numberRoute = await loadAppModule("src/app/api/cadastral/route.js", routeMocks);
const addressRoute = await loadAppModule("src/app/api/cadastru/address/route.js", routeMocks);
const request = (body) => new Request("http://localhost/api/cadastral", { method: "POST",
  headers: { "Content-Type": "application/json" }, body: JSON.stringify({ search_context: "cadastru", ...body }) });
let response = await numberRoute.POST(request({ cadastral_number: "0100106.131.01.099" }));
assert.equal(response.status, 200);
assert.equal((await response.json()).apartment_unavailable, true);
assert.equal(credits, 0, "building-only number fallback does not consume credits");
response = await addressRoute.POST(request({ city: "Chișinău", road_type: "bulevard", street: "Decebal", house_number: "63", apartment_number: "99" }));
assert.equal(response.status, 200);
assert.equal((await response.json()).apartment_unavailable, true);
assert.equal(credits, 0, "building-only address fallback does not consume credits");
allowed = false;
const preview = await (await numberRoute.POST(request({ cadastral_number: "0100106.131.01.099" }))).json();
assert.equal(preview.locked_sections.cadastru_details, true);
assert.notEqual(preview.building.total_floors, building.total_floors);
assert.equal((await numberRoute.POST(request({ cadastral_number: "0100106.131.01.099", skip_cache: true }))).status, 503);
allowed = true;
await db.query("update cadastru_records set next_refresh_after=$1 where cadastral_number=$2", [oldExpiry, number]);
cache.clear();
const stale = await (await numberRoute.POST(request({ cadastral_number: number }))).json();
assert.equal(stale.apartment.area_m2, 41.9);
assert.equal(stale.data_freshness.apartment.stale, true);
assert.equal(credits, 1);
assert.equal(refreshCallbacks.length, 2, "source refresh and usage update both run after returning the saved result");
const callsBeforeRefresh = upstream;
await refreshCallbacks.shift()();
assert.equal(upstream, callsBeforeRefresh + 1);
await refreshCallbacks.shift()();
const grants = await db.query("select has_table_privilege('anon','cadastru_buildings','SELECT') as exposed, has_function_privilege('anon','merge_cadastru_building(text,jsonb,timestamptz,timestamptz,jsonb)','EXECUTE') as callable");
assert.equal(grants.rows[0].exposed, false); assert.equal(grants.rows[0].callable, false);
const footprint = { type: "Polygon", coordinates: [[[28.8,47],[28.801,47],[28.801,47.001],[28.8,47]]] };
const parcel = { cadastral_number: "0100106.131", map_geometry: { type: "MultiPolygon", coordinates: [footprint.coordinates] } };
await buildings.storeSharedBuilding(parent, { map_geometry: footprint, lands: [parcel], map_geometry_checked_at: new Date().toISOString() });
cache.clear();
const mappedApartment = (await records.getCadastruRecordByNumber(number, { allowExpired: true })).payload;
assert.deepEqual(clone(mappedApartment.building.map_geometry), footprint, "shared geometry survives DB reload for linked apartments");
assert.deepEqual(clone(mappedApartment.map_geometry), parcel.map_geometry);
assert.equal(mappedApartment.lands, undefined, "map enrichment does not turn an apartment card into a land collection");
assert.equal(mappedApartment.building.map_geometry_checked_at, undefined, "collector bookkeeping stays out of the response");
const mappedAddress = (await records.getCadastruRecordByAddress(building.address, { allowExpired: true })).payload;
assert.deepEqual(clone(mappedAddress.buildings[0].map_geometry), footprint, "aggregate references include canonical geometry");
assert.deepEqual(clone(mappedAddress.lands), [parcel]);
await buildings.storeSharedBuilding(secondParent, { registry: { map_geometry: footprint, association_name: "Test association" } });
const registryFallback = await buildings.getBuildingFallback({ number: `${secondParent}.099` });
assert.deepEqual(clone(registryFallback.building.map_geometry), footprint,
  "older registry-only footprints remain available to apartment results");
assert.equal(registryFallback.building.association_name, "Test association");
// Regional parcels retain their official width in shared building reads/writes.
const regionalMigration=await fs.readFile('supabase/migrations/20261031174629_collector_nationwide_user_seeds.sql','utf8');
await db.exec(regionalMigration.slice(regionalMigration.indexOf('alter table public.cadastru_buildings drop constraint'),regionalMigration.indexOf('-- Retain the installed')));
const regionalNumber='0300206.46.01';
assert.equal(buildings.apartmentBuildingNumber(regionalNumber+'.016'),regionalNumber);
await buildings.storeSharedBuilding(regionalNumber,{classifier:'Bloc cu apartamente',address:'mun. Bălți, str. Ștefan cel Mare 6/1',total_floors:5});
assert.equal((await buildings.getSharedBuilding(regionalNumber)).number,regionalNumber);

const vieruLookup = { city: "Chișinău", road_type: "strada", street: "Igor Vieru", house_number: "2/4" };
const vieruAddress = "mun. Chișinău, str. Igor Vieru 2/4";
const vieruConstruction = { cadastral_number: "0100312.007.01", address: vieruAddress, object_type: "Construcție",
  footprint_area_m2: "467", partial: true };
const vieruTechnicalFields = {
  classifier: "Bloc cu apartamente", construction_year: "2012", total_floors: "11",
  condition: "Satisfacatoare", wall_material: "piatra de calcar (cotelet)",
  water: "Centrala functioneaza", sewage: "Centrala functioneaza", gas: "Da", electricity: "Da",
};
const vieruSnapshot = { method: "address", source: "cadastru_md_apex", matched_address: vieruAddress,
  lands: [{ cadastral_number: "0100312.007", address: vieruAddress, object_type: "Teren", partial: true }],
  buildings: [vieruConstruction] };
const vieruAddressKey = "chisinau str igor vieru 2/4";
const vieruFetchedAt = new Date().toISOString();
await db.query(`insert into cadastru_address_aliases (address_key, raw_payload, lookup_source, fetched_at, expires_at)
  values ($1, $2, 'api', $3, $4)`, [vieruAddressKey, vieruSnapshot, vieruFetchedAt, caching.cadastruExpiresAt(vieruFetchedAt)]);
await buildings.storeSharedBuilding(vieruConstruction.cadastral_number, { address: vieruAddress,
  ...vieruTechnicalFields, registry: vieruConstruction });
await buildings.storeSharedBuilding("0100312.007.02", { address: vieruAddress,
  classifier: "Bloc cu apartamente", construction_year: "2016", total_floors: "4" });

const upstreamBeforeVieru = upstream;
response = await addressRoute.POST(request(vieruLookup));
assert.equal(response.status, 200);
const vieru = await response.json();
assert.deepEqual(vieru.buildings, [{ ...vieruConstruction, ...vieruTechnicalFields }],
  "a legacy address result fills missing details by exact construction number");
assert.deepEqual(vieru.lands, vieruSnapshot.lands);

allowed = false;
response = await addressRoute.POST(request(vieruLookup));
assert.equal(response.status, 200);
const vieruPreview = await response.json();
assert.equal(vieruPreview.locked_sections.cadastru_details, true);
for (const field of Object.keys(vieruTechnicalFields)) {
  assert.match(vieruPreview.buildings[0][field], /^\|+$/, `construction preview masks ${field}`);
}
allowed = true;

const richerVieru = { ...vieruSnapshot, buildings: [{ ...vieruConstruction, construction_year: "2014", partial: false }] };
await db.query("update cadastru_address_aliases set raw_payload=$1 where address_key=$2", [richerVieru, vieruAddressKey]);
cache.clear();
response = await addressRoute.POST(request(vieruLookup));
assert.equal(response.status, 200);
assert.deepEqual((await response.json()).buildings, [{ ...vieruTechnicalFields, ...richerVieru.buildings[0] }],
  "an existing construction year takes precedence over the shared fallback");
assert.equal(upstream, upstreamBeforeVieru, "saved construction details require no upstream request");

await db.close();
console.log("Building regressions passed: SQL migration, atomic field merges, shared records/cache, aliases, partial refresh, bundle identity, non-block compatibility and permissions.");
