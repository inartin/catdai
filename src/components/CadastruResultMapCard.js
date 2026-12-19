"use client";

import { useSyncExternalStore } from "react";
import { useTranslation } from "@/context/LanguageContext";

const subscribeToDevice = () => () => {};
const serverDevice = () => "desktop";

function getDevice() {
  const ua = navigator.userAgent || "";
  if (/iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "ios";
  return /Android|webOS|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua) ? "mobile" : "desktop";
}

export default function CadastruResultMapCard({ location, children, cardFooter, className = "mt-6" }) {
  const { t } = useTranslation();
  const device = useSyncExternalStore(subscribeToDevice, getDevice, serverDevice);
  const isMobile = device !== "desktop";
  const { latitude, longitude } = location || {};

  const externalMapUrl = !location ? null : device === "ios"
    ? `https://maps.apple.com/?q=${latitude},${longitude}&ll=${latitude},${longitude}`
    : `https://www.google.com/maps?q=${latitude},${longitude}${isMobile ? "" : `&ll=${latitude},${longitude}&t=k&z=18`}`;

  const handleOpenExternalMap = (event) => {
    if (isMobile) {
      event.preventDefault();
      window.location.href = externalMapUrl;
    }
  };

  return (
    <div className={`${className} w-full overflow-hidden rounded-2xl border-2 border-emerald-200 bg-white shadow-md`}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-100 bg-emerald-50/70 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-800">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4.5 w-4.5" aria-hidden="true">
              <polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21" />
              <line x1="9" y1="3" x2="9" y2="18" />
              <line x1="15" y1="6" x2="15" y2="21" />
            </svg>
          </span>
          <span className="truncate text-base font-bold text-gray-950 sm:text-lg">
            {t("cadastru.mapCardTitle")}
          </span>
        </div>
        {externalMapUrl && <a
          href={externalMapUrl}
          target={isMobile ? undefined : "_blank"}
          rel={isMobile ? undefined : "noopener noreferrer"}
          onClick={handleOpenExternalMap}
          className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-800 shadow-sm transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-950 sm:px-4 sm:text-sm"
        >
          {isMobile ? (
            <>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 text-emerald-700" aria-hidden="true">
                <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
                <circle cx="12" cy="10" r="3" />
              </svg>
              <span>{t("cadastru.openMapApp")}</span>
            </>
          ) : (
            <>
              <span>{t("cadastru.openMapNewTab")}</span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 text-emerald-700" aria-hidden="true">
                <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                <polyline points="15 3 21 3 21 9" />
                <line x1="10" y1="14" x2="21" y2="3" />
              </svg>
            </>
          )}
        </a>}
      </div>
      {children}
      {cardFooter}
    </div>
  );
}
