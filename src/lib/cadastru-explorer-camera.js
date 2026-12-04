import { map as MAP_COLORS } from "../theme/runtime.mjs";
import { useEffect, useState } from "react";

export const CHISINAU_MAP_CENTER = [28.8355, 47.0255];
const DEFAULT_LOCALITY = { center: CHISINAU_MAP_CENTER };
const EMPTY_STREET = { type: "FeatureCollection", features: [] };
const STREET_SOURCE = "cadastru-selected-street";
const STREET_WAYS = "cadastru-selected-street-ways";
// Bump when cached map address responses must be replaced by a new format.
const MAP_ADDRESS_RESPONSE_VERSION = 3;

function useMapAddressResult(query, delay) {
  const requestUrl = query ? `/api/cadastru/map-address?${query}&v=${MAP_ADDRESS_RESPONSE_VERSION}` : null;
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!requestUrl) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(requestUrl, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12_000)]),
        });
        if (!response.ok) return;
        const data = await response.json();
        if (!controller.signal.aborted) setResult({ requestUrl, data });
      } catch { /* A map lookup failure does not block the address form. */ }
    }, delay);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [requestUrl, delay]);
  return result?.requestUrl === requestUrl ? result.data : null;
}

export function useExplorerCamera(address) {
  const { city, street, roadType, houseNumber } = address || {};
  const localityQuery = city && city !== "Chișinău" ? new URLSearchParams({ city }).toString() : null;
  const streetParams = city && street?.trim().length >= 2
    ? { city, street: street.trim(), ...(roadType ? { road_type: roadType } : {}) } : null;
  const streetQuery = streetParams ? new URLSearchParams(streetParams).toString() : null;
  const locality = useMapAddressResult(localityQuery, 0);
  const streetTarget = useMapAddressResult(streetQuery, 400);
  const houseQuery = streetTarget && houseNumber
    ? new URLSearchParams({ ...streetParams, house_number: houseNumber }).toString() : null;
  const house = useMapAddressResult(houseQuery, 400);
  return {
    locality: city === "Chișinău" ? DEFAULT_LOCALITY : locality,
    streetTarget,
    house,
  };
}

export function addExplorerStreetLayer(map) {
  map.addSource(STREET_SOURCE, { type: "geojson", data: EMPTY_STREET });
  const before = map.getStyle().layers.find(layer => layer["source-layer"] === "housenumber")?.id;
  const layout = { "line-cap": "round", "line-join": "round" };
  map.addLayer({ id: `${STREET_SOURCE}-edge`, type: "line", source: STREET_SOURCE, layout,
    paint: { "line-color": MAP_COLORS.outline, "line-width": 8, "line-opacity": 0.9 } }, before);
  map.addLayer({ id: STREET_SOURCE, type: "line", source: STREET_SOURCE, layout,
    paint: { "line-color": MAP_COLORS.marker, "line-width": 5 } }, before);
  const roads = map.getStyle().layers.find(layer => layer.type === "line" && layer["source-layer"] === "transportation");
  if (roads) {
    const wayLayer = { type: "line", source: roads.source, "source-layer": "transportation", layout,
      filter: ["in", ["get", "osm_id"], ["literal", []]] };
    map.addLayer({ ...wayLayer, id: `${STREET_WAYS}-edge`,
      paint: { "line-color": MAP_COLORS.outline, "line-width": 8, "line-opacity": 0.9 } }, before);
    map.addLayer({ ...wayLayer, id: STREET_WAYS,
      paint: { "line-color": MAP_COLORS.marker, "line-width": 5 } }, before);
  }
}

export function highlightExplorerStreet(map, street) {
  const geometry = street?.geometry;
  map.getSource(STREET_SOURCE)?.setData(geometry ? { type: "Feature", geometry, properties: {} } : EMPTY_STREET);
  if (map.getLayer(STREET_WAYS)) {
    const filter = ["in", ["get", "osm_id"], ["literal", street?.wayIds || []]];
    map.setFilter(`${STREET_WAYS}-edge`, filter);
    map.setFilter(STREET_WAYS, filter);
  }
}

export function focusExplorerMap(map, target, zoom) {
  let bounds = target.street?.bounds;
  const lines = target.street?.geometry?.coordinates;
  if (!bounds && lines?.length) {
    const southwest = [Infinity, Infinity];
    const northeast = [-Infinity, -Infinity];
    for (const line of lines) for (const [lon, lat] of line) {
      southwest[0] = Math.min(southwest[0], lon);
      southwest[1] = Math.min(southwest[1], lat);
      northeast[0] = Math.max(northeast[0], lon);
      northeast[1] = Math.max(northeast[1], lat);
    }
    bounds = [southwest, northeast];
  }
  if (bounds) {
    const options = { padding: 38, maxZoom: 17, duration: 650 };
    if (target.street?.wayIds?.length) {
      const camera = map.cameraForBounds(bounds, options);
      // Keep the view at the detail level where tiles include individual road IDs.
      if (camera && camera.zoom < 14) {
        map.flyTo({ ...camera, zoom: 14, duration: options.duration });
        return;
      }
    }
    map.fitBounds(bounds, options);
  } else if (target.center) {
    const center = map.getCenter();
    if (Math.abs(center.lng - target.center[0]) < 0.000001 && Math.abs(center.lat - target.center[1]) < 0.000001
      && Math.abs(map.getZoom() - zoom) < 0.01) return;
    map.flyTo({ center: target.center, zoom, duration: 650 });
  }
}
