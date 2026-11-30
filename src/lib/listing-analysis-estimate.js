import { resolveAccessTier } from "@/lib/access-tier";
import { resolveListingAnalysis } from "@/lib/listing-analysis";

export async function resolveListingEstimate(request, listingAnalysis, type) {
  if (listingAnalysis == null) return null;
  const id = listingAnalysis.external_id;
  const externalId = typeof id === "string" || typeof id === "number" ? String(id).trim() : "";
  if (!/^\d{5,}$/.test(externalId)) return { error: "invalid_url", status: 400 };

  const access = await resolveAccessTier(request).catch(() => ({ tier: "free", user_id: null }));
  const { payload, error, status } = await resolveListingAnalysis(externalId, { userId: access.user_id });
  if (error) return { error, status };

  const { params } = payload;
  if ((params.type || "sale") !== type) return { error: "unsupported_listing_type", status: 422 };

  return {
    access,
    criteria: {
      city: params.city,
      district: params.district,
      districts: [params.district],
      rooms_count: params.rooms,
      area_m2: params.area,
      floor: params.floor,
      total_floors: params.total_floors,
      building_type: params.building_type,
      building_types: params.building_type ? [params.building_type] : [],
      renovation: params.renovation,
      bathrooms_count: params.bathrooms,
      balconies_count: params.balconies,
      first_floor: false,
      last_floor: false,
    },
    comparison: {
      external_id: externalId,
      asking_price: payload.listing_price,
      currency: payload.listing_currency || "EUR",
      address_text: payload.listing_address,
    },
  };
}

export function buildListingEstimatePayload(data, { comparison }) {
  return {
    ...data,
    access_tier: "free",
    full_access: true,
    access_source: "free_listing_analysis",
    locked_sections: {},
    listing_comparison: comparison,
  };
}
