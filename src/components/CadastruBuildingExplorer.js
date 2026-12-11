"use client";

import { map as MAP_COLORS } from "../theme/runtime.mjs";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "maplibre-gl/dist/maplibre-gl.css";
import CadastruBuildingDetails from "@/components/CadastruBuildingDetails";
import { useTranslation } from "@/context/LanguageContext";
import { addExplorerRoadHits, EXPLORER_MAP_BOUNDS, explorerMapLayers, explorerMapSelection } from "@/lib/cadastru-explorer-map";
import { addExplorerStreetLayer, CHISINAU_MAP_CENTER, focusExplorerMap, highlightExplorerStreet, useExplorerCamera } from "@/lib/cadastru-explorer-camera";
import { parseStreetInput } from "@/lib/cadastru-street-input";
import { resolveCadastruSupportedCity } from "@/lib/cadastru-supported-cities";
import { fetchWithStatisticsAuth } from "@/lib/statistics-client";

const SATELLITE = "cadastru-satellite";

function selectedMapAddress(target, result) {
  if (result.buildings.length > 1) return null;
  const address = result.buildings[0]?.address || result.address;
  if (address?.city && address.street) return address;
  const city = resolveCadastruSupportedCity(result.location?.locality);
  if (!city) return null;
  if (target.kind === "street") {
    const street = parseStreetInput(target.name);
    if (street.street && street.street.length <= 80) return { city, ...street };
  }
  return { city };
}

