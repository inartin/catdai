import { CONSTRUCTION_CADASTRAL_RE } from "./validation.js";

export function cadastruMapFeatures(cadastral, { includeConstructionLabels = false } = {}) {
  const features = [];
  const seen = new Map();
  const add = (property, kind, fallbackNumber) => {
    const geometry = property?.map_geometry;
    if (!validMapGeometry(geometry)) return;
    // Keep the final dot and two digits of the construction number.
    const number = String(property.cadastral_number || fallbackNumber || "");
    const label = includeConstructionLabels && kind === "building" && CONSTRUCTION_CADASTRAL_RE.test(number)
      ? number.slice(-3) : undefined;
    const key = JSON.stringify(geometry);
    const existing = seen.get(key);
    if (existing) {
      if (label && existing.properties.kind === "building") existing.properties.label ??= label;
      return;
    }
    const feature = { type: "Feature", properties: label ? { kind, label } : { kind }, geometry };
    seen.set(key, feature);
    features.push(feature);
  };
  for (const property of Array.isArray(cadastral?.lands) ? cadastral.lands : []) add(property, "land");
  for (const property of Array.isArray(cadastral?.buildings) ? cadastral.buildings : []) add(property, "building");
  add(cadastral?.building, "building", includeConstructionLabels ? mapBuildingNumber(cadastral) : null);
  // Number records can repeat a building footprint at the top level.
  add(cadastral, "land");
  return { type: "FeatureCollection", features };
}

export function validMapGeometry(geometry) {
  const polygons = geometry?.type === "Polygon" ? [geometry.coordinates]
    : geometry?.type === "MultiPolygon" ? geometry.coordinates : null;
  if (!Array.isArray(polygons) || !polygons.length) return false;
  let points = 0;
  return polygons.every((polygon) => Array.isArray(polygon) && polygon.length > 0 && polygon.every((ring) => {
    if (!Array.isArray(ring) || ring.length < 4 || (points += ring.length) > 20_000) return false;
    if (!ring.every((point) => Array.isArray(point) && point.length >= 2
      && Number.isFinite(point[0]) && Math.abs(point[0]) <= 180
      && Number.isFinite(point[1]) && Math.abs(point[1]) <= 90)) return false;
    return ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1];
  }));
}

export function localBuildingFootprint(geometry) {
  if (!geometry) return null;
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  const [originX, originY] = polygons[0][0][0];
  const metresX = 111_195 * Math.cos(originY * Math.PI / 180);
  const shape = polygons.map(polygon => polygon.map(ring => ring.map(([x, y]) => [
    Math.round((x - originX) * metresX * 100) / 100,
    Math.round((y - originY) * 111_195 * 100) / 100,
  ])));
  return { type: geometry.type, coordinates: geometry.type === "Polygon" ? shape[0] : shape };
}

function mapBuildingNumber(cadastral) {
  return cadastral?.building_cadastral_number
    || String(cadastral?.cadastral_number ?? "").match(/^(\d{7}\.\d{1,4}\.\d{2})(?:\.\d{3,4})?$/)?.[1];
}

export function cadastruMapBuildingSketch(cadastral, { allowFootprintSketch = false } = {}) {
  const buildings = Array.isArray(cadastral?.buildings) ? cadastral.buildings : [];
  const number = mapBuildingNumber(cadastral);
  const listedBuilding = number ? buildings.find(property => property?.cadastral_number === number)
    : buildings.length === 1 ? buildings[0] : null;
  const building = cadastral?.building;
  const geometry = [building?.map_geometry, listedBuilding?.map_geometry].find(validMapGeometry);
  const totalFloors = [building?.total_floors, listedBuilding?.total_floors, cadastral?.form_fields?.total_floors]
    .map(Number).find(count => Number.isInteger(count) && count > 0 && count <= 100);
  if (!geometry || !totalFloors) {
    if (!allowFootprintSketch) return null;

    const polygons = cadastruMapFeatures(cadastral).features
      .filter(({ properties }) => properties.kind === "building")
      .flatMap(({ geometry }) => geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates);
    if (!polygons.length) return null;
    const footprints = { type: "MultiPolygon", coordinates: polygons };
    return {
      footprint: localBuildingFootprint(footprints),
      mapTarget: { footprint: footprints },
      floorNumbers: [],
      initialFloor: null,
    };
  }

  const floorValue = String(cadastral?.apartment?.floor ?? "").trim();
  const apartmentFloor = floorValue ? Number(floorValue) : null;
  const firstFloor = apartmentFloor === 0 ? 0 : 1;
  const floorNumbers = Array.from({ length: totalFloors }, (_, index) => index + firstFloor);
  return {
    footprint: localBuildingFootprint(geometry),
    mapTarget: { footprint: geometry },
    floorNumbers,
    initialFloor: floorNumbers.includes(apartmentFloor) ? apartmentFloor : null,
  };
}

