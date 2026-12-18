import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { fetchExternalCadastralData } from "@/lib/cadastru-external-api";
import { normalizeEserviciiLocation } from "@/lib/cadastru-eservicii-location";
import { persistCadastruRecord } from "@/lib/cadastru-records";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { validateCadastralNumber } from "@/lib/validation";

function reply(body, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

function signed(request, rawBody) {
  const secret = process.env.CADASTRU_EXTERNAL_API_SECRET;
  const timestamp = Number(request.headers.get("x-catdai-timestamp"));
  const signature = request.headers.get("x-catdai-signature") || "";
  if (!secret || !Number.isSafeInteger(timestamp) || Math.abs(Date.now() - timestamp) > 300_000
    || !/^sha256=[0-9a-f]{64}$/.test(signature)) return false;
  const expected = createHmac("sha256", secret).update(String(timestamp)).update("\n").update(rawBody).digest();
  return timingSafeEqual(expected, Buffer.from(signature.slice(7), "hex"));
}

async function recordId(number) {
  const { data, error } = await supabaseAdmin.rpc("catdai_auction_cadastral_enrichment", {
    p_action: "record", p_payload: { number },
  });
  if (error) throw new Error("persistence_failed");
  return data;
}

export async function POST(request) {
  const rawBody = await request.text();
  if (rawBody.length > 1024 || !signed(request, rawBody)) return reply({ error: "unauthorized" }, 401);
  let body;
  try { body = JSON.parse(rawBody); } catch { return reply({ error: "invalid_number" }, 400); }
  const validated = validateCadastralNumber(body?.cadastral_number);
  if (!validated.valid || body.purpose !== "auction_cadastral") return reply({ error: "invalid_number" }, 400);
  const number = validated.value;
  const digits = value => String(value || "").replace(/\D/g, "");

  try {
    let id = await recordId(number);
    if (id) return reply({ ok: true, cadastru_record_id: id });

    const payload = normalizeEserviciiLocation(await fetchExternalCadastralData(number, { trackUsage: false }));
    if (!payload || payload.location_only || payload.incomplete || payload.unit_list_entry
      || digits(payload.cadastral_number) !== digits(number)
      || ["geodata_wms_derived", "geodata_wfs_building_derived", "geodata_wfs_parcel_derived"].includes(payload.source)) {
      return reply({ error: "unverified_cadastral" }, 422);
    }

    // An interactive lookup or collector may have saved the property during the request.
    id = await recordId(number);
    if (!id) {
      await persistCadastruRecord({ ...payload, district_lookup_checked: true }, {
        cadastralNumber: number, lookupSource: "api", officialFetch: true, countLookup: false,
      });
      id = await recordId(number);
    }
    return id ? reply({ ok: true, cadastru_record_id: id }) : reply({ error: "persistence_failed" }, 503);
  } catch (error) {
    if (error?.status === 404 || error?.code === "not_found") return reply({ error: "not_found" }, 404);
    return reply({ error: error?.message === "persistence_failed" ? "persistence_failed" : "service_unavailable" }, 503);
  }
}
