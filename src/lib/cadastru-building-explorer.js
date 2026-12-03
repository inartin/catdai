import { isApartmentNumber, normalizeApartmentNumber } from "@/lib/cadastru-apartment-number";
import { apartmentBuildingNumber } from "@/lib/cadastru-buildings";
import { cadastruLocationOriginKey } from "@/lib/cadastru-location-storage";
import { cadastruMapLocation, localBuildingFootprint, mapGeometryContains, validMapGeometry } from "@/lib/cadastru-map";
import { EXPLORER_MAP_BOUNDS } from "@/lib/cadastru-explorer-map";
import { isCadastruNonResidential } from "@/lib/cadastru-property-details";
import { parseStreetInput } from "@/lib/cadastru-street-input";
import { resolveCadastruSupportedCity } from "@/lib/cadastru-supported-cities";
import { normalizeMapHouseNumber, resolveExplorerMapDetails } from "@/lib/cadastru-explorer-mapmd";
import { supabaseAdmin } from "@/lib/supabase-admin";

const ROAD_LABELS = { strada: "str.", "str-la": "str-la", bulevard: "bd.", sos: "șos." };
const HOUSE_NUMBER = /^\d{1,4}(?:[A-Z]|\/(?:\d{1,4}|[A-Z])|-\d{1,4})?$/;
const MAP_SELECTIONS = new Set(["building", "street", "place", "location"]);
const DERIVED_SOURCES = new Set(["geodata_wms_derived", "geodata_wfs_building_derived", "geodata_wfs_parcel_derived"]);
const BUILDING_FIELDS = "cadastral_number,lookup_input,footprint:raw_payload->map_geometry,legacy_footprint:raw_payload->registry->map_geometry,total_floors:raw_payload->>total_floors,year:raw_payload->>construction_year";
const UNIT_FIELDS = "cadastral_number,shared_building_number,city,street,house_number,apartment_number,apartment_floor,full_address,source,payload_source:raw_payload->>source,unit_kind:apartment_data->>unit_kind,destination:apartment_data->>destination";
const BUILDING_LIMIT = 100;
const ADDRESS_BUILDING_LIMIT = 8;
const UNIT_PAGE_SIZE = 500;

function cleanText(value) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

function clickFootprint(geometry, latitude, longitude) {
  if (!validMapGeometry(geometry) || !mapGeometryContains(geometry, [longitude, latitude])) return null;
  const points = polygons(geometry).flat(2);
  return points.length <= 250 && points.every(([x, y]) => Math.hypot(x - longitude, y - latitude) <= 0.006)
    ? geometry : null;
}

export function parseExplorerPoint(input) {
  const { kind = "building", latitude, longitude, houseNumber, labelPoint, footprint, address: exactAddress } = input || {};
  const [[west, south], [east, north]] = EXPLORER_MAP_BOUNDS;
  if (!MAP_SELECTIONS.has(kind) || !Number.isFinite(latitude) || latitude < south || latitude > north
    || !Number.isFinite(longitude) || longitude < west || longitude > east) return null;
  const address = exactAddress == null ? null : addressInput(exactAddress);
  if (exactAddress != null && (kind !== "building" || !address)) return null;
  const house = kind === "building" ? address?.house_number || normalizeMapHouseNumber(houseNumber) : null;
  const nearbyLabel = house && Number.isFinite(labelPoint?.latitude) && Number.isFinite(labelPoint?.longitude)
    && Math.hypot(labelPoint.latitude - latitude, labelPoint.longitude - longitude) <= 0.002;
  const shape = (kind === "building" || kind === "place") ? clickFootprint(footprint, latitude, longitude) : null;
  return { kind, latitude, longitude, ...(house ? { houseNumber: house } : {}), ...(shape ? { footprint: shape } : {}),
    ...(address ? { address } : {}),
    ...(nearbyLabel ? { labelPoint: { latitude: labelPoint.latitude, longitude: labelPoint.longitude } } : {}) };
}

function addressInput(input) {
  const city = resolveCadastruSupportedCity(input?.city);
  const street = cleanText(input?.street);
  const houseNumber = normalizeMapHouseNumber(input?.house_number);
  if (!city || !Object.hasOwn(ROAD_LABELS, input.road_type) || !street || street.length > 80 || !houseNumber) return null;
  return { city, road_type: input.road_type, street, house_number: houseNumber };
}