function ringContains(ring, [longitude, latitude]) {
  let inside = false;
  for (let i = 1; i < ring.length; i++) {
    const [ax, ay] = ring[i - 1];
    const [bx, by] = ring[i];
    if ((ay > latitude) !== (by > latitude)
      && longitude < ax + (bx - ax) * (latitude - ay) / (by - ay)) inside = !inside;
  }
  return inside;
}

export function mapGeometryContains(geometry, point) {
  const polygons = geometry?.type === "Polygon" ? [geometry.coordinates]
    : geometry?.type === "MultiPolygon" ? geometry.coordinates : [];
  return polygons.some(([outer, ...holes]) => ringContains(outer, point)
    && !holes.some(hole => ringContains(hole, point)));
}

export function cadastruMapLocation(cadastral) {
  const location = [cadastral?.map_location, cadastral?.building?.map_location, cadastral?.apartment?.map_location,
    ...(Array.isArray(cadastral?.buildings) ? cadastral.buildings : []).map((item) => item?.map_location),
    ...(Array.isArray(cadastral?.lands) ? cadastral.lands : []).map((item) => item?.map_location),
  ].find((point) => Number.isFinite(point?.latitude) && Math.abs(point.latitude) <= 90
    && Number.isFinite(point?.longitude) && Math.abs(point.longitude) <= 180);
  if (location) return location;
  let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
  for (const feature of cadastruMapFeatures(cadastral).features) {
    const polygons = feature.geometry.type === "Polygon" ? [feature.geometry.coordinates] : feature.geometry.coordinates;
    for (const polygon of polygons) for (const ring of polygon) for (const [lon, lat] of ring) {
      minLon = Math.min(minLon, lon); maxLon = Math.max(maxLon, lon);
      minLat = Math.min(minLat, lat); maxLat = Math.max(maxLat, lat);
    }
  }
  return Number.isFinite(minLon) ? { longitude: (minLon + maxLon) / 2, latitude: (minLat + maxLat) / 2 } : null;
}

const MAP_DATA_FIELDS = new Set(["maplocation", "mapgeometry", "latitude", "longitude", "lat", "lon", "lng",
  "x", "y", "coordinates", "geometry", "geojson", "bbox", "bounds", "boundingbox", "center", "centroid", "point", "wkt",
  "tiles", "tileurl", "tilejson", "mapurl", "maplink", "externalmapurl", "styleurl"]);

// Apply at the response boundary, including cache hits. Saved data stays complete.
export function redactCadastruMapData(value) {
  if (Array.isArray(value)) return value.map(redactCadastruMapData);
  if (!value || typeof value !== "object") {
    if (typeof value === "string" && /^(?:https?:\/\/|geo:)/i.test(value)) {
      if (/^geo:/i.test(value) || /(?:[?&](?:lat|lon|lng|ll|center|bbox|coordinates|x|y)=|[?&]q=-?\d|\/@-?\d|\/api\/tiles\/|\/vt\/|\/\d+\/\d+\/\d+\.(?:pbf|png|jpe?g|webp))/i.test(value)) return null;
    }
    return value;
  }
  return Object.fromEntries(Object.entries(value)
    .filter(([key, item]) => !MAP_DATA_FIELDS.has(key.replace(/[_-]/g, "").toLowerCase())
      && !(key === "location" && Array.isArray(item)))
    .map(([key, item]) => [key, redactCadastruMapData(item)]));
}
