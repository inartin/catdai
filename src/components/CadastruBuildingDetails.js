"use client";

import { isApartmentNumber, normalizeApartmentNumber } from "@/lib/cadastru-apartment-number";
import dynamic from "next/dynamic";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "@/context/LanguageContext";

function UnavailableSketch({ unavailableLabel }) {
  return <p className="text-sm text-gray-600">{unavailableLabel}</p>;
}

const BuildingSketch = dynamic(() => import("./CadastruBuildingSketch").catch(() => UnavailableSketch), {
  ssr: false,
  loading: () => null,
});

function describeFloors(floors, totalFloors) {
  const numbered = new Set(floors.flatMap(({ number }) => Number.isInteger(number) ? [number] : []));
  const lowestFloor = numbered.has(0) && !numbered.has(totalFloors) ? 0 : 1;
  for (let floor = lowestFloor; floor < lowestFloor + (totalFloors || 0); floor += 1) numbered.add(floor);
  const numberedFloors = [...numbered].sort((a, b) => a - b);
  const unknown = floors.find(({ number, apartments }) => number === null && apartments.length > 0);
  return {
    numberedFloors,
    tabs: unknown ? [...numberedFloors, null] : numberedFloors,
    initialFloor: numberedFloors.find((number) => floors.some((floor) => floor.number === number && floor.apartments.length))
      ?? numberedFloors[0] ?? (unknown ? null : undefined),
  };
}

function floorForApartment(floors, apartmentNumber) {
  const number = normalizeApartmentNumber(apartmentNumber);
  if (!isApartmentNumber(number)) return null;
  const matches = floors.filter(({ apartments }) => apartments.some(({ number: label }) =>
    normalizeApartmentNumber(label) === number));
  return matches.length === 1 && Number.isInteger(matches[0].number) ? matches[0].number : null;
}

export default function CadastruBuildingDetails({ building, apartmentNumber = "", onAddressSelect, onSearch, onSketchAvailability, map, mapTarget, modelInteractionRef }) {
  const { t } = useTranslation();
  const { address, footprint, totalFloors, constructionYear, floors } = building;
  const { numberedFloors, tabs, initialFloor } = useMemo(() => describeFloors(floors, totalFloors), [floors, totalFloors]);
  const [selection, setSelection] = useState(null);
  const [previousApartmentNumber, setPreviousApartmentNumber] = useState("");
  if (previousApartmentNumber !== apartmentNumber) {
    setPreviousApartmentNumber(apartmentNumber);
    const floor = floorForApartment(floors, apartmentNumber);
    if (floor !== null && !(selection?.building === building && selection.apartment?.number === apartmentNumber)) {
      setSelection({ building, floor, apartment: null });
    }
  }
  const activeFloor = selection?.building === building ? selection.floor : initialFloor;
  const activeApartment = selection?.building === building ? selection.apartment : null;
  const apartments = floors.find(({ number }) => number === activeFloor)?.apartments || [];
  const selectFloor = useCallback((floor) => setSelection({ building, floor, apartment: null }), [building]);
  const canSearchBuilding = address?.searchable;
  const floorLabel = useCallback((number) => number === null
    ? t("cadastru.explorer.floorUnknown")
    : t("cadastru.explorer.floor", { number }), [t]);

  function selectApartment(apartment) {
    setSelection({ building, floor: activeFloor, apartment });
    if (apartment.searchAddress) onAddressSelect(apartment.searchAddress);
    else if (address?.city && isApartmentNumber(apartment.number)) {
      onAddressSelect({ ...address, apartment_number: normalizeApartmentNumber(apartment.number) });
    }
  }

  return (
    <section className="min-w-0 space-y-4">
      {address?.label && <h3 className="text-lg font-bold leading-snug text-gray-950">{address.label}</h3>}
      {(totalFloors || constructionYear) && (
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-600">
          {totalFloors > 0 && <span>{t("cadastru.explorer.buildingFloors", { count: totalFloors })}</span>}
          {constructionYear > 0 && <span>{t("cadastru.explorer.constructionYear", { year: constructionYear })}</span>}
        </p>
      )}
      {footprint && mapTarget && map && (
        <BuildingSketch map={map} modelInteractionRef={modelInteractionRef} footprint={footprint} mapTarget={mapTarget} floorNumbers={numberedFloors} selectedFloor={activeFloor}
          onSelectFloor={selectFloor} onSketchAvailability={onSketchAvailability}
          formatFloorLabel={floorLabel}
          unavailableLabel={t("cadastru.explorer.sketchUnavailable")} />
      )}
      {tabs.length > 0 ? (
        <div className="space-y-3">
          <div>
            <p className="mb-1.5 text-sm font-semibold text-gray-900">{t("cadastru.explorer.floors")}</p>
            <div className="flex flex-wrap gap-1.5 px-0.5 pb-2 pt-0.5" role="group" aria-label={t("cadastru.explorer.floors")}>
              {tabs.map((number) => (
                <button key={number ?? "unknown"} type="button" aria-label={floorLabel(number)} aria-pressed={activeFloor === number}
                  onClick={() => selectFloor(number)}
                  className={`min-h-9 min-w-9 shrink-0 cursor-pointer rounded-lg border px-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-700 ${activeFloor === number ? "border-emerald-700 bg-emerald-700 text-white" : "border-gray-200 bg-white text-gray-700 hover:border-emerald-300 hover:bg-emerald-50"}`}>
                  {number === null ? floorLabel(number) : number}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p aria-live="polite" className="text-sm font-semibold text-gray-800">
              {apartments.length ? t("cadastru.explorer.recordedApartments", { count: apartments.length }) : t("cadastru.explorer.noApartments")}
            </p>
            {apartments.length > 0 && (
              <ul className="mt-2 flex flex-wrap gap-1.5 px-0.5 py-0.5">
                {apartments.map((apartment, index) => (
                  <li key={`${apartment.number}-${index}`}>
                    <button type="button" aria-pressed={activeApartment === apartment}
                      aria-label={t("cadastru.explorer.apartment", { number: apartment.number })}
                      onClick={() => selectApartment(apartment)}
                      className={`min-h-9 min-w-9 cursor-pointer rounded-lg border px-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-700 ${activeApartment === apartment ? "border-emerald-700 bg-emerald-100 text-emerald-900" : "border-gray-200 bg-white text-gray-700 hover:border-emerald-300 hover:bg-emerald-50"}`}>
                      {apartment.number}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {activeApartment && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-100 bg-emerald-50 p-3">
              <div className="min-w-0 space-y-0.5">
                <p className="text-sm font-semibold text-emerald-950">{t("cadastru.explorer.apartment", { number: activeApartment.number })}</p>
                <p className="break-words text-sm text-gray-700">{activeApartment.address}</p>
              </div>
              {activeApartment.searchAddress ? (
                <button type="button" onClick={() => onSearch(activeApartment.searchAddress)}
                  className="cursor-pointer rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700">
                  {t("cadastru.explorer.openDetails")}
                </button>
              ) : <p className="text-xs text-gray-600">{t("cadastru.explorer.apartmentLookupUnavailable")}</p>}
            </div>
          )}
        </div>
      ) : canSearchBuilding && (
        <button type="button" onClick={() => onSearch(address)}
          className="cursor-pointer rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700">
          {t("cadastru.explorer.searchAddress")}
        </button>
      )}
    </section>
  );
}