function displayAddress(input) {
  return { ...input, label: `${ROAD_LABELS[input.road_type]} ${input.street} ${input.house_number}, ${input.city}`,
    searchable: HOUSE_NUMBER.test(input.house_number) };
}

function polygons(geometry) {
  return geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
}

function prepareBuilding(row) {
  const address = addressInput(row.lookup_input);
  if (!address) return null;
  const footprint = [row.footprint, row.legacy_footprint].find(validMapGeometry) || null;
  return { ...row, address, footprint };
}

async function readRows(query) {
  const { data, error } = await query.abortSignal(AbortSignal.timeout(4500));
  if (error) throw new Error("Building explorer storage unavailable");
  return data || [];
}

async function nearbyBuildings(point) {
  // Moldova's WGS84 coordinates have positive, two-digit integer parts, so
  // the PostgREST text comparisons form a latitude/longitude window.
  const latitude = "raw_payload->map_location->>latitude";
  const longitude = "raw_payload->map_location->>longitude";
  const offset = 0.005;
  const rows = await readRows(supabaseAdmin.from("cadastru_buildings").select(BUILDING_FIELDS)
    .gte(latitude, (point.latitude - offset).toFixed(6)).lte(latitude, (point.latitude + offset).toFixed(6))
    .gte(longitude, (point.longitude - offset).toFixed(6)).lte(longitude, (point.longitude + offset).toFixed(6))
    .order("cadastral_number").limit(BUILDING_LIMIT + 1));
  if (rows.length > BUILDING_LIMIT) return [];
  return rows.map(prepareBuilding).filter(building => building?.footprint
    && (!point.houseNumber || point.houseNumber === building.address.house_number)
    && mapGeometryContains(building.footprint, [point.longitude, point.latitude]));
}

async function addressBuildingNumbers(address) {
  const links = await readRows(supabaseAdmin.from("cadastru_building_addresses").select("building_number")
    .eq("origin_key", cadastruLocationOriginKey(address)).limit(ADDRESS_BUILDING_LIMIT + 1));
  return links.length <= ADDRESS_BUILDING_LIMIT ? links.map(link => link.building_number) : null;
}

async function addressBuildings(numbers, point) {
  if (!numbers?.length) return [];
  const rows = await readRows(supabaseAdmin.from("cadastru_buildings").select(BUILDING_FIELDS)
    .in("cadastral_number", numbers).order("cadastral_number"));
  // A street address can cover several buildings. A footprint that excludes
  // the click cannot identify the selected construction.
  return rows.map(prepareBuilding).filter(building => building
    && (!point || !building.footprint || mapGeometryContains(building.footprint, [point.longitude, point.latitude])));
}

function verifiedUnit(row) {
  return apartmentBuildingNumber(row.cadastral_number) === row.shared_building_number
    && !DERIVED_SOURCES.has(row.source) && !DERIVED_SOURCES.has(row.payload_source)
    && !isCadastruNonResidential(row);
}

async function buildingUnits(number) {
  const units = [];
  for (let offset = 0; ; offset += UNIT_PAGE_SIZE) {
    const page = await readRows(supabaseAdmin.from("cadastru_records").select(UNIT_FIELDS)
      .eq("shared_building_number", number).not("apartment_number", "is", null)
      .order("id").range(offset, offset + UNIT_PAGE_SIZE - 1));
    units.push(...page.filter(verifiedUnit));
    if (page.length < UNIT_PAGE_SIZE) return units;
  }
}

function unitSearchAddress(row, buildingCity) {
  const number = normalizeApartmentNumber(row.apartment_number);
  if (!isApartmentNumber(number)) return null;
  const street = parseStreetInput(row.street);
  const address = addressInput({ ...row, street: street.street, road_type: street.road_type });
  return address && (!buildingCity || address.city === buildingCity) && HOUSE_NUMBER.test(address.house_number)
    ? { ...address, apartment_number: number } : null;
}

function lookupKey(address) {
  const { apartment_number, ...building } = address;
  return `${cadastruLocationOriginKey(building)}:${normalizeApartmentNumber(apartment_number)}`;
}