export default function CadastruBuildingExplorer({ formAddress, apartmentNumber, onAddressSelect, onSearch }) {
  const { t } = useTranslation();
  const mapContainer = useRef(null);
  const activeMap = useRef(null);
  const activeLookup = useRef(null);
  const automaticAddress = useRef(null);
  const recentBuildingLookups = useRef(new Map());
  const backButton = useRef(null);
  const mapMarker = useRef(null);
  const modelInteractionRef = useRef(null);
  const layerPicker = useRef(null);
  const layerButton = useRef(null);
  const [mapRequested, setMapRequested] = useState(false);
  const [mapInstance, setMapInstance] = useState(null);
  const [mapInfo, setMapInfo] = useState(null);
  const [mapStatus, setMapStatus] = useState("loading");
  const [basemap, setBasemap] = useState("map");
  const [satelliteFailed, setSatelliteFailed] = useState(false);
  const [mapAttempt, setMapAttempt] = useState(0);
  const [selection, setSelection] = useState(null);
  const [previousAddress, setPreviousAddress] = useState(formAddress);
  const [renderedFootprint, setRenderedFootprint] = useState(null);
  const { locality, streetTarget, house } = useExplorerCamera(formAddress?.fromMap ? null : formAddress);

  const onSketchAvailability = useCallback((footprint, available) => {
    setRenderedFootprint(current => available ? footprint : current === footprint ? null : current);
  }, []);

  if (previousAddress !== formAddress) {
    setPreviousAddress(formAddress);
    if (selection && !formAddress?.fromMap) setSelection(null);
  }
  useEffect(() => {
    if (!formAddress?.fromMap) activeLookup.current?.abort();
  }, [formAddress]);

  const lookupBuilding = useCallback(async (target) => {
    activeLookup.current?.abort();
    const automatic = Boolean(target.address);
    function showResult(result) {
      setSelection({ target, status: "ready", result, buildingIndex: result.buildings.length === 1 ? 0 : null });
      if (automatic) return;
      const address = selectedMapAddress(target, result);
      if (address) onAddressSelect(address);
    }
    if (target.kind === "building") {
      void import("./CadastruBuildingSketch").catch(() => {});
    }
    const key = target.kind === "building" ? JSON.stringify(target) : null;
    const cache = recentBuildingLookups.current;
    const cached = cache.get(key);
    if (cached && cached.expires > Date.now()) {
      activeLookup.current = null;
      showResult(cached.result);
      return;
    }
    const controller = new AbortController();
    activeLookup.current = controller;
    if (!automatic) setSelection({ target, status: "loading" });

    try {
      const response = await fetch("/api/cadastru/building-explorer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(target),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]),
      });
      if (!response.ok) throw new Error(`Building explorer returned ${response.status}`);
      const result = await response.json();
      if (!controller.signal.aborted) {
        if (automatic && !result.buildings.some(building => building.footprint)) return;
        if (key && result.buildings.length) {
          cache.delete(key);
          if (cache.size >= 12) cache.delete(cache.keys().next().value);
          cache.set(key, { result, expires: Date.now() + 60_000 });
        }
        showResult(result);
      }
    } catch {
      if (!automatic && !controller.signal.aborted) setSelection({ target, status: "error" });
    } finally {
      if (activeLookup.current === controller) activeLookup.current = null;
    }
  }, [onAddressSelect]);

  useEffect(() => {
    const container = mapContainer.current;
    if (!container) return;

    const { top, bottom } = container.getBoundingClientRect();
    if (typeof IntersectionObserver !== "function" || (top < window.innerHeight && bottom > 0)) {
      setMapRequested(true);
      return;
    }

    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        observer.disconnect();
        setMapRequested(true);
      }
    }, { rootMargin: "100px 0px" });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!mapRequested) return;

    let disposed = false;
    let map;
    const loadTimeout = setTimeout(() => setMapStatus("error"), 15_000);
    import("maplibre-gl").then((gl) => {
      if (disposed || !mapContainer.current) return;
      gl.setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).toString());
      map = new gl.Map({
        container: mapContainer.current,
        style: "/api/cadastru/map/styles/map/style.json",
        center: CHISINAU_MAP_CENTER,
        zoom: 16,
        maxBounds: EXPLORER_MAP_BOUNDS,
        maxZoom: 21,
        zoomLevelsToOverscale: undefined,
        dragRotate: true,
        pitchWithRotate: true,
        cooperativeGestures: !window.matchMedia("(pointer: coarse)").matches,
        attributionControl: { compact: true, customAttribution: '<a href="https://map.md/" target="_blank" rel="noopener noreferrer">© map.md</a>' },
      });
      activeMap.current = map;
      mapMarker.current = new gl.Marker({ color: MAP_COLORS.marker, scale: 0.7 });
      map.addControl(new gl.NavigationControl({ showCompass: true }), "top-right");
      const attribution = map.getContainer().querySelector(".maplibregl-ctrl-attrib");
      attribution?.classList.remove("maplibregl-compact-show");
      attribution?.removeAttribute("open");
      setMapInfo(attribution);

      map.on("style.load", () => {
        clearTimeout(loadTimeout);
        addExplorerRoadHits(map);
        const layers = explorerMapLayers(map.getStyle());
        addExplorerStreetLayer(map);
        setMapInstance(map);
        setMapStatus("ready");
        map.on("click", (event) => {
          if (modelInteractionRef.current?.pickFloor(event.point)) return;
          const target = explorerMapSelection(map, event, layers);
          if (target.kind === "building" && process.env.NODE_ENV !== "development") {
            void fetchWithStatisticsAuth("/api/cadastru/map-building-clicks", {
              method: "POST",
              keepalive: true,
            }).catch(() => {});
          }
          lookupBuilding(target);
        });
        for (const layer of [...layers.labels, ...layers.buildings]) {
          map.on("mouseenter", layer, () => { map.getCanvas().style.cursor = "pointer"; });
          map.on("mouseleave", layer, () => { map.getCanvas().style.cursor = ""; });
        }
      });
      map.on("error", ({ error }) => {
        if (!map.style || error?.url?.includes("/style.json")) {
          clearTimeout(loadTimeout);
          setMapStatus("error");
        }
      });
    }).catch(() => {
      clearTimeout(loadTimeout);
      if (!disposed) setMapStatus("error");
    });

    return () => {
      disposed = true;
      clearTimeout(loadTimeout);
      activeMap.current = null;
      mapMarker.current?.remove();
      mapMarker.current = null;
      activeLookup.current?.abort();
      map?.remove();
    };
  }, [lookupBuilding, mapAttempt, mapRequested]);

  useEffect(() => {
    const button = mapInfo?.querySelector("summary");
    if (!button) return;
    const label = t("cadastru.explorer.mapInfo");
    button.title = label;
    button.setAttribute("aria-label", label);
  }, [mapInfo, t]);

  useEffect(() => {
    const map = mapInstance;
    if (!map || mapStatus !== "ready") return;
    if (basemap === "map") {
      if (map.getLayer(SATELLITE)) map.setLayoutProperty(SATELLITE, "visibility", "none");
      return;
    }

    const controller = new AbortController();
    function fallback() {
      if (controller.signal.aborted) return;
      setBasemap("map");
      setSatelliteFailed(true);
    }
    function onTileError(event) {
      if (event.sourceId === SATELLITE) fallback();
    }
    async function showSatellite() {
      if (map.getLayer(SATELLITE)) {
        map.setLayoutProperty(SATELLITE, "visibility", "visible");
        return;
      }
      const response = await fetch("/api/cadastru/map/styles/satelite/style.json", {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
      });
      if (!response.ok) throw new Error("Satellite style unavailable");
      const style = await response.json();
      if (controller.signal.aborted) return;
      const raster = style.layers.find(layer => layer.type === "raster");
      const source = raster && style.sources[raster.source];
      if (source?.type !== "raster") throw new Error("Satellite imagery unavailable");

      // Keep map.md labels and the explorer's street and 3D overlays above the imagery.
      const baseLayers = map.getStyle().layers.filter(layer => !layer.id.startsWith("cadastru-"));
      const lastGeometry = baseLayers.findLastIndex(layer => layer.type !== "symbol");
      const before = baseLayers[lastGeometry + 1]?.id || "cadastru-selected-street-edge";
      if (!map.getSource(SATELLITE)) map.addSource(SATELLITE, source);
      map.addLayer({ ...raster, id: SATELLITE, source: SATELLITE }, before);
    }

    map.on("error", onTileError);
    showSatellite().catch(fallback);
    return () => {
      controller.abort();
      map.off("error", onTileError);
    };
  }, [basemap, mapInstance, mapStatus]);

  useEffect(() => {
    function dismissLayerPicker(event) {
      const picker = layerPicker.current;
      if (picker?.open && !picker.contains(event.target)) picker.open = false;
    }
    document.addEventListener("pointerdown", dismissLayerPicker, true);
    return () => document.removeEventListener("pointerdown", dismissLayerPicker, true);
  }, []);

  const mappedStreet = streetTarget?.street;
  useEffect(() => {
    if (mapStatus === "ready" && activeMap.current) highlightExplorerStreet(activeMap.current, mappedStreet);
  }, [mapStatus, mappedStreet]);

  const buildings = selection?.result?.buildings ?? [];
  const building = buildings[selection?.buildingIndex];
  const modelVisible = Boolean(building?.footprint && building.footprint === renderedFootprint);
  const showMapHelp = mapInfo && mapStatus === "ready" && modelVisible;
  const target = selection?.target;
  const sketchTarget = building?.center ?? target;
  useEffect(() => {
    const marker = mapMarker.current;
    const map = activeMap.current;
    if (mapStatus !== "ready" || modelVisible || !map || !marker || !target) return;
    marker.setLngLat([target.longitude, target.latitude]).addTo(map);
    return () => { marker.remove(); };
  }, [mapStatus, modelVisible, target]);

  const manualSelection = Boolean(target && !target.address);
  const cameraTarget = manualSelection ? null : (house || streetTarget || locality);
  const cameraZoom = house ? 18 : streetTarget ? 16 : formAddress?.city === "Chișinău" ? 16 : 14;
  useEffect(() => {
    if (mapStatus === "ready" && activeMap.current && cameraTarget) {
      if (activeMap.current.getPitch()) activeMap.current.jumpTo({ pitch: 0, bearing: 0 });
      focusExplorerMap(activeMap.current, cameraTarget, cameraZoom);
    }
  }, [mapStatus, cameraTarget, cameraZoom]);

  useEffect(() => {
    if (mapStatus !== "ready" || !house?.address || automaticAddress.current === formAddress) return;
    automaticAddress.current = formAddress;
    if (manualSelection) return;
    const [longitude, latitude] = house.center;
    void lookupBuilding({ kind: "building", longitude, latitude, address: house.address });
  }, [mapStatus, house, formAddress, lookupBuilding, manualSelection]);

  function closeDetails() {
    modelInteractionRef.current?.restoreView();
    activeMap.current?.getCanvas().focus({ preventScroll: true });
    activeLookup.current?.abort();
    setSelection(null);
  }

  function closeLayerPicker(restoreFocus = false) {
    const picker = layerPicker.current;
    if (!picker?.open) return;
    picker.open = false;
    if (restoreFocus) layerButton.current?.focus({ preventScroll: true });
  }

  function selectBasemap(value) {
    setSatelliteFailed(false);
    setBasemap(value);
    closeLayerPicker(true);
  }

  const address = selection?.result?.address;
  const location = selection?.result?.location;
  const title = target?.name || address?.label || (target?.houseNumber
    ? t("cadastru.explorer.buildingNumber", { number: target.houseNumber })
    : t(target?.kind === "building" ? "cadastru.explorer.selectedBuilding" : "cadastru.explorer.selectedLocation"));
  const nearbyStreet = !address && target?.kind !== "street" && location?.nearbyStreet;
  const canSearchAddress = address?.searchable;

  return (
    <section className={`min-w-0 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm ${selection ? "lg:row-span-2 lg:grid lg:grid-rows-subgrid" : "lg:flex lg:flex-col"}`}
      aria-labelledby="cadastru-building-explorer-title"
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        if (layerPicker.current?.open) closeLayerPicker(true);
        else if (selection) closeDetails();
      }}>
      <div className="lg:flex lg:flex-1 lg:flex-col">
        <div className="border-b border-gray-200 px-4 py-3.5 sm:px-5">
          <h2 id="cadastru-building-explorer-title" className="text-lg font-semibold tracking-tight text-gray-950">{t("cadastru.explorer.title")}</h2>
          {satelliteFailed && <p role="status" className="mt-1 text-sm text-gray-600">{t("cadastru.mapSatellite")} · {t("cadastru.mapUnavailable")}</p>}
        </div>

        <div className="relative h-[360px] bg-stone-100 sm:h-[470px] lg:h-auto lg:flex-1 lg:[contain:size]">
          <div ref={mapContainer} role="region" aria-label={t("cadastru.explorer.mapLabel")}
            inert={mapStatus === "error"}
            className={`h-full w-full [&_.maplibregl-ctrl-group]:rounded-lg! [&_.maplibregl-ctrl-group]:border [&_.maplibregl-ctrl-group]:border-gray-200 [&_.maplibregl-ctrl-group]:shadow-sm!
              ${showMapHelp ? "[&_.maplibregl-ctrl-attrib-inner:not([data-map-help])]:hidden!" : ""}`} />
          {showMapHelp && createPortal(
            <p data-map-help="" className="maplibregl-ctrl-attrib-inner absolute right-0 bottom-full mb-1.5 w-64 max-w-[calc(100vw-3rem)] rounded-md bg-white px-3 py-2 text-sm text-gray-800 shadow-md">
              {t("cadastru.explorer.sketchHint")}
            </p>,
            mapInfo,
          )}
          {mapStatus === "ready" && (
            <details ref={layerPicker} className="absolute left-3 top-3 z-10"
              onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) closeLayerPicker(); }}>
              <summary ref={layerButton} aria-label={t("cadastru.mapStyle")} title={t("cadastru.mapStyle")}
                className="grid size-11 cursor-pointer list-none place-items-center rounded-lg border border-gray-200 bg-white text-gray-800 shadow-sm hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-emerald-600 [&::-webkit-details-marker]:hidden">
                <span aria-hidden="true" className="relative size-5 scale-x-110 scale-y-[0.7]">
                  <span className="absolute left-1 top-[6px] size-3 rotate-45 rounded-[2px] border-[1.5px] border-current" />
                  <span className="absolute left-1 top-[2px] size-3 rotate-45 rounded-[2px] border-[1.5px] border-current bg-white" />
                </span>
              </summary>
              <div role="group" aria-label={t("cadastru.mapStyle")}
                className="absolute left-0 top-full mt-1.5 flex min-w-36 flex-col gap-1 rounded-lg border border-gray-200 bg-white p-1 shadow-md">
                {[["map", "cadastru.mapStreet"], ["satellite", "cadastru.mapSatellite"]].map(([value, label]) => (
                  <button key={value} type="button" aria-pressed={basemap === value} onClick={() => selectBasemap(value)}
                    className={`cursor-pointer rounded-md px-3 py-2 text-left text-sm font-semibold focus-visible:outline-2 focus-visible:outline-emerald-600 ${basemap === value ? "bg-emerald-100 text-emerald-900" : "text-gray-700 hover:bg-gray-100"}`}>
                    {t(label)}
                  </button>
                ))}
              </div>
            </details>
          )}
          {modelVisible && (
            <div className="absolute bottom-3 left-3 flex overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm">
              {[-30, 30].map(angle => {
                const label = t(angle < 0 ? "cadastru.explorer.rotateLeft" : "cadastru.explorer.rotateRight");
                return <button key={angle} type="button" aria-label={label} title={label}
                  className="size-10 cursor-pointer text-xl text-emerald-900 hover:bg-emerald-50"
                  onClick={() => mapInstance.rotateTo(mapInstance.getBearing() + angle, { around: [sketchTarget.longitude, sketchTarget.latitude], duration: 250 })}>
                  {angle < 0 ? "↶" : "↷"}
                </button>;
              })}
            </div>
          )}
          {mapStatus === "loading" && (
            <p role="status" className="pointer-events-none absolute left-3 top-3 rounded-md bg-white px-3 py-2 text-sm text-emerald-900 shadow-sm">
              {t("cadastru.explorer.mapLoading")}
            </p>
          )}
          {mapStatus === "error" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-stone-100 p-6 text-center">
              <p role="status" className="text-sm text-gray-700">{t("cadastru.explorer.mapUnavailable")}</p>
              <button type="button" className="mt-3 cursor-pointer rounded-lg border border-emerald-200 bg-white px-3 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50"
                onClick={() => { setMapStatus("loading"); setMapAttempt((attempt) => attempt + 1); }}>
                {t("cadastru.explorer.retry")}
              </button>
            </div>
          )}
        </div>
      </div>

      {selection && (
        <div className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-y border-gray-200 px-3 py-2 sm:px-4">
            <button ref={backButton} type="button" className="inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-50"
              onClick={closeDetails}>
              <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m6 6 12 12M18 6 6 18" />
              </svg>
              {t("cadastru.explorer.clearSelection")}
            </button>
            {buildings.length > 1 && building && (
              <button type="button" className="cursor-pointer rounded-md px-2 py-1.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-50"
                onClick={() => setSelection((current) => ({ ...current, buildingIndex: null }))}>
                {t("cadastru.explorer.chooseBuilding")}
              </button>
            )}
          </div>

          <div key={building ? selection.buildingIndex : "status"} className="min-w-0 p-4 sm:p-5">
            {building ? <CadastruBuildingDetails key={selection.buildingIndex} building={building}
              apartmentNumber={modelVisible ? apartmentNumber : ""}
              onAddressSelect={onAddressSelect} onSearch={onSearch} onSketchAvailability={onSketchAvailability}
              map={mapInstance} mapTarget={sketchTarget} modelInteractionRef={modelInteractionRef} /> : (
              <>
                <h3 className="text-lg font-bold text-gray-950">{title}</h3>
                {selection.status === "loading" && (
                  <p role="status" className="mt-2 text-sm text-gray-600">{t("cadastru.explorer.loadingLocation")}</p>
                )}
                {selection.status === "error" && (
                  <>
                    <p role="status" className="mt-2 text-sm text-gray-600">{t("cadastru.explorer.lookupUnavailable")}</p>
                    <button type="button" className="mt-3 cursor-pointer rounded-lg border border-emerald-200 px-3 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50"
                      onClick={() => { backButton.current?.focus(); lookupBuilding(selection.target); }}>
                      {t("cadastru.explorer.retry")}
                    </button>
                  </>
                )}
                {buildings.length > 1 && (
                  <>
                    <p className="mt-2 text-sm text-gray-600">{t("cadastru.explorer.chooseBuilding")}</p>
                    <ul className="mt-3 space-y-2">
                      {buildings.map(({ address: candidate, totalFloors }, index) => {
                        const repeatedAddress = buildings.some((other, otherIndex) =>
                          otherIndex !== index && other.address.label === candidate.label);
                        const summary = [
                          repeatedAddress && t("cadastru.explorer.blockChoice", { number: index + 1 }),
                          totalFloors > 0 && t("cadastru.explorer.buildingFloors", { count: totalFloors }),
                        ].filter(Boolean).join(" · ");
                        return (
                          <li key={index}>
                            <button type="button" className="w-full cursor-pointer rounded-lg border border-emerald-100 px-3 py-2 text-left text-sm font-semibold text-emerald-900 hover:bg-emerald-50"
                              onClick={() => {
                                setSelection((current) => ({ ...current, buildingIndex: index }));
                                onAddressSelect(candidate);
                              }}>
                              <span className="block">{candidate.label}</span>
                              {summary && <span className="mt-0.5 block text-xs font-normal text-gray-600">{summary}</span>}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </>
                )}
                {!buildings.length && (
                  <>
                    {(!address || target.name) && <dl className="mt-3 space-y-2 text-sm text-gray-700">
                      {address && target.name && (
                        <div>
                          <dt className="font-semibold text-gray-900">{t("cadastru.explorer.address")}</dt>
                          <dd>{address.label}</dd>
                        </div>
                      )}
                      {!address && location?.locality && location.locality !== title && (
                        <div>
                          <dt className="font-semibold text-gray-900">{t("cadastru.explorer.locality")}</dt>
                          <dd>{location.locality}</dd>
                        </div>
                      )}
                      {nearbyStreet && (
                        <div>
                          <dt className="font-semibold text-gray-900">{t("cadastru.explorer.nearbyStreet")}</dt>
                          <dd>{nearbyStreet}{location.streetLocality && location.streetLocality !== location.locality ? `, ${location.streetLocality}` : ""}</dd>
                        </div>
                      )}
                      {!address && <div>
                        <dt className="font-semibold text-gray-900">{t("cadastru.explorer.coordinates")}</dt>
                        <dd className="tabular-nums">{target.latitude.toFixed(5)}, {target.longitude.toFixed(5)}</dd>
                      </div>}
                    </dl>}
                    {canSearchAddress && (
                      <button type="button" className="mt-4 cursor-pointer rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
                        onClick={() => onSearch({ city: address.city, road_type: address.road_type, street: address.street, house_number: address.house_number })}>
                        {t("cadastru.explorer.searchAddress")}
                      </button>
                    )}
                  </>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
