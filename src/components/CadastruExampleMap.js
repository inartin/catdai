"use client";

import Image from "next/image";
import { useState } from "react";
import { useTranslation } from "@/context/LanguageContext";

const views = {
  satellite: {
    label: "cadastru.mapSatellite",
    credit: "© Agenția Geodezie, Cartografie și Cadastru / Geoportal INDS",
    source: "https://geoportalinds.gov.md/geonetwork/srv/eng/catalog.search#/metadata/a2f5ecbc-7ff0-4912-9606-9bff4dff1b4a",
  },
  street: {
    label: "cadastru.mapStreet",
    credit: "© OpenStreetMap contributors",
    source: "https://www.openstreetmap.org/copyright",
  },
};

export default function CadastruExampleMap({ address, imageName, fitOnMobile = false }) {
  const { t } = useTranslation();
  const [view, setView] = useState("satellite");
  const { source, credit } = views[view];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-100 px-4 py-2 text-xs sm:px-6">
        <div role="group" className="inline-flex gap-1" aria-label={t("cadastru.mapStyle")}>
          {Object.entries(views).map(([key, { label }]) => (
            <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)}
              className={`cursor-pointer rounded-lg px-3 py-1.5 font-semibold ${view === key ? "bg-emerald-700 text-white" : "bg-emerald-50 text-emerald-800 hover:bg-emerald-100"}`}>
              {t(label)}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-gray-600">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-[3px] w-4 shrink-0 bg-[#34d399]" />
            {t("cadastru.mapBoundary.land")}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-[3px] w-4 shrink-0 bg-[#fbbf24]" />
            {t("cadastru.mapBoundary.building")}
          </span>
        </div>
      </div>
      <div className={`relative w-full sm:h-[490px] ${fitOnMobile ? "aspect-[5/3] sm:aspect-auto" : "h-[410px]"}`}>
        <Image src={`/images/cadastru-examples/${imageName}-${view}.webp`} alt={`${t("cadastru.mapTitle")} · ${address}`}
          width={1200} height={720} unoptimized className="h-full w-full object-cover" />
        <a href={source} className="absolute right-0 bottom-0 rounded-tl bg-white/95 px-2 py-1 text-right text-xs text-gray-800 hover:underline">
          {credit}
        </a>
      </div>
    </div>
  );
}
