import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { loadAppModule } from "./lib/load-app-module.mjs";

// Isolated signed ingestion checks. No external requests or live writes.
const secret = "test-auction-key";
process.env.CADASTRU_EXTERNAL_API_SECRET = secret;
const number = "0100100.123";
let recordId = null, lookups = 0, writes = 0;
let responsePayload = { cadastral_number: number, lands: [{ cadastral_number: number, area_m2: "500" }] };
const { POST } = await loadAppModule("src/app/api/internal/auctions/cadastru/route.js", {
  "next/server": { NextResponse: { json: (body, options) => Response.json(body, options) } },
  "@/lib/cadastru-external-api": {
    fetchExternalCadastralData: async (requested, options) => {
      assert.equal(requested, number);
      assert.equal(options.trackUsage, false);
      lookups++;
      return responsePayload;
    },
  },
  "@/lib/cadastru-records": {
    persistCadastruRecord: async (payload, options) => {
      assert.equal(payload.cadastral_number, number);
      assert.equal(options.countLookup, false);
      assert.equal(options.officialFetch, true);
      writes++;
      recordId = 42;
      return payload;
    },
  },
  "@/lib/supabase-admin": {
    supabaseAdmin: { rpc: async (name, args) => {
      assert.equal(name, "catdai_auction_cadastral_enrichment");
      assert.equal(args.p_action, "record");
      assert.equal(args.p_payload.number, number);
      return { data: recordId };
    } },
  },
});

const body = JSON.stringify({ purpose: "auction_cadastral", cadastral_number: number });
function request(key = secret, timestamp = Date.now()) {
  const signature = createHmac("sha256", key).update(String(timestamp)).update("\n").update(body).digest("hex");
  return new Request("https://example.com/api/internal/auctions/cadastru", {
    method: "POST", body, headers: { "X-Catdai-Timestamp": String(timestamp), "X-Catdai-Signature": `sha256=${signature}` },
  });
}

assert.equal((await POST(request("wrong"))).status, 401);
assert.equal((await POST(request(secret, Date.now() - 600_000))).status, 401);
assert.equal(lookups, 0);
recordId = 42;
assert.equal((await POST(request())).status, 200);
assert.equal(lookups, 0);
recordId = null;
responsePayload = { ...responsePayload, cadastral_number: "0100100.124" };
assert.equal((await POST(request())).status, 422);
responsePayload = { cadastral_number: number, source: "eservicii_gov_md", matched_address: "mun. Chișinău" };
assert.equal((await POST(request())).status, 422);
assert.equal(writes, 0);
responsePayload = { cadastral_number: number, lands: [{ cadastral_number: number, area_m2: "500" }] };
const response = await POST(request());
assert.equal(response.status, 200);
assert.deepEqual(await response.json(), { ok: true, cadastru_record_id: 42 });
assert.equal(writes, 1);
assert.equal((await POST(request())).status, 200);
assert.equal(writes, 1);
assert.equal(lookups, 3);

// The lot detail reader follows the verified ID and restores the building
// shared by apartment records, even when local runtime persistence is disabled.
const unitNumber = '0100100.123.01.004';
const buildingNumber = '0100100.123.01';
const fetchedAt = '2026-12-12T10:00:00Z';
const expiresAt = '2027-03-12T10:00:00Z';
const { getAuctionCadastruRecords } = await loadAppModule('src/lib/cadastru-records.js', {
  '@/lib/runtime-persistence': { shouldPersistRuntimeData: () => false },
  '@/lib/statistics-context': { shouldCollectStatistics: () => false },
  '@/lib/cache': { getSharedCache: async () => null, setSharedCache: async () => true, getSharedCacheClient: async () => null },
  '@/lib/supabase-admin': {
    supabaseAdmin: {
      rpc(name, { p_action, p_payload }) {
        assert.equal(name, 'catdai_auction_cadastral_enrichment');
        assert.equal(p_action, 'record');
        return { abortSignal: async () => ({ data: p_payload.number === unitNumber.replace(/\./g, '') ? 42 : null }) };
      },
      from(table) {
        if (table === 'cadastru_records') return { select: () => ({ in: (field, ids) => {
          assert.equal(field, 'id');
          assert.deepEqual([...ids], [42]);
          return { abortSignal: async () => ({ data: [{ id: 42, cadastral_number: unitNumber,
            shared_building_number: buildingNumber, raw_payload: { cadastral_number: unitNumber, apartment: { area_m2: 58 } },
            last_official_fetch_at: fetchedAt, next_refresh_after: expiresAt, result_type: 'full_data' }] }) };
        } }) };
        assert.equal(table, 'cadastru_buildings');
        return { select: () => ({ eq: (field, value) => {
          assert.equal(field, 'cadastral_number');
          assert.equal(value, buildingNumber);
          return { limit: async () => ({ data: [{ cadastral_number: buildingNumber,
            raw_payload: { total_floors: 9, construction_year: 1984 }, fetched_at: fetchedAt, expires_at: expiresAt }] }) };
        } }) };
      },
    },
  },
});
const attached = await getAuctionCadastruRecords([unitNumber.replace(/\./g, ''), '0100100124']);
assert.equal(attached.length, 1);
assert.equal(attached[0].cadastral_number, unitNumber);
assert.equal(attached[0].apartment.area_m2, 58);
assert.equal(attached[0].building.total_floors, 9);
assert.equal(attached[0].data_freshness.property.fetched_at, fetchedAt);
assert.equal((await getAuctionCadastruRecords(['0100100124'])).length, 0);
console.log("Auction cadastral ingestion checks passed.");
