"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import CadastruSourceNote from "@/components/CadastruSourceNote";
import CadastruSearchForm, { CadastruMapAttribution, clearAddressResultPreview, navigateCadastruAddressLookup } from "@/components/CadastruSearchForm";
import CadastruBuildingExplorer from "@/components/CadastruBuildingExplorer";
import CadastruLoadingPage from "@/components/CadastruLoadingPage";
import CadastruReportExamples from "@/components/CadastruReportExamples";
import CadastruHistory from "@/components/CadastruHistory";
import usePaymentProvider from "@/components/usePaymentProvider";
import { useTranslation } from "@/context/LanguageContext";
import { MAIB_MAX_PRICING_SAVINGS_LABEL, maibProduct } from "@/lib/maib/products.mjs";

const cadastruProduct = maibProduct("cadastru_lookup_single");

const exampleImages = [
  {
    src: "/images/cadastru-result-example.png",
    altKey: "cadastru.infoExampleResultAlt",
  },
  {
    src: "/images/cadastru-nearby-example.png",
    altKey: "cadastru.infoExampleNearbyAlt",
  },
  {
    src: "/images/cadastru-transport-reports-example.png",
    altKey: "cadastru.infoExampleTransportReportsAlt",
  },
];

export default function CadastruPage() {
  const { lang, t } = useTranslation();
  const router = useRouter();
  const searchParams = useSearchParams();
  const paymentProvider = usePaymentProvider();
  const priceLocale = lang === "en" ? "en-GB" : lang === "ru" ? "ru-MD" : "ro-MD";
  const singleUsePrice = cadastruProduct.amount_mdl.toLocaleString(priceLocale);
  const reportPrice = `${singleUsePrice} ${cadastruProduct.currency_code}`;
  const images = lang === "en"
    ? exampleImages.map((image) => ({ ...image, src: image.src.replace(".png", "-en.png") }))
    : exampleImages;
  const [openImage, setOpenImage] = useState(null);
  const [loadingSearch, setLoadingSearch] = useState(null);
  const [mapAddress, setMapAddress] = useState(null);
  const [mapSelection, setMapSelection] = useState(null);
  const [apartmentNumber, setApartmentNumber] = useState("");
  const selectMapAddress = useCallback((address) => setMapSelection({ ...address }), []);

  function startSearch(search) {
    setMapSelection(null);
    setLoadingSearch(search);
  }

  function openBuildingLookup({ city, road_type, street, house_number, apartment_number }) {
    const request = {
      city, road_type, street, house_number,
      ...(apartment_number ? { apartment_number } : {}),
      search_context: "cadastru",
      lookup_id: crypto.randomUUID(),
      ...(searchParams.get("skipcache") === "true" ? { skip_cache: true } : {}),
    };
    clearAddressResultPreview();
    startSearch({ address: request });
    navigateCadastruAddressLookup(router, lang, request);
  }

  useEffect(() => {
    if (!openImage) return undefined;

    function closeOnEscape(event) {
      if (event.key === "Escape") setOpenImage(null);
    }

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", closeOnEscape);

    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [openImage]);

  if (loadingSearch) return <CadastruLoadingPage {...loadingSearch} onBack={() => setLoadingSearch(null)} />;

  return (
    <div className="min-h-screen flex flex-col bg-gray-50">
      <Navbar />
      <main className="flex-1">
        <section className="mx-auto w-full max-w-7xl px-6 pt-8 sm:pt-10 lg:pt-12">
          <div className="mx-auto mb-6 max-w-4xl">
            <h1 className="text-[26px]/[1.2] font-extrabold tracking-tight text-gray-950 md:text-4xl lg:text-center">
              {t("cadastru.pageTitle")}
            </h1>
            <p className="mt-3 hidden max-w-2xl text-base text-gray-600 sm:block lg:max-w-none">
              {t("cadastru.subtitle")}
            </p>
          </div>

          <div className="mx-auto grid max-w-4xl gap-6 lg:max-w-none lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-y-0">
            <div className="min-w-0">
              <CadastruSearchForm
                allowAnonymousSearch
                compactOnMobile
                mobileSearchTabs
                cardPadding="px-4 py-3.5 sm:px-5"
                resetDependentAddressFields
                mapSelection={mapSelection}
                onAddressChange={setMapAddress}
                onApartmentNumberChange={setApartmentNumber}
                onSearchStart={startSearch}
                pricingNote={paymentProvider === "maib" ? t("cadastru.searchPricingNote", { price: singleUsePrice }) : undefined}
                showMapAttribution={false}
              />
            </div>
            <CadastruBuildingExplorer formAddress={mapAddress} apartmentNumber={apartmentNumber}
              onAddressSelect={selectMapAddress} onSearch={openBuildingLookup} />
          </div>
          <CadastruReportExamples lang={lang} sourcePath="/cadastru" />
          <p className="mt-6 text-base text-gray-600 sm:hidden">{t("cadastru.subtitle")}</p>
        </section>
        <div className="mx-auto mt-6 max-w-4xl px-6 pb-12 sm:pb-16 lg:pb-20">
          <CadastruSourceNote />
          <details className="group mt-6 rounded-2xl border border-gray-200 bg-white shadow-sm">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-left font-semibold text-gray-900 [&::-webkit-details-marker]:hidden">
              <h2 className="text-base">{t("cadastru.infoTitle")}</h2>
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5 shrink-0 text-gray-400 transition-transform group-open:rotate-180"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </summary>
            <div className="px-5 pb-5 text-sm leading-6 text-gray-600">
              <div className="mb-4 rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-gray-900">
                <p>{t("cadastru.infoPaidReport", { price: reportPrice })}</p>
                {paymentProvider === "maib" && (
                  <p className="mt-1 text-gray-700">{t("cadastru.infoPaymentMethods")}</p>
                )}
                <Link href="/pricing" className="mt-1 inline-block rounded-sm font-semibold text-emerald-800 underline underline-offset-4 hover:text-emerald-950 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-700">
                  {t("cadastru.infoDiscountPackages", { percent: MAIB_MAX_PRICING_SAVINGS_LABEL })}
                </Link>
              </div>
              <span className="whitespace-pre-line">{t("cadastru.infoText")}</span>
              <section aria-labelledby="cadastru-property-data" className="mt-4 border-t border-gray-200 pt-4">
                <h3 id="cadastru-property-data" className="font-semibold text-gray-900">
                  {t("cadastru.propertyDataTitle")}
                </h3>
                <p className="mt-2">{t("cadastru.propertyDataIntro")}</p>
                <dl className="mt-3 space-y-2">
                  {["Land", "Buildings", "Commercial"].map((type) => (
                    <div key={type} className="sm:grid sm:grid-cols-[12rem_1fr] sm:gap-3">
                      <dt className="font-semibold text-gray-900">{t(`cadastru.propertyData${type}Title`)}</dt>
                      <dd>{t(`cadastru.propertyData${type}Text`)}</dd>
                    </div>
                  ))}
                </dl>
              </section>
              <div className="mt-4">
                <p className="mb-3 text-sm font-semibold text-gray-900">{t("cadastru.infoExampleLabel")}</p>
                <div className="space-y-4">
                  {images.map((image) => (
                    <button
                      key={image.src}
                      type="button"
                      onClick={() => setOpenImage(image)}
                      className="block w-full cursor-zoom-in overflow-hidden rounded-2xl border border-gray-200 shadow-sm"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={image.src}
                        alt={t(image.altKey)}
                        loading="lazy"
                        className="w-full"
                      />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </details>
          <CadastruHistory />
          <p className="mt-6 text-center text-sm text-gray-500">{t("cadastru.disclaimer")}</p>
          <CadastruMapAttribution className="mt-3 text-center text-gray-500" />
        </div>
      </main>
      {openImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setOpenImage(null)}
        >
          <button
            type="button"
            aria-label="Close image"
            onClick={() => setOpenImage(null)}
            className="absolute right-4 top-4 rounded-full bg-white/10 px-3 py-1.5 text-2xl leading-none text-white transition-colors hover:bg-white/20"
          >
            ×
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={openImage.src}
            alt={t(openImage.altKey)}
            className="max-h-[92vh] max-w-[96vw] object-contain"
            onClick={(event) => event.stopPropagation()}
          />
        </div>
      )}
      <Footer />
    </div>
  );
}
