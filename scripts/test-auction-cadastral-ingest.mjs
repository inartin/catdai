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
console.log("Auction cadastral ingestion checks passed.");
