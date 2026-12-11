"use client";

import { useTranslation } from "@/context/LanguageContext";
import LockIcon from "@/components/icons/LockIcon";
import CadastruFreshnessNote from "@/components/CadastruFreshnessNote";
import { cadastruValueLabel } from "@/lib/cadastru-value-labels";
import { cadastruPropertyDetails } from "@/lib/cadastru-property-details";

export default function CadastralDataCard({
  cadastral,
  className = "",
  locked = false,
  onLockedClick,
  showRevealButton = false,
  hideCompactRevealButton = false,
  revealButtonLabel,
  desktopRevealButtonLabel,
  desktopRevealDescription,
  onRegistryRetry,
  registryRetrying = false,
  footer,
  cardFooter,
  children,
}) {
  const { lang, t } = useTranslation();

  if (!cadastral) return null;

  const retryButton = onRegistryRetry ? (
    <button type="button" disabled={registryRetrying} onClick={onRegistryRetry}
      className="mt-2 cursor-pointer font-semibold underline disabled:cursor-wait disabled:opacity-60">
      {t(registryRetrying ? "cadastru.registryRetrying" : "cadastru.retrySearch")}
    </button>
  ) : null;

  if (cadastral.location_only) return (
    <section className={`${className} mx-auto max-w-xl space-y-4 rounded-2xl border border-sky-200 bg-white p-5 shadow-sm sm:p-7`} role="status">
      <div className="flex items-start gap-3 rounded-xl bg-sky-50 p-3 sm:p-4">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-sky-100 text-sky-800" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="size-5">
            <path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z" />
            <circle cx="12" cy="10" r="2.5" />
          </svg>
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-sky-900">{t("cadastru.approximateLocationFound")}</h2>
          <p className="mt-1 text-xl font-bold leading-snug text-gray-950 [overflow-wrap:anywhere] sm:text-2xl">{cadastral.approximate_location}</p>
        </div>
      </div>
      {cadastral.cadastral_number && (
        <dl className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
          <dt className="text-gray-600">{t("cadastru.numberLabel")}</dt>
          <dd className="font-mono font-semibold text-gray-900">{cadastral.cadastral_number}</dd>
        </dl>
      )}
      <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 size-5 shrink-0 text-amber-700" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5m0-8h.01" />
        </svg>
        <div className="min-w-0">
          <p className="font-medium">{t("cadastru.locationOnlyDescription")}</p>
          {retryButton}
        </div>
      </div>
    </section>
  );

  const { displayAddress, unitTitle, apartmentRows, buildingRows, lands, buildings: addressBuildings } =
    cadastruPropertyDetails(cadastral, { lang, t, locked: locked || cadastral.locked_sections?.cadastru_details === true });
  const hasAddressProperties = lands.length > 0 || addressBuildings.length > 0;
  const hasApartmentDetails = Boolean(
    cadastral.apartment?.area_m2 ||
      cadastral.apartment?.floor ||
      cadastral.apartment?.toilet ||
      cadastral.apartment?.bathroom ||
      cadastral.apartment?.is_last_floor ||
      cadastral.apartment?.estimated_value_lei ||
      cadastral.apartment?.object_type ||
      cadastral.apartment?.type ||
      cadastral.apartment?.destination ||
      cadastral.apartment?.room_usage ||
      cadastral.apartment?.ownership_type ||
      cadastral.apartment?.transactions_count ||
      cadastral.apartment?.real_rights ||
      cadastral.apartment?.notes ||
      cadastral.apartment?.restrictions
  );
  const hasBuildingDetails = Boolean(
    cadastral.building?.classifier ||
      cadastral.building?.total_floors ||
      cadastral.building?.condition ||
      cadastral.building?.construction_year ||
      cadastral.building?.wall_material ||
      cadastral.building?.water ||
      cadastral.building?.sewage ||
      cadastral.building?.gas ||
      cadastral.building?.electricity
  );
  // Optional registry enrichment can fail after the property was found.
  // An echoed search number alone does not establish a usable result.
  const hasPropertyResult = lands.some((property) => property?.cadastral_number)
    || addressBuildings.some((property) => property?.cadastral_number)
    || Boolean(cadastral.cadastral_number && (displayAddress || hasApartmentDetails || hasBuildingDetails));
  const hasFullDetails = (hasApartmentDetails && hasBuildingDetails) || hasAddressProperties;
  const widthClass = hasFullDetails ? "w-full" : "mx-auto w-full max-w-xl";
  const detailsGridClass = hasFullDetails
    ? "grid gap-6 lg:grid-cols-2 lg:gap-8"
    : "grid gap-6";
  const detailValueClass = "min-w-0 break-words text-right font-medium text-gray-900";
  const hasLockedDetails = locked || cadastral.locked_sections?.cadastru_details === true;
  const showLockedRevealButton = Boolean(showRevealButton && hasLockedDetails && onLockedClick);
  const registryRetryAvailable = cadastral.registry_unavailable && (
    !hasPropertyResult || (onRegistryRetry && hasLockedDetails && cadastral.access_limit?.purchase === null)
  );
  const showCompactRevealButton = showLockedRevealButton && !hideCompactRevealButton;
  const revealButton = showCompactRevealButton ? (
    <button
      type="button"
      onClick={onLockedClick}
      className={`inline-flex min-h-10 w-max cursor-pointer items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-800 sm:px-5 ${desktopRevealButtonLabel ? "lg:hidden" : ""} ${cadastral.cadastral_number ? "absolute inset-y-0 left-1/2 h-10 max-w-[calc(100%-1.5rem)] -translate-x-1/2 whitespace-nowrap" : "max-w-full"}`}
    >
      <LockIcon size={16} strokeWidth={2.2} />
      {revealButtonLabel || t("cadastru.unlockData")}
    </button>
  ) : null;
  const isCadastralNumberLocked = hasLockedDetails && cadastral.locked_sections?.cadastral_number === true;
  const isVisibleLockedField = (section, field) => (
    (section === "apartment" && field === "floor") ||
    (section === "building" && field === "classifier")
  );
  const lockedValueClass = `select-none blur-sm${onLockedClick ? " cursor-pointer" : ""}`;
  const lockedActionProps = onLockedClick ? {
    role: "button",
    tabIndex: 0,
    onClick: onLockedClick,
    onKeyDown: (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        onLockedClick();
      }
    },
  } : {};
  const detailRow = (section, field, label, value) => {
    if (value === null || value === undefined || value === "") return null;
    const fieldLocked = hasLockedDetails && (field === "address" ? /^\|+$/.test(value) : !isVisibleLockedField(section, field));
    const displayValue = String(cadastruValueLabel(value, field, lang));
    const valueUnit = displayValue.match(/^(.*?)(\s+(?:m²|m2|m\^2|ha|MDL|lei))$/iu);
    const renderedValue = valueUnit ? (
      <span className="ml-auto inline-flex flex-none items-baseline gap-1 whitespace-nowrap text-right font-medium text-gray-900">
        <span className={fieldLocked ? lockedValueClass : ""} {...(fieldLocked ? lockedActionProps : {})}>
          {valueUnit[1]}
        </span>
        <span>{valueUnit[2]}</span>
      </span>
    ) : (
      <span className={`${detailValueClass} ${fieldLocked ? lockedValueClass : ""}`} {...(fieldLocked ? lockedActionProps : {})}>
        {displayValue}
      </span>
    );
    return (
      <div key={field} className={`flex items-start justify-between text-base ${valueUnit ? "flex-wrap gap-x-4 gap-y-1" : "gap-4"}`}>
        <span className={valueUnit ? "grow basis-[min-content] text-gray-500" : "text-gray-500"}>{label}</span>
        {renderedValue}
      </div>
    );
  };
  const propertyCard = (property, kind, index, count) => (
    <div key={`${kind}-${property?.cadastral_number || index}`} className="min-w-0 rounded-xl border border-emerald-100 bg-emerald-50/40 p-4">
      <p className="mb-3 text-sm font-semibold uppercase tracking-wider text-emerald-700">
        {kind === "land" ? t("form.cadastralLand") : t("form.cadastralConstruction")}
        {count > 1 ? ` ${index + 1}` : ""}
      </p>
      <div className="space-y-2.5">
        {property.rows.map(([field, label, value]) => detailRow(kind, field, label, value))}
      </div>
    </div>
  );

  const card = (
    <div className={`${className} ${widthClass} overflow-hidden rounded-2xl border-2 border-emerald-200 bg-white shadow-md`}>
      <div className="flex items-center gap-2.5 bg-emerald-700 px-6 py-4">
        <svg viewBox="0 0 16 16" fill="currentColor" className="h-6 w-6 shrink-0 text-white">
          <path fillRule="evenodd" d="M8 15A7 7 0 1 0 8 1a7 7 0 0 0 0 14Zm3.844-8.791a.75.75 0 0 0-1.188-.918l-3.7 4.79-1.649-1.833a.75.75 0 1 0-1.114 1.004l2.25 2.5a.75.75 0 0 0 1.15-.043l4.25-5.5Z" clipRule="evenodd" />
        </svg>
        <span className="text-xl font-semibold text-white">{t("result.cadastralDataTitle")}</span>
      </div>

      <div className="space-y-5 p-6 sm:p-8">
        {cadastral.cadastral_number && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
              {t("cadastru.numberLabel")}
            </p>
            <div className={showCompactRevealButton && isCadastralNumberLocked ? "relative mt-2 min-h-10" : "relative mt-1"}>
              <p
                className={`font-mono text-xl font-semibold tracking-wide text-emerald-950 ${isCadastralNumberLocked ? lockedValueClass : ""}`}
                {...(isCadastralNumberLocked ? lockedActionProps : {})}
              >
                {cadastral.cadastral_number}
              </p>
              {isCadastralNumberLocked ? revealButton : null}
            </div>
          </div>
        )}

        {displayAddress && <p className="text-base text-gray-600">{displayAddress}</p>}
        {cadastral.approximate_location && (
          <p className="text-sm text-gray-600">{t("cadastru.approximateLocation", { location: cadastral.approximate_location })}</p>
        )}

        {!cadastral.cadastral_number && showCompactRevealButton && (
          <div className={`flex justify-center ${desktopRevealButtonLabel ? "lg:hidden" : ""}`}>
            {revealButton}
          </div>
        )}

        {(hasApartmentDetails || hasBuildingDetails) && (
          <div className={detailsGridClass}>
            {hasApartmentDetails && (
              <div className="min-w-0">
                <p className="mb-2.5 text-sm font-semibold uppercase tracking-wider text-emerald-700">
                  {unitTitle}
                </p>
                <div className="space-y-2.5">
                  {apartmentRows.map(([field, label, value]) => detailRow("apartment", field, label, value))}
                </div>
              </div>
            )}

            {hasBuildingDetails && (
              <div className={`min-w-0 ${hasApartmentDetails ? "border-t border-emerald-100 pt-5 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0" : ""}`}>
                <p className="mb-2.5 text-sm font-semibold uppercase tracking-wider text-emerald-700">
                  {t("form.cadastralBuilding")}
                </p>
                <div className="space-y-2.5">
                  {buildingRows.map(([field, label, value]) => detailRow("building", field, label, value))}
                </div>
              </div>
            )}
          </div>
        )}

        {hasAddressProperties && (
          <div className="grid gap-4 lg:grid-cols-2">
            {lands.map((property, index) => propertyCard(property, "land", index, lands.length))}
            {addressBuildings.map((property, index) => propertyCard(property, "construction", index, addressBuildings.length))}
          </div>
        )}

        {showLockedRevealButton && desktopRevealButtonLabel ? (
          <div className="hidden rounded-2xl border border-emerald-200 bg-emerald-50 p-6 lg:block">
            {desktopRevealDescription ? (
              <p className="mx-auto mb-4 max-w-3xl text-center text-base leading-relaxed text-gray-700">{desktopRevealDescription}</p>
            ) : null}
            <button
              type="button"
              onClick={onLockedClick}
              className="inline-flex min-h-14 w-full cursor-pointer items-center justify-center gap-3 rounded-xl bg-emerald-700 px-6 py-4 text-lg font-semibold text-white shadow-sm transition-colors hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
            >
              <LockIcon size={20} strokeWidth={2.2} />
              {desktopRevealButtonLabel}
            </button>
          </div>
        ) : null}
        {registryRetryAvailable ? (
          <div role="status" className="mt-4 rounded-xl bg-sky-50 p-4 text-sm text-sky-950">
            <p>{t("cadastru.registryUnavailablePartial")}</p>
            {retryButton}
          </div>
        ) : null}
        <CadastruFreshnessNote freshness={cadastral.data_freshness} />
        {footer}
      </div>
      {cardFooter}
    </div>
  );

  return children ? (
    <div className={widthClass}>
      {card}
      {children}
    </div>
  ) : card;
}
