import { parseStreetInput } from "./cadastru-street-input.js";
import { resolveStreet } from "./cadastru-streets/street-resolver.js";
import { resolveCadastruSupportedCity } from "./cadastru-supported-cities.js";
import { mapGeometryContains } from "./cadastru-map.js";
import { localityCandidates, normalizeLocality } from "./cadastru-streets/locality-catalogue.js";

const WEBMAP_URL = "https://map.md/api/companies/webmap/";
const HOUSE_NUMBER_PATTERN = /^\d{1,4}(?:[a-z]|\/(?:[a-z]|\d{1,4}[a-z]?)|-\d{1,4})?$/i;

export function resolveMapmdLocality(name, context) {
  const matches = localityCandidates(name);
  if (matches.length <= 1) return resolveCadastruSupportedCity(name);
  const area = ` ${normalizeLocality(context)} `;
  // A commune and district together are stronger evidence than a shared district.
  const ranked = matches.map(row => {
    const ancestors = row.ancestors.filter(ancestor =>
      [ancestor.ro, ancestor.ru].some(alias => alias && area.includes(` ${normalizeLocality(alias)} `)));
    return { city: row.city, matches: new Set(ancestors.map(ancestor => normalizeLocality(ancestor.ro))).size };
  }).sort((a, b) => b.matches - a.matches);
  const [best, next] = ranked;
  return best.matches > next.matches ? best.city : null;
}

export function resolveMapmdLocalityAtPoint(name, pointCity) {
  const context = normalizeLocality(name) === normalizeLocality(pointCity?.name) ? pointCity?.is_in : undefined;
  return resolveMapmdLocality(name, context);
}

export function normalizeMapHouseNumber(value) {
  const number = String(value ?? "").trim().replace(/\s*([/-])\s*/g, "$1").toUpperCase();
  return HOUSE_NUMBER_PATTERN.test(number) ? number : null;
}

export async function fetchMapmdAddress(endpoint, params, { timeout = 4000, revalidate } = {}) {
  const apiKey = process.env.MAPMD_API;
  if (!apiKey) throw new Error("map.md address service unavailable");
  const url = new URL(endpoint, WEBMAP_URL);
  url.search = new URLSearchParams(params).toString();
  const response = await fetch(url, {
    ...(revalidate ? { next: { revalidate } } : { cache: "no-store" }),
    redirect: "error",
    signal: AbortSignal.timeout(timeout),
    headers: { Authorization: `Basic ${Buffer.from(`${apiKey}:`).toString("base64")}` },
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("map.md address service unavailable");
  return response.json();
}

function coordinate(value) {
  if (typeof value === "number") return value;
  return typeof value === "string" && /^-?\d+(?:\.\d+)?$/.test(value) ? Number(value) : NaN;
}

function publicName(value) {
  if (typeof value !== "string") return "";
  const name = value.trim().replace(/\s+/g, " ");
  return name.length <= 140 ? name : "";
}

function nearbyBuildingAddress(building, { latitude, longitude, footprint, pointCity }, expectedNumber) {
  const point = building?.centroid ?? building?.point;
  const lat = coordinate(point?.lat);
  const lon = coordinate(point?.lon);
  const metresPerDegree = 111320;
  const distance = metresPerDegree * Math.hypot(lat - latitude,
    (lon - longitude) * Math.cos(latitude * Math.PI / 180));
  // A centroid inside the clicked footprint can identify a large building
  // even when a click on its edge is far from the centre.
  if (!Number.isFinite(distance) || (distance > (expectedNumber ? 18 : 4)
    && (!footprint || !mapGeometryContains(footprint, [lon, lat])))) return null;

  const house_number = normalizeMapHouseNumber(building.number);
  const city = resolveMapmdLocalityAtPoint(building.location, pointCity);
  const locality = city || publicName(building.location);
  const road = publicName(building.street_name);
  if (!house_number || (expectedNumber && house_number !== expectedNumber) || !locality || !road) return null;

  const { street, road_type } = parseStreetInput(road);
  const display = { label: `${road} ${house_number}, ${locality}` };
  if (!city || !street || !road_type) return display;
  const resolved = resolveStreet({ city, roadType: road_type, street, exactOnly: true });
  if (resolved.status === "ambiguous") return display;
  return {
    ...display,
    city, road_type, street: resolved.street, house_number,
  };
}

export async function resolveExplorerMapDetails({ kind, latitude, longitude, houseNumber, footprint }) {
  const expectedNumber = normalizeMapHouseNumber(houseNumber);
  if (!Number.isFinite(latitude) || Math.abs(latitude) > 90
    || !Number.isFinite(longitude) || Math.abs(longitude) > 180
    || (houseNumber != null && houseNumber !== "" && !expectedNumber)) return null;

  try {
    const data = await fetchMapmdAddress("near", { lat: latitude, lon: longitude }, { timeout: 2500 });
    // Live responses group results by kind. The API docs also describe a flat list.
    const results = type => Array.isArray(data) ? data.filter(item => item?.type === type) : [data?.[type]];
    const cities = results("city");
    const streets = results("street");
    const buildings = results("building");
    const city = cities.length === 1 ? cities[0] : null;
    const matches = new Map();
    if (kind === "building" || kind === "place") {
      for (const building of buildings) {
        const address = nearbyBuildingAddress(building, { latitude, longitude, footprint, pointCity: city }, expectedNumber);
        if (address) matches.set(address.label, address);
      }
    }
    const address = matches.size === 1 ? matches.values().next().value : null;
    const street = streets.length === 1 ? streets[0] : null;
    const cityName = resolveMapmdLocality(city?.name, city?.is_in) || publicName(city?.name);
    const nearbyStreet = publicName(street?.name);
    const streetPlace = street?.location || street?.parent_name;
    const streetLocality = resolveMapmdLocalityAtPoint(streetPlace, city) || publicName(streetPlace);
    const locality = address?.city || (!streetLocality || normalizeLocality(streetLocality) === normalizeLocality(cityName) ? cityName : "");
    return { address, location: locality || nearbyStreet ? { locality, nearbyStreet, streetLocality } : null };
  } catch {
    return null;
  }
}
