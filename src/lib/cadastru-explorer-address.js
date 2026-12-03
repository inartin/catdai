import { fetchMapmdAddress, normalizeMapHouseNumber, resolveMapmdLocality, resolveMapmdLocalityAtPoint } from "@/lib/cadastru-explorer-mapmd";
import { parseStreetInput } from "@/lib/cadastru-street-input";
import { resolveCadastruSupportedCity } from "@/lib/cadastru-supported-cities";
import { localityCandidates, localitySearchContext, localitySearchName, normalizeLocality } from "@/lib/cadastru-streets/locality-catalogue";
import { normalizeStreetName, resolveStreet } from "@/lib/cadastru-streets/street-resolver";

const ROAD_TYPES = ["strada", "str-la", "bulevard", "sos"];
const REVALIDATE = 24 * 60 * 60;

export function mapAddressInput(params) {
  const city = resolveCadastruSupportedCity(params.get("city"));
  const rawStreet = params.get("street")?.trim() || "";
  const number = params.get("house_number");
  const type = params.get("road_type");
  const { street, road_type: marker } = parseStreetInput(rawStreet);
  const roadType = marker || type;
  const houseNumber = normalizeMapHouseNumber(number);
  if (!city || rawStreet.length > 80 || (rawStreet && street.length < 2)
    || (type && marker && type !== marker) || (roadType && !ROAD_TYPES.includes(roadType))
    || (number && (!street || !houseNumber))) return null;
  return { city, street, roadType, houseNumber };
}

function mapCoordinate(value) {
  if (typeof value === "number") return value;
  return typeof value === "string" && /^-?\d+(?:\.\d+)?$/.test(value) ? Number(value) : NaN;
}

function mapPoint(value) {
  const longitude = mapCoordinate(value?.lon);
  const latitude = mapCoordinate(value?.lat);
  return Number.isFinite(longitude) && Math.abs(longitude) <= 180 && Number.isFinite(latitude) && Math.abs(latitude) <= 90
    ? [longitude, latitude] : null;
}

function mapmd(endpoint, params) {
  return fetchMapmdAddress(endpoint, params, { revalidate: REVALIDATE });
}

function singleLocalityCenter(locations) {
  const centers = new Map(locations.map(location => [location.center.join(","), location.center]));
  return centers.size === 1 ? { center: centers.values().next().value } : null;
}

async function localityFocus(city) {
  const name = localitySearchName(city);
  const locations = await mapmd("list_cities", { q: name });
  const matches = Array.isArray(locations) ? locations.flatMap(row => {
    if (row?.type !== "city" || typeof row.name !== "string" || resolveMapmdLocality(row.name, row.is_in) !== city) return [];
    const center = mapPoint(row.centroid);
    return center ? [{ name: row.name.trim(), area: normalizeLocality(row.is_in), center }] : [];
  }) : [];
  const unambiguous = singleLocalityCenter(matches);
  if (unambiguous) return unambiguous;

  // Map.md can list the same locality under multiple spellings. Scope the
  // matches to the selected CUATM locality before using its exact spelling.
  const exact = matches.filter(row => row.name.localeCompare(name, "ro", { sensitivity: "accent" }) === 0);
  const candidates = exact.length ? exact : matches;
  const areas = localitySearchContext(city).split(",").map(normalizeLocality).filter(Boolean);
  return singleLocalityCenter(candidates) || singleLocalityCenter(candidates.filter(row => areas.includes(row.area)));
}

async function findStreet({ city, roadType, street }) {
  const types = roadType ? [roadType] : ROAD_TYPES;
  const expected = new Map();
  const canonical = [];
  for (const type of types) {
    const match = resolveStreet({ city, roadType: type, street, exactOnly: true, includeAliases: true });
    if (match.status === "ambiguous") return null;
    if (match.status === "exact") canonical.push(match.street);
    expected.set(type, new Set([street, match.street, ...(match.aliases || [])].map(normalizeStreetName)));
  }
  if (canonical.length > 1) return null;
  const queries = [...new Set([...canonical, street])];
  for (const query of queries) {
    const rows = await mapmd("search_street", { location: localitySearchName(city), q: query });
    const selections = new Map();
    for (const row of Array.isArray(rows) ? rows : []) {
      if (row?.type !== "street" || typeof row.name !== "string") continue;
      const parsed = parseStreetInput(row.name);
      const id = String(row.id ?? "");
      if (!/^\d{1,18}$/.test(id) || !expected.get(parsed.road_type)?.has(normalizeStreetName(parsed.street))) continue;
      const locality = resolveMapmdLocality(row.parent_name, row.is_in);
      const center = mapPoint(row.centroid);
      if (locality ? locality !== city : !center || !localityCandidates(row.parent_name).some(candidate => candidate.city === city)) continue;
      selections.set(id, { id, name: row.name, ...parsed, center, locality, parentName: row.parent_name });
    }
    const candidates = [...selections.values()];
    // Street search can omit the district for same-name settlements.
    if (candidates.filter(candidate => !candidate.locality).length > 4) return null;
    const verified = (await Promise.all(candidates.map(async candidate => {
      if (candidate.locality) return candidate;
      const [lon, lat] = candidate.center;
      const nearby = await mapmd("near", { lat, lon });
      return resolveMapmdLocalityAtPoint(candidate.parentName, nearby?.city) === city ? candidate : null;
    }))).filter(Boolean);
    if (verified.length > 1) return null;
    if (verified.length === 1) return verified[0];
  }
  return null;
}