export function explorerFloors(rows, comparableRows = rows, buildingCity) {
  const counts = new Map();
  for (const row of comparableRows || []) {
    const searchAddress = unitSearchAddress(row, buildingCity);
    if (searchAddress) {
      const key = lookupKey(searchAddress);
      counts.set(key, (counts.get(key) || 0) + 1);
    }
  }
  const preview = rows.flatMap(row => {
    const number = cleanText(row.apartment_number);
    const address = cleanText(row.full_address);
    if (!address || address.length > 240 || (!isApartmentNumber(number) && !/^\d[0-9a-z/-]{0,9}$/i.test(number))) return [];
    const searchAddress = unitSearchAddress(row, buildingCity);
    const searchable = searchAddress && counts.get(lookupKey(searchAddress)) === 1;
    return [{ number, address, searchAddress: searchable ? searchAddress : null, floor: row.apartment_floor }];
  });

  const floors = new Map();
  const seen = new Set();
  for (const { number, address, searchAddress, floor } of preview) {
    const floorNumber = Number.isInteger(floor) ? floor : null;
    const identity = JSON.stringify([floorNumber, number, address.toLowerCase()]);
    if (seen.has(identity)) continue;
    seen.add(identity);
    if (!floors.has(floorNumber)) floors.set(floorNumber, []);
    floors.get(floorNumber).push({ number, address, searchAddress });
  }
  return [...floors.entries()]
    .sort(([a], [b]) => (a ?? Infinity) - (b ?? Infinity))
    .map(([number, apartments]) => ({
      number, apartments: apartments.sort((a, b) => a.number.localeCompare(b.number, "ro", { numeric: true })),
    }));
}

function positiveInteger(value, maximum) {
  const integer = Number(value);
  return Number.isInteger(integer) && integer > 0 && integer <= maximum ? integer : null;
}

function buildingPreview(row, units, comparableUnits) {
  return {
    address: displayAddress(row.address),
    footprint: localBuildingFootprint(row.footprint),
    totalFloors: positiveInteger(row.total_floors, 100),
    constructionYear: positiveInteger(row.year, 2100),
    floors: explorerFloors(units, comparableUnits, row.address.city),
  };
}

async function buildingPreviews(buildings, knownLinks = new Map()) {
  const addresses = new Map(buildings.map(row => [cadastruLocationOriginKey(row.address), row.address]));
  // Selected blocks are already verified. Read their units while checking
  // which sibling blocks must be compared for ambiguous apartment numbers.
  const [addressLinks, selectedUnits] = await Promise.all([
    Promise.all([...addresses].map(async ([key, address]) => [
      key, knownLinks.has(key) ? knownLinks.get(key) : await addressBuildingNumbers(address),
    ])),
    Promise.all(buildings.map(async row => [row.cadastral_number, await buildingUnits(row.cadastral_number)])),
  ]);
  const links = new Map(addressLinks);
  const units = new Map(selectedUnits);
  const siblings = new Set();
  for (const related of links.values()) {
    for (const number of related || []) if (!units.has(number)) siblings.add(number);
  }
  await Promise.all([...siblings].map(async number => units.set(number, await buildingUnits(number))));

  return buildings.map(row => {
    const related = links.get(cadastruLocationOriginKey(row.address));
    const comparable = related && [...new Set([row.cadastral_number, ...related])].flatMap(number => units.get(number));
    return buildingPreview(row, units.get(row.cadastral_number), comparable);
  });
}

export async function lookupExplorerBuilding(point) {
  if (point.address) {
    const originKey = cadastruLocationOriginKey(point.address);
    const links = await addressBuildingNumbers(point.address);
    const stored = await addressBuildings(links);
    const matches = stored.length || links === null ? stored : (await nearbyBuildings(point))
      .filter(building => cadastruLocationOriginKey(building.address) === originKey);
    const previews = await buildingPreviews(matches, new Map([[originKey, links]]));
    return {
      address: displayAddress(point.address),
      buildings: previews.map((preview, index) => ({
        ...preview, center: cadastruMapLocation({ map_geometry: matches[index].footprint }),
      })),
    };
  }

  const browseApartments = point.kind === "building";
  const nearby = browseApartments ? await nearbyBuildings(point) : [];
  if (nearby.length) return { buildings: await buildingPreviews(nearby), address: null };

  const details = await resolveExplorerMapDetails({ ...point, ...point.labelPoint });
  const mapAddress = addressInput(details?.address);
  const address = mapAddress ? displayAddress(mapAddress) : details?.address || null;
  const location = details?.location || null;
  if (!browseApartments || !mapAddress) return { buildings: [], address, location };
  const links = await addressBuildingNumbers(mapAddress);
  const stored = await addressBuildings(links, point);
  return {
    buildings: await buildingPreviews(stored, new Map([[cadastruLocationOriginKey(mapAddress), links]])),
    address,
    location,
  };
}
