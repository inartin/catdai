import { mapGeometryContains } from "@/lib/cadastru-map";

const ROAD_HIT_LAYER = "cadastru-road-selection";
const NAMED_PLACES = new Set(["poi", "place", "park", "water_name", "waterway", "aerodrome_label"]);
export const EXPLORER_MAP_BOUNDS = [[26.45, 45.45], [30.3, 48.53]];

function houseNumber(feature) {
  return String(feature.properties.housenumber ?? "").trim();
}

function featureName(feature) {
  const name = feature.properties.name || feature.properties["name:ro"];
  return typeof name === "string" && name.trim().length <= 140 ? name.trim() : "";
}

export function addExplorerRoadHits(map) {
  const road = map.getStyle().layers.find(layer => layer["source-layer"] === "transportation_name");
  if (road) {
    // Names are stored on the vector road lines, including between text labels.
    map.addLayer({ id: ROAD_HIT_LAYER, source: road.source, "source-layer": "transportation_name",
      type: "line", minzoom: 13, paint: { "line-width": 10, "line-opacity": 0 } });
  }
}

export function explorerMapLayers(style) {
  const layers = style.layers ?? [];
  const labels = layers.filter(({ id }) => id === "vector-housenumber" || id === "vector-housenumber-copy");
  const houseNumbers = labels.find(layer => layer.source && layer["source-layer"]);
  return {
    buildings: layers.filter(({ id }) => id === "vector-building-top" || id === "vector-building"
      || id.startsWith("vector-building-parts-")).map(({ id }) => id),
    labels: labels.map(({ id }) => id),
    houseNumberSource: houseNumbers?.source,
    houseNumberSourceLayer: houseNumbers?.["source-layer"],
    streets: layers.filter(layer => layer["source-layer"] === "transportation_name").map(layer => layer.id),
    places: layers.filter(layer => layer.type === "symbol" && NAMED_PLACES.has(layer["source-layer"])).map(layer => layer.id),
  };
}

function buildingFootprint(map, point, coordinate, layers) {
  return layers.length ? map.queryRenderedFeatures(point, { layers }).map(feature => feature.geometry)
    .find(candidate => mapGeometryContains(candidate, coordinate)) : null;
}

export function explorerMapSelection(map, { point, lngLat }, { buildings, labels, places, streets, houseNumberSource, houseNumberSourceLayer }) {
  const coordinate = [lngLat.lng, lngLat.lat];
  const clickedLabels = labels.length ? map.queryRenderedFeatures(point, { layers: labels }) : [];
  const directLabel = clickedLabels.find(houseNumber);
  if (directLabel) {
    const [longitude, latitude] = directLabel.geometry.type === "Point" ? directLabel.geometry.coordinates : coordinate;
    const footprint = buildingFootprint(map, map.project([longitude, latitude]), [longitude, latitude], buildings);
    return { kind: "building", houseNumber: houseNumber(directLabel), longitude, latitude, ...(footprint ? { footprint } : {}) };
  }

  const placeHit = [[point.x - 4, point.y - 4], [point.x + 4, point.y + 4]];
  const place = places.length ? map.queryRenderedFeatures(placeHit, { layers: places }).find(featureName) : null;
  if (place) {
    const [longitude, latitude] = place.geometry.type === "Point" ? place.geometry.coordinates : coordinate;
    const footprint = buildingFootprint(map, map.project([longitude, latitude]), [longitude, latitude], buildings);
    return { kind: "place", name: featureName(place), longitude, latitude, ...(footprint ? { footprint } : {}) };
  }

  const geometry = buildingFootprint(map, point, coordinate, buildings);
  const position = { longitude: lngLat.lng, latitude: lngLat.lat };
  if (!geometry) {
    const street = streets.length ? map.queryRenderedFeatures(point, { layers: streets }).find(featureName) : null;
    return street ? { ...position, kind: "street", name: featureName(street) } : { ...position, kind: "location" };
  }
  const selection = { ...position, kind: "building", footprint: geometry };
  if (!labels.length) return selection;

  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  const bounds = [[Infinity, Infinity], [-Infinity, -Infinity]];
  for (const [outer] of polygons) {
    for (const [longitude, latitude] of outer) {
      const { x, y } = map.project([longitude, latitude]);
      bounds[0][0] = Math.min(bounds[0][0], x);
      bounds[0][1] = Math.min(bounds[0][1], y);
      bounds[1][0] = Math.max(bounds[1][0], x);
      bounds[1][1] = Math.max(bounds[1][1], y);
    }
  }

  // Symbol hit boxes can miss visible labels near the edge of a footprint.
  // Check the house-number points in the loaded vector tiles as well.
  const tileLabels = houseNumberSource
    ? map.querySourceFeatures(houseNumberSource, { sourceLayer: houseNumberSourceLayer }) : [];
  const insideLabels = new Map();
  for (const feature of [...tileLabels, ...map.queryRenderedFeatures(bounds, { layers: labels })]) {
    const number = houseNumber(feature);
    if (!number || feature.geometry.type !== "Point" || !mapGeometryContains(geometry, feature.geometry.coordinates)) continue;
    const [longitude, latitude] = feature.geometry.coordinates;
    const distance = Math.hypot(longitude - position.longitude, latitude - position.latitude);
    const previous = insideLabels.get(number);
    if (!previous || distance < previous.distance) insideLabels.set(number, { longitude, latitude, distance });
  }
  // Several labels can share one footprint. In that case let the server
  // resolve the click itself, or let the visitor select a specific label.
  if (insideLabels.size === 1) {
    const [number, { longitude, latitude }] = insideLabels.entries().next().value;
    selection.houseNumber = number;
    selection.labelPoint = { longitude, latitude };
  }
  return selection;
}