function distanceMetres([ax, ay], [bx, by]) {
  const rad = Math.PI / 180;
  const h = Math.sin((by - ay) * rad / 2) ** 2
    + Math.cos(ay * rad) * Math.cos(by * rad) * Math.sin((bx - ax) * rad / 2) ** 2;
  return 12_742_000 * Math.asin(Math.sqrt(Math.min(1, h)));
}

export function mappedStreetLines(geom, osmIds = []) {
  if (!Array.isArray(geom) || !geom.length || geom.length > 200) return null;
  const coordinates = [];
  const measured = new Set();
  let points = 0;
  let length = 0;
  let unordered = false;
  for (const line of geom) {
    if (!Array.isArray(line) || line.length < 2 || (points += line.length) > 10_000) return null;
    const path = line.map(mapPoint);
    if (path.some(point => !point)) return null;
    coordinates.push(path);
    const vertices = path.map(point => point.join(",")).filter((key, index, keys) => key !== keys[index - 1]);
    // A closed path may repeat its first point at the end. Repeated interior
    // vertices can come from map.md returning a shuffled list of street points.
    if (vertices.length > 2 && vertices[0] === vertices.at(-1)) vertices.pop();
    if (new Set(vertices).size !== vertices.length) unordered = true;
    for (let index = 1; index < path.length; index++) {
      const start = path[index - 1];
      const end = path[index];
      const segment = [start.join(","), end.join(",")].sort().join("|");
      if (measured.has(segment)) continue;
      measured.add(segment);
      length += distanceMetres(start, end);
    }
  }
  if (unordered) {
    const wayIds = Array.isArray(osmIds) && osmIds.length <= 200
      ? [...new Set(osmIds.map(Number).filter(id => Number.isSafeInteger(id) && id > 0))]
      : [];
    const southwest = [Infinity, Infinity];
    const northeast = [-Infinity, -Infinity];
    for (const path of coordinates) for (const [lon, lat] of path) {
      southwest[0] = Math.min(southwest[0], lon);
      southwest[1] = Math.min(southwest[1], lat);
      northeast[0] = Math.max(northeast[0], lon);
      northeast[1] = Math.max(northeast[1], lat);
    }
    return { wayIds, bounds: [southwest, northeast] };
  }
  return length > 0 ? { geometry: { type: "MultiLineString", coordinates }, lengthMetres: Math.round(length) } : null;
}

function sameStreet(name, street) {
  const parsed = parseStreetInput(name);
  return parsed.road_type === street.road_type && normalizeStreetName(parsed.street) === normalizeStreetName(street.street);
}

function matchesVerifiedStreetLocality(name, context, street, city) {
  const locality = resolveMapmdLocality(name, context);
  // The caller also requires the exact ID of the district-verified street.
  return locality ? locality === city : normalizeLocality(name) === normalizeLocality(street.parentName);
}

export async function addressMapFocus(input) {
  if (!input.street) return localityFocus(input.city);
  const street = await findStreet(input);
  if (!street) return null;
  const location = localitySearchName(input.city);
  if (input.houseNumber) {
    const house = await mapmd("get_street", { id: street.id, location, q: street.street, number: input.houseNumber });
    const center = house?.type === "building" && String(house.street_id) === street.id
      && normalizeMapHouseNumber(house.number) === input.houseNumber
      && matchesVerifiedStreetLocality(house.location, house.location_order, street, input.city)
      && sameStreet(house.street_name, street) && (mapPoint(house.point) || mapPoint(house.centroid));
    if (!center) return null;
    const match = resolveStreet({ city: input.city, roadType: street.road_type, street: input.street, exactOnly: true });
    return { center, address: {
      city: input.city, road_type: street.road_type, street: match.status === "exact" ? match.street : street.street,
      house_number: input.houseNumber,
    } };
  }

  const detail = await mapmd("get_street", { id: street.id, location });
  const exact = detail && String(detail.street_id) === street.id && matchesVerifiedStreetLocality(detail.location, detail.is_in, street, input.city)
    && sameStreet(detail.name, street);
  const lines = exact ? mappedStreetLines(detail.geom, detail.osm_id) : null;
  const center = (exact && mapPoint(detail.centroid)) || street.center;
  return lines || center ? { center, street: { label: street.name, ...lines } } : null;
}
