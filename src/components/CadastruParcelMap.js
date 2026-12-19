"use client";

import { map as MAP_COLORS } from "../theme/runtime.mjs";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "maplibre-gl/dist/maplibre-gl.css";
import { useTranslation } from "@/context/LanguageContext";
import { cadastruMapBuildingSketch, cadastruMapFeatures } from "@/lib/cadastru-map";

const BOUNDARY_COLORS = { land: MAP_COLORS.land, building: MAP_COLORS.building };
const BOUNDARY_WIDTH = 3;

const BuildingSketch = dynamic(() => import("./CadastruBuildingSketch").catch(() =>
  function UnavailableSketch({ unavailableLabel }) {
    return <p className="text-sm text-gray-600">{unavailableLabel}</p>;
  }), { ssr: false });

export default function CadastruParcelMap({ location, cadastral, fallbackUrl, fallback, footprintSketchLabel, showConstructionLabels = true,
  mapData, heightClassName = "h-[410px] sm:h-[490px]" }) {
  const { t, lang } = useTranslation();
  const container = useRef(null);
  const modelInteractionRef = useRef(null);
  const [failed, setFailed] = useState(false);
  const [readyMap, setReadyMap] = useState(null);
  const [style, setStyle] = useState("satelite");
  const [show3D, setShow3D] = useState(false);
  const [selectedFloor, setSelectedFloor] = useState(null);
  const allowFootprintSketch = Boolean(footprintSketchLabel);
  const sketch = useMemo(() => mapData ? mapData.sketch : cadastruMapBuildingSketch(cadastral, { allowFootprintSketch }),
    [mapData, cadastral, allowFootprintSketch]);
  const formatFloorLabel = useCallback((number) => t("cadastru.explorer.floor", { number }), [t]);
  const mode = show3D && sketch ? "3d" : style;
  const modes = [["satelite", t("cadastru.mapSatellite")], ["map", t("cadastru.mapStreet")]];
  if (sketch && !failed) modes.push(["3d", "3D"]);
  const geometry = JSON.stringify(mapData?.features ?? cadastruMapFeatures(cadastral, { includeConstructionLabels: showConstructionLabels }));
  const latitude = location.latitude;
  const longitude = location.longitude;
  const hasBoundaries = JSON.parse(geometry).features.length > 0;

  useEffect(() => {
    let disposed = false;
    let map;
    setFailed(false);
    setReadyMap(null);
    setStyle("satelite");
    setShow3D(false);
    const features = JSON.parse(geometry);
    import("maplibre-gl").then((gl) => {
      if (disposed || !container.current) return;
      gl.setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).toString());
      map = new gl.Map({
        container: container.current,
        style: "/api/cadastru/map/styles/satelite/style.json",
        center: [longitude, latitude], zoom: 17.5, maxZoom: 21,
        // Split-tile caches can retain satellite-only layers across a style
        // switch. Keep complete source tiles so street buildings render at once.
        zoomLevelsToOverscale: undefined,
        dragRotate: false, pitchWithRotate: false,
        attributionControl: { compact: true, customAttribution: '<a href="https://map.md/" target="_blank" rel="noopener noreferrer">© map.md</a>' },
      });
      // MapLibre opens compact credits initially; keep its native click toggle.
      const attribution = map.getContainer().querySelector(".maplibregl-ctrl-attrib");
      attribution?.classList.remove("maplibregl-compact-show");
      attribution?.removeAttribute("open");
      map.addControl(new gl.NavigationControl({ showCompass: false }), "top-right");
      new gl.Marker({ color: MAP_COLORS.marker }).setLngLat([longitude, latitude]).addTo(map);
      map.on("click", ({ point }) => { modelInteractionRef.current?.pickFloor(point); });
      let fitted = false;
      map.on("style.load", () => {
        if (disposed) return;
        setReadyMap(map);
        if (!features.features.length) return;
        map.addSource("cadastru-properties", { type: "geojson", data: features });
        const color = ["match", ["get", "kind"], "building", BOUNDARY_COLORS.building, BOUNDARY_COLORS.land];
        map.addLayer({ id: "cadastru-fill", type: "fill", source: "cadastru-properties",
          paint: { "fill-color": color, "fill-opacity": 0.15 } });
        map.addLayer({ id: "cadastru-outline", type: "line", source: "cadastru-properties",
          paint: { "line-color": color, "line-width": BOUNDARY_WIDTH } });
          map.addLayer({ id: "cadastru-construction-labels", type: "symbol", source: "cadastru-properties",
            filter: ["has", "label"],
            layout: { "text-field": ["get", "label"], "text-font": ["Open Sans Regular"], "text-size": 14 },
            paint: { "text-color": "#fff", "text-halo-color": "#17231f", "text-halo-width": 1.5 } });
        if (!fitted) {
          const bounds = new gl.LngLatBounds();
          for (const feature of features.features) {
            const polygons = feature.geometry.type === "Polygon" ? [feature.geometry.coordinates] : feature.geometry.coordinates;
            for (const polygon of polygons) for (const ring of polygon) for (const point of ring) bounds.extend(point.slice(0, 2));
          }
          const camera = map.cameraForBounds(bounds, { padding: 48, maxZoom: 18 });
          if (camera) map.jumpTo({ ...camera, zoom: camera.zoom - 0.5 });
          fitted = true;
        }
      });
      map.on("error", (event) => {
        // A failed style cannot render the map. Individual tile failures should
        // retain the usable map rather than hide it during a transient outage.
        if (!disposed && (!map.style || event.error?.url?.includes("/style.json"))) setFailed(true);
      });
    }).catch((error) => { if (!disposed) { console.warn("Map initialization diagnostic:", error.message); setFailed(true); } });
    return () => { disposed = true; map?.remove(); };
  }, [latitude, longitude, geometry, lang]);

  const changeMode = (nextMode) => {
    if (!readyMap || nextMode === mode) return;
    if (nextMode === "3d") {
      readyMap.dragRotate.enable();
      setSelectedFloor(sketch.initialFloor);
      setShow3D(true);
      return;
    }
    if (show3D) {
      modelInteractionRef.current?.restoreView();
      readyMap.dragRotate.disable();
      setShow3D(false);
    }
    if (nextMode === style) return;
    setStyle(nextMode);
    setReadyMap(null);
    readyMap.setStyle(`/api/cadastru/map/styles/${nextMode}/style.json`);
  };

  if (failed && fallback) return fallback;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-100 px-4 py-2 text-xs sm:px-6">
        <div className="inline-flex gap-1" aria-label={t("cadastru.mapStyle")}>
          {modes.map(([value, label]) => (
            <button key={value} type="button" disabled={!readyMap || failed} aria-pressed={mode === value}
              onClick={() => changeMode(value)}
              className={`cursor-pointer rounded-lg px-3 py-1.5 font-semibold disabled:cursor-default ${mode === value ? "bg-emerald-700 text-white" : "bg-emerald-50 text-emerald-800 hover:bg-emerald-100"}`}>
              {label}
            </button>
          ))}
        </div>
        {hasBoundaries && !failed && (
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-gray-600">
            {Object.entries(BOUNDARY_COLORS).map(([kind, color]) => (
              <span key={kind} className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="w-4 shrink-0" style={{ backgroundColor: color, height: BOUNDARY_WIDTH }} />
                {t(`cadastru.mapBoundary.${kind}`)}
              </span>
            ))}
          </div>
        )}
      </div>
      <div className={`relative w-full ${heightClassName}`}>
        <div ref={container} role="region" aria-label={t("cadastru.mapTitle")} className={`h-full w-full ${failed ? "hidden" : ""}`} />
        {failed && <iframe src={fallbackUrl} title={t("cadastru.mapTitle")} className="h-full w-full border-0"
          loading="lazy" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />}
        {!readyMap && !failed && <div role="status" className="pointer-events-none absolute left-3 top-3 rounded-lg bg-white/95 px-3 py-2 text-sm text-emerald-800 shadow-sm">{t("cadastru.mapLoading")}</div>}
        {mode === "3d" && readyMap && !failed && (
          <div className="absolute bottom-3 left-3 rounded-lg bg-white/95 px-3 py-2 shadow-sm empty:hidden" role="status">
            <BuildingSketch map={readyMap} modelInteractionRef={modelInteractionRef} footprint={sketch.footprint}
              mapTarget={sketch.mapTarget} floorNumbers={sketch.floorNumbers} selectedFloor={selectedFloor}
              onSelectFloor={setSelectedFloor} formatFloorLabel={formatFloorLabel}
              unavailableLabel={t("cadastru.map3DUnavailable")} />
            {sketch.floorNumbers.length === 0 && (
              <p className="text-sm text-gray-600">{footprintSketchLabel}</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
