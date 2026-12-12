import { APARTMENT_NUMBER_MAX_LENGTH, isApartmentNumber, normalizeApartmentNumber } from "@/lib/cadastru-apartment-number";
import { withLearnedAddress, checkLearnedAddress, learnConfirmedAddress } from "@/lib/cadastru-learned-addresses";
import { withStatisticsContext } from "@/lib/statistics-context";
import { withCadastruOutcome } from "@/lib/cadastru-outcome";
import { getCadastruLookupTracking } from "@/lib/cadastru-lookup-tracking";
import { cadastruPaidHistoryMetadata } from "@/lib/cadastru-paid-history";
import { suggestRoadTypes, suggestStreets } from "@/lib/cadastru-street-suggestions";
import { createSuggestionRecoveryToken, readSuggestionRecoveryToken, recordSuggestionSelection, recordSuggestionRecovery } from "@/lib/cadastru-suggestion-recovery";
import { resolveStreet, inspectStreetAddress } from "@/lib/cadastru-streets/street-resolver";
import { NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { fetchExternalCadastruAddressData, fetchExternalStreetSuggestions } from "@/lib/cadastru-external-api";
import { findCadastralByAddress, getVerifiedAddressAlternative } from "@/lib/cadastru-address-search";
import { getBuildingFallback } from "@/lib/cadastru-buildings";
import { buildCadastruPreviewPayload } from "@/lib/cadastru-preview";
import { logCadastruSearchEvent } from "@/lib/cadastru-search-events";
import { getCadastruRecordByAddress, persistCadastruAddressResult } from "@/lib/cadastru-records";
import { scheduleCadastruNumberRefresh } from "@/lib/cadastru-record-refresh";
import { cadastruNeedsRefresh, withCadastruFreshness } from "@/lib/cadastru-cache";
import { scheduleCadastruRefresh, isUsableCadastruRefresh } from "@/lib/cadastru-refresh";
import { resolveAccessTier } from "@/lib/access-tier";
import {
  checkFeatureAccess,
  consumeFeatureCredit,
  makePaidFeatureUsageKey,
} from "@/lib/paid-feature-usage";
import { CADASTRU_SUPPORTED_CITIES, resolveCadastruSupportedCity } from "@/lib/cadastru-supported-cities";

const limiter = rateLimit({ interval: 60_000, limit: 10 });
// Retain the backup implementation, but never contact official sources from AWS.
const LOCAL_CADASTRU_LOOKUP_ENABLED = false;
const CADASTRU_LOOKUP_FEATURE_KEY = "cadastru_lookup";
const STREET_MAX_LENGTH = 80;
const HOUSE_NUMBER_MAX_LENGTH = 10;
const HOUSE_NUMBER_PATTERN = /^\d{1,4}(?:[a-z]|\/(?:\d{1,4}|[a-z])|-\d{1,4})?$/i;

function getClientIp(request) {
  const cfIp = request.headers.get("cf-connecting-ip");
  if (cfIp) return cfIp.trim();
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip") || request.ip || "unknown";
}

function normalizeSpaces(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function normalizeRoadType(value) {
  if (value === "bulevard" || value === "bd") return "bd";
  if (value === "str-la") return "str-la";
  if (["sos", "sos.", "șoseaua", "şoseaua", "soseaua", "шоссе"].includes(String(value || "").trim().toLowerCase())) return "sos";
  return "str";
}

function displayRoadType(value) {
  if (value === "bulevard") return "Bulevard";
  if (value === "str-la") return "Str-la";
  if (normalizeRoadType(value) === "sos") return "Șos.";
  return "Strada";
}

function hasAddressPayloadDetails(payload) {
  return Boolean(
    payload?.apartment_area_m2 ||
      payload?.apartment_floor ||
      payload?.apartment_type ||
      payload?.estimated_value_lei ||
      payload?.apartment?.area_m2 ||
      payload?.apartment?.floor ||
      payload?.apartment?.type ||
      payload?.apartment?.estimated_value_lei ||
      payload?.building?.total_floors ||
      payload?.building?.construction_year
  );
}

function classifyAddressPayload(payload) {
  if (hasAddressPayloadDetails(payload)) return "apartment_only";
  if (Array.isArray(payload?.lands) && payload.lands.some((land) => land?.cadastral_number)
    && !payload?.buildings?.length) return "land_only";
  return "address_only";
}

function resolvePayloadDistrict(payload) {
  return payload?.district || payload?.form_fields?.district || null;
}

function makeCadastruAddressUsageKey(rawAddress) {
  return makePaidFeatureUsageKey(CADASTRU_LOOKUP_FEATURE_KEY, {
    address: normalizeSpaces(rawAddress).toLowerCase(),
  });
}

function makeCadastruNumberUsageKey(cadastralNumber) {
  return makePaidFeatureUsageKey(CADASTRU_LOOKUP_FEATURE_KEY, {
    cadastral_number: String(cadastralNumber || "").trim(),
  });
}

function buildStructuredAddress({ city, roadType, street, houseNumber, apartmentNumber }) {
  return {
    city,
    region: city === "Chișinău" ? "mun. Chișinău" : null,
    street: normalizeSpaces(`${displayRoadType(roadType)} ${street}`),
    houseNumber,
    apartmentNumber,
  };
}

function validateAddressFields({ street, houseNumber, apartmentNumber }) {
  if (
    street.length > STREET_MAX_LENGTH ||
    houseNumber.length > HOUSE_NUMBER_MAX_LENGTH ||
    (apartmentNumber && apartmentNumber.length > APARTMENT_NUMBER_MAX_LENGTH)
  ) {
    return { valid: false, field: "length" };
  }

  if (!HOUSE_NUMBER_PATTERN.test(houseNumber)) {
    return { valid: false, field: "house_number" };
  }

  if (apartmentNumber && !isApartmentNumber(apartmentNumber)) {
    return { valid: false, field: "apartment_number" };
  }


  return { valid: true };
}

async function handlePost(request, { learned } = {}) {
  const ip = getClientIp(request);
  const { allowed, remaining, retryAfter } = limiter.check(ip);

  if (!allowed) {
    return NextResponse.json(
      { error: "too_many_requests", message: "Too many requests. Please try again later." },
      {
        status: 429,
        headers: {
          "Retry-After": String(retryAfter),
          "X-RateLimit-Remaining": "0",
        },
      }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json", message: "Invalid JSON body" }, { status: 400 });
  }

  const access = await resolveAccessTier(request);
  const shouldTrackCadastruSearch = body?.search_context === "cadastru";
  if (!access.user_id && !shouldTrackCadastruSearch) {
    return NextResponse.json({ error: "unauthorized", message: "Unauthorized" }, { status: 401 });
  }

  const city = resolveCadastruSupportedCity(body.city || "Chișinău") || normalizeSpaces(body.city);
  const requestedRoadType = normalizeRoadType(body.road_type);
  const street = normalizeSpaces(body.street);
  const houseNumber = normalizeSpaces(body.house_number).replace(/\s*([/-])\s*/g, "$1").toUpperCase();
  const apartmentNumber = normalizeApartmentNumber(body.apartment_number);

  if (!CADASTRU_SUPPORTED_CITIES.includes(city)) {
    return NextResponse.json(
      { error: "unsupported_city", message: "This city is not supported." },
      { status: 400 }
    );
  }

  if (!street || !houseNumber) {
    return NextResponse.json(
      { error: "missing_fields", message: "Street and house number are required." },
      { status: 400 }
    );
  }

  const fieldValidation = validateAddressFields({ street, houseNumber, apartmentNumber });
  if (!fieldValidation.valid) {
    return NextResponse.json(
      {
        error: "invalid_address_fields",
        field: fieldValidation.field,
        message: "Use a house number such as 17, 17A, 17/2, or 15-17 and an optional apartment label such as 12, 1A, 4/A, or 29-A.",
      },
      { status: 400 }
    );
  }

  const rawAddress = normalizeSpaces(
    `${city}, ${requestedRoadType} ${street} ${houseNumber}${apartmentNumber ? ` ap ${apartmentNumber}` : ""}`
  );
  const streetInput = inspectStreetAddress({ city, roadType: requestedRoadType, street, houseNumber, correctRoadType: true });
  const roadType = streetInput.roadType || requestedRoadType;
  const lookupRoadType = streetInput.roadType
    ? ({ str: "strada", bd: "bulevard" }[roadType] || roadType)
    : body.road_type;
  if (streetInput.status === "conflict") {
    return NextResponse.json({ error: "address_fields_conflict", field: "house_number",
      embedded_house_number: streetInput.embeddedHouseNumber, house_number: houseNumber,
      corrections: streetInput.corrections }, { status: 422 });
  }
  const resolution = streetInput.status === "cleaned"
    ? streetInput : resolveStreet({ city, roadType, street });
  if (resolution.status === "ambiguous") {
    return NextResponse.json({ error: "ambiguous_street", suggestions: resolution.suggestions }, { status: 422 });
  }
  const lookupAddress = normalizeSpaces(
    `${city}, ${roadType} ${resolution.street} ${houseNumber}${apartmentNumber ? ` ap ${apartmentNumber}` : ""}`
  );
  const suggestionAddress = { city, roadType, street, houseNumber, apartmentNumber };
  const recovery = shouldTrackCadastruSearch
    ? readSuggestionRecoveryToken(body.suggestion_recovery_token, suggestionAddress) : null;
  await recordSuggestionSelection(recovery, {
    address: { ...suggestionAddress, resolvedAddress: lookupAddress },
    lookupId: getCadastruLookupTracking(body).lookupId,
  });
  const recoverSuggestion = async (payload, lookupSource) => {
    if (!payload?.cadastral_number && !payload?.lands?.length && !payload?.buildings?.length) return;
    await learnConfirmedAddress(recovery, { ...suggestionAddress, street: resolution.street }, payload);
    await recordSuggestionRecovery(recovery, {
      address: { ...suggestionAddress, resolvedAddress: lookupAddress }, lookupSource,
    });
  };
  let failedUsageEventId = null;
  const roadTypeSuggestions = () => suggestRoadTypes({ city, roadType, street });
  const noResultSuggestions = async () => {
    const alternateRoadTypes = roadTypeSuggestions();
    let suggestions = alternateRoadTypes.length ? []
      : suggestStreets({ city, roadType, street, excludeStreet: resolution.street });
    // The bundled dictionary is intentionally partial. Reuse the provider-backed
    // autocomplete only when its local result-page suggestions have no candidate.
    if (!alternateRoadTypes.length && !suggestions.length && typeof fetchExternalStreetSuggestions === "function") {
      try {
        const provider = await fetchExternalStreetSuggestions({ city, query: street });
        const expectedRoadType = roadType === "bd" ? "bulevard" : roadType === "str-la" ? "str-la" : roadType === "sos" ? "sos" : "strada";
        const seen = new Set();
        suggestions = (Array.isArray(provider?.streets) ? provider.streets : [])
          .filter((value) => value?.road_type === expectedRoadType && typeof value.street === "string" && value.street.trim())
          .map((value) => value.street.trim())
          .filter((value) => {
            const key = value.toLocaleLowerCase();
            if (seen.has(key) || key === street.toLocaleLowerCase()) return false;
            seen.add(key); return true;
          })
          .slice(0, 3);
      } catch { /* Provider suggestions are optional after a completed miss. */ }
    }
    const offered = alternateRoadTypes.length ? alternateRoadTypes.map(value => ({...suggestionAddress,
      street:value.street, roadType:normalizeRoadType(value.road_type)})) : suggestions;
    const token = shouldTrackCadastruSearch
      ? createSuggestionRecoveryToken(failedUsageEventId, suggestionAddress, offered, {allowLearning:true}) : null;
    return { suggestions, ...(alternateRoadTypes.length ? { road_type_suggestions: alternateRoadTypes } : {}),
      ...(token ? { suggestion_recovery_token: token } : {}) };
  };
  const withResolution = (payload) => ({
    ...payload,
    method: "address",
    request_address: rawAddress,
    resolved_address: lookupAddress,
    ...(streetInput.roadType ? { resolved_road_type: roadType } : {}),
    street_resolution: { status: resolution.status, original: street, resolved: resolution.street },
  });
  const addressConfirmationResponse = (error) => {
    if (error?.code !== "address_confirmation_required") return null;
    const expectedRoadType = roadType === "bd" ? "bulevard" : roadType === "str-la" ? "str-la" : roadType === "sos" ? "sos" : "strada";
    const offered = error.addressSuggestions || error.address_suggestions;
    const suggestions = (Array.isArray(offered) ? offered : []).filter((value) => {
      if (!value || !["strada", "bulevard", "str-la", "sos"].includes(value.road_type) ||
        typeof value.street !== "string" || !value.street.trim() || value.street.length > STREET_MAX_LENGTH ||
        typeof value.house_number !== "string" || value.house_number.length > HOUSE_NUMBER_MAX_LENGTH ||
        !HOUSE_NUMBER_PATTERN.test(value.house_number)) return false;
      const sameStreet = value.road_type === expectedRoadType && value.street === resolution.street;
      const streetCorrection = value.city === city && value.house_number === houseNumber && !sameStreet;
      const withoutApartment = sameStreet && apartmentNumber && value.city === city && value.house_number === houseNumber
        && value.apartment_number === undefined;
      const alternativeAddress = (value.city === city && value.house_number.startsWith(`${houseNumber}/`)) ||
        (city === "Chișinău" && value.city !== city && CADASTRU_SUPPORTED_CITIES.includes(value.city) && value.house_number === houseNumber);
      const sameApartment = apartmentNumber
        ? typeof value.apartment_number === "string" && isApartmentNumber(value.apartment_number)
          && normalizeApartmentNumber(value.apartment_number) === apartmentNumber
        : !value.apartment_number;
      return withoutApartment || ((streetCorrection || (sameStreet && alternativeAddress)) && sameApartment);
    }).slice(0, 3).map(({ city, road_type, street, house_number, apartment_number }) =>
      ({ city, road_type, street, house_number, ...(apartment_number ? { apartment_number } : {}) }));
    if (!suggestions.length) return null;
    const token = shouldTrackCadastruSearch
      ? createSuggestionRecoveryToken(failedUsageEventId, suggestionAddress, suggestions.map((value) => ({
          city: value.city, roadType: normalizeRoadType(value.road_type), street: value.street,
          houseNumber: value.house_number, apartmentNumber: normalizeApartmentNumber(value.apartment_number),
        })), {allowLearning:true}) : null;
    return NextResponse.json({ error: "address_confirmation_required", address_suggestions: suggestions,
      ...(token ? { suggestion_recovery_token: token } : {}),
      message: "Could not confirm the requested address. Please confirm the verified address." }, { status: 422 });
  };
  const publicPayload = (payload) => {
    const { district_lookup_checked, building_bundles, ...data } = payload;
    return data;
  };
  const skipCache = body?.skip_cache === true || body?.skipcache === true;
  const structuredAddress = buildStructuredAddress({
    city,
    roadType: lookupRoadType,
    street: resolution.street,
    houseNumber,
    apartmentNumber,
  });
  const recordAddressSearch = (payload, lookupSource, resultType) => shouldTrackCadastruSearch
    ? logCadastruSearchEvent(request, "address", {
        lookupId: getCadastruLookupTracking(body).lookupId,
        city,
        searchAddress: rawAddress,
        searchRequest: {
          city,
          road_type: roadType === "bd" ? "bulevard" : roadType === "str-la" ? "str-la" : roadType === "sos" ? "sos" : "strada",
          street: resolution.street,
          house_number: houseNumber,
          apartment_number: apartmentNumber,
        },
        cadastralNumber: payload?.cadastral_number,
        resultPayload: payload,
        district: resolvePayloadDistrict(payload),
        resultType,
        lookupSource,
      })
    : null;
  let reviewUsageId = null;
  const consumeCadastruCredit = async (payload, lookupSource, evaluationToken) => {
    const idempotencyKey = payload?.cadastral_number
      ? makeCadastruNumberUsageKey(payload.cadastral_number)
      : makeCadastruAddressUsageKey(lookupAddress);
    const creditArgs = {
      userId: access.user_id,
      featureKey: CADASTRU_LOOKUP_FEATURE_KEY,
      idempotencyKey,
      metadata: {
        ...cadastruPaidHistoryMetadata({ payload, searchType: 'address',
          searchRequest: { city, road_type: roadType === 'bd' ? 'bulevard' : roadType === 'str-la' ? 'str-la' : roadType === 'sos' ? 'sos' : 'strada',
            street: resolution.street, house_number: houseNumber, ...(apartmentNumber ? { apartment_number: apartmentNumber } : {}) },
          lookupId: getCadastruLookupTracking(body).lookupId, city, district: resolvePayloadDistrict(payload), resultType: classifyAddressPayload(payload) }),
        feature: "cadastru_lookup",
        search_type: "address",
        raw_address: rawAddress,
        cadastral_number: payload?.cadastral_number || null,
        lookup_source: lookupSource || null,
      },
    };
    let creditUsage;
    try {
      creditUsage = await consumeFeatureCredit(creditArgs);
    } catch (cause) {
      throw Object.assign(new Error("Cadastru credit authorization failed", { cause }), { code: "credit_authorization_failed" });
    }
    if (creditUsage.allowed) {
      reviewUsageId = creditUsage.source === "paid_credit" ? creditUsage.usage_event_id : null;
      return null;
    }
    const response = NextResponse.json(
      {
        ...buildCadastruPreviewPayload(payload, creditUsage.reason || "no_credit", {
          maskCadastralNumber: true,
          checkoutAddress: body,
        }),
        cadastru_evaluation_token: evaluationToken,
      }
    );
    response.headers.set("X-RateLimit-Remaining", String(remaining));
    return response;
  };

  const stored = skipCache ? null : await getCadastruRecordByAddress(lookupAddress, { structuredAddress, requireUnitDetails: true, allowExpired: true });
  const shouldRefreshStoredDistrict = Boolean(stored && city === "Chișinău" && apartmentNumber &&
    !stored.payload?.district && !stored.payload?.form_fields?.district && !stored.payload?.district_lookup_checked);
  const respondWithStored = async (entry = stored) => {
    await checkLearnedAddress(learned, entry.payload);
    const payload = withResolution(withCadastruFreshness(entry));
    const payloadResultType = classifyAddressPayload(payload);
    const evaluationToken = await recordAddressSearch(payload, "cache",
      payloadResultType === "land_only" ? payloadResultType : entry.resultType || payloadResultType);
    const creditResponse = await consumeCadastruCredit(payload, entry.lookupSource, evaluationToken);
    await recoverSuggestion(payload, "cache");
    if (creditResponse) return creditResponse;
    const response = NextResponse.json({ ...publicPayload(payload), cadastru_evaluation_token: evaluationToken, review_usage_id: reviewUsageId });
    response.headers.set("X-RateLimit-Remaining", String(remaining));
    return response;
  };
  if (stored) {
    if (shouldRefreshStoredDistrict || cadastruNeedsRefresh(stored)) {
      if (stored.payload.cadastral_number) scheduleCadastruNumberRefresh(stored);
      else scheduleCadastruRefresh(`address:${lookupAddress}`, async () => {
        const payload = await fetchExternalCadastruAddressData({ city, road_type: lookupRoadType,
          street: resolution.street, house_number: houseNumber,
          ...(apartmentNumber ? { apartment_number: apartmentNumber } : {}),
        }, { trackUsage: false });
        if (!await isUsableCadastruRefresh(stored.payload, payload)) return;
        await persistCadastruAddressResult({ ...payload, district_lookup_checked: true }, {
          requestAddress: rawAddress, resolvedAddress: lookupAddress, structuredAddress,
          lookupSource: "api", officialFetch: true,
        });
      });
    }
    return respondWithStored();
  }

  let externalUnavailable = false;
  try {
    const verifiedAlternative = getVerifiedAddressAlternative(lookupAddress);
    const lookupSource = verifiedAlternative ? "local" : "api";
    const lookupResult = verifiedAlternative || await fetchExternalCadastruAddressData({
      city,
      road_type: lookupRoadType,
      street: resolution.street,
      house_number: houseNumber,
      ...(apartmentNumber ? { apartment_number: apartmentNumber } : {}),
    }, {
      trackUsage: !(process.env.NODE_ENV === "development" && shouldTrackCadastruSearch),
      captureUsageEventId: shouldTrackCadastruSearch,
      userId: access.user_id || null,
      ...getCadastruLookupTracking(body),
    });
    await checkLearnedAddress(learned, lookupResult);
    const parsedTarget = lookupResult?.parsed_input;
    if (!learned && parsedTarget?.city === city && parsedTarget.houseNumber === houseNumber
      && normalizeApartmentNumber(parsedTarget.apartment) === apartmentNumber) {
      const targetRoad = {Strada:"str", Bulevardul:"bd", Stradela:"str-la", Soseaua:"sos"}[parsedTarget.roadType];
      // Only a successful worker's exact result can teach its own automatic resolution.
      if (targetRoad) await learnConfirmedAddress({address:suggestionAddress}, {
        city, roadType:targetRoad, street:parsedTarget.streetName, houseNumber, apartmentNumber,
      }, lookupResult);
    }
    let payload = withResolution(verifiedAlternative || { ...lookupResult, district_lookup_checked: true });
    payload = await persistCadastruAddressResult(payload, {
      requestAddress: rawAddress,
      resolvedAddress: lookupAddress,
      structuredAddress,
      lookupSource,
      officialFetch: true,
    });
    payload = withResolution(payload);
    const evaluationToken = await recordAddressSearch(payload, lookupSource, classifyAddressPayload(payload));
    const creditResponse = await consumeCadastruCredit(payload, lookupSource, evaluationToken);
    await recoverSuggestion(payload, lookupSource);
    if (creditResponse) return creditResponse;

    const response = NextResponse.json({ ...publicPayload(payload), cadastru_evaluation_token: evaluationToken, review_usage_id: reviewUsageId });
    response.headers.set("X-RateLimit-Remaining", String(remaining));
    return response;
  } catch (error) {
    if (["credit_authorization_failed", "learned_address_unverified"].includes(error?.code)) throw error;
    // A learned target must not succeed with an unconfirmed building fallback.
    // Let the outer retry resume the original address before those fallback paths.
    if (learned) return NextResponse.json({error:error?.code || "upstream_failed"}, {
      status:[400,401,403,404,429].includes(error?.status) ? error.status : 503,
    });
    if (shouldRefreshStoredDistrict) return respondWithStored();
    if (!skipCache && apartmentNumber && ![400, 401, 403, 422].includes(error?.status)) {
      const stale = await getCadastruRecordByAddress(lookupAddress, { structuredAddress, allowExpired: true, requireUnitDetails: true });
      if (stale?.buildingNumber) {
        const payload = withResolution(stale.payload);
        const evaluationToken = await recordAddressSearch(payload, "cache", stale.resultType);
        const creditResponse = await consumeCadastruCredit(payload, stale.lookupSource, evaluationToken);
        if (creditResponse) return creditResponse;
        return NextResponse.json({ ...publicPayload(payload), cadastru_evaluation_token: evaluationToken, review_usage_id: reviewUsageId });
      }
      const partial = await getBuildingFallback({ address: lookupAddress });
      if (partial) {
        const credit = await checkFeatureAccess({ userId: access.user_id,
          featureKey: CADASTRU_LOOKUP_FEATURE_KEY, idempotencyKey: makeCadastruAddressUsageKey(lookupAddress) });
        const payload = withResolution(partial);
        return NextResponse.json(credit.allowed ? payload
          : buildCadastruPreviewPayload(payload, credit.reason || "no_credit", { maskCadastralNumber: true }));
      }
    }
    failedUsageEventId = error?.usageEventId || null;
    externalUnavailable = ["service_unavailable", "external_cadastru_timeout", "external_cadastru_unreachable"].includes(error?.code);
    if (externalUnavailable && !skipCache && !apartmentNumber) {
      const savedParcel = await getCadastruRecordByAddress(lookupAddress, {
        structuredAddress, allowExpired: true, allowSavedParcelFallback: true,
      });
      if (savedParcel) return respondWithStored(savedParcel);
    }
    const details = {
      code: error?.code || error?.name || "external_cadastru_failed",
      status: error?.status || null,
      message: error?.message || String(error),
      fallback: LOCAL_CADASTRU_LOOKUP_ENABLED && Boolean(error?.fallbackEligible),
    };

    const confirmation = addressConfirmationResponse(error);
    if (confirmation) {
      await recordAddressSearch(null, "api", "no_data");
      return confirmation;
    }
    if (error?.code === "ambiguous_street" && error?.status === 422) {
      return NextResponse.json({ error: "ambiguous_street", suggestions: error.suggestions || [] }, { status: 422 });
    }
    if (error?.code === "external_cadastru_timeout") {
      const alternateRoadTypes = roadTypeSuggestions();
      if (alternateRoadTypes.length) {
        return NextResponse.json({ error: "service_unavailable",
          message: "Cadastral service is temporarily unavailable. Please try again later.",
          road_type_suggestions: alternateRoadTypes }, { status: 503 });
      }
    }
    if (!error?.fallbackEligible) {
      console.error("[cadastru/address] external cadastru API failed:", details);
      if (error?.status === 404 || error?.code === "not_found") {
        if (shouldTrackCadastruSearch) {
          await logCadastruSearchEvent(request, "address", { lookupId: getCadastruLookupTracking(body).lookupId, city, searchAddress: rawAddress, resultType: "no_data", lookupSource: "api" });
        }
        return NextResponse.json(
          {
            error: "not_found",
            ...(await noResultSuggestions()),
            message: "Could not find cadastral data for this address.",
          },
          { status: 404 }
        );
      }

      return NextResponse.json(
        {
          error: "upstream_failed",
          message: "Could not find cadastral data for this address.",
        },
        { status: error?.status === 400 ? 400 : 502 }
      );
    }

    // console.error("[cadastru/address] external cadastru API unavailable, using local backup:", details);
  }

  if (!LOCAL_CADASTRU_LOOKUP_ENABLED) {
    return NextResponse.json(
      { error: "service_unavailable", message: "Cadastral service is temporarily unavailable. Please try again later." },
      { status: 503 }
    );
  }

  try {
    const result = await findCadastralByAddress(lookupAddress);
    let payload = withResolution(result);
    payload = await persistCadastruAddressResult(payload, {
      requestAddress: rawAddress,
      resolvedAddress: lookupAddress,
      structuredAddress,
      lookupSource: "local",
      officialFetch: true,
    });
    payload = withResolution(payload);
    const evaluationToken = await recordAddressSearch(payload, "local", classifyAddressPayload(payload));
    const creditResponse = await consumeCadastruCredit(payload, "local", evaluationToken);
    await recoverSuggestion(payload, "local");
    if (creditResponse) return creditResponse;

    const response = NextResponse.json({ ...publicPayload(payload), cadastru_evaluation_token: evaluationToken, review_usage_id: reviewUsageId });
    response.headers.set("X-RateLimit-Remaining", String(remaining));
    return response;
  } catch (error) {
    if (["credit_authorization_failed", "learned_address_unverified"].includes(error?.code)) throw error;
    console.error("[cadastru/address] lookup failed:", {
      message: error?.message || String(error),
      address: rawAddress,
    });

    const confirmation = addressConfirmationResponse(error);
    if (confirmation) {
      await recordAddressSearch(null, "local", "no_data");
      return confirmation;
    }
    const isUnavailable = externalUnavailable || error?.code === "service_unavailable" ||
      error?.name === "TimeoutError" || error?.cause?.code === "UND_ERR_CONNECT_TIMEOUT";
    if (isUnavailable) {
      const alternateRoadTypes = roadTypeSuggestions();
      return NextResponse.json(
        { error: "service_unavailable", message: "Cadastral service is temporarily unavailable. Please try again later.",
          ...(alternateRoadTypes.length ? { road_type_suggestions: alternateRoadTypes } : {}) },
        { status: 503 }
      );
    }

    const isNotFound = error?.code === "not_found";
    if (isNotFound && shouldTrackCadastruSearch) {
      await logCadastruSearchEvent(request, "address", { lookupId: getCadastruLookupTracking(body).lookupId, city, searchAddress: rawAddress, resultType: "no_data", lookupSource: "local" });
    }

    return NextResponse.json(
      {
        error: isNotFound ? "not_found" : "upstream_failed",
        ...(isNotFound ? await noResultSuggestions() : {}),
        message: isNotFound ? "Could not find cadastral data for this address." : "Cadastral lookup failed.",
      },
      { status: isNotFound ? 404 : 502 }
    );
  }
}

export const POST = withStatisticsContext(withCadastruOutcome(withLearnedAddress(handlePost)));
