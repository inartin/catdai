import Link from "next/link";
import BackButton from "@/components/BackButton";
import CadastralDataCard from "@/components/CadastralDataCard";
import CadastruBuildingManagement from "@/components/CadastruBuildingManagement";
import CadastruExampleMap from "@/components/CadastruExampleMap";
import CadastruListingsCard from "@/components/CadastruListingsCard";
import CadastruMunicipalReportsCard from "@/components/CadastruMunicipalReportsCard";
import CadastruNearbyCard from "@/components/CadastruNearbyCard";
import CadastruParcelMap from "@/components/CadastruParcelMap";
import CadastruPublicTransportCard from "@/components/CadastruPublicTransportCard";
import CadastruResultMapCard from "@/components/CadastruResultMapCard";
import Footer from "@/components/Footer";
import MobileActionDock, { MobileActionDockSpacer, mobileDockActionClass } from "@/components/MobileActionDock";
import Navbar from "@/components/Navbar";
import { LanguageProvider } from "@/context/LanguageContext";
import landSnapshot from "@/data/cadastru-examples/odesa-52.json";
import apartmentSnapshot from "@/data/cadastru-examples/alecu-russo-59-4-81.json";
import { cadastruExamples } from "@/lib/cadastru-example";
import ro from "@/locales/ro.json";
import ru from "@/locales/ru.json";
import en from "@/locales/en.json";

const translations = { ro, ru, en };
const mobileSearchCopy = {
  ro: { title: "Verifică orice imobil", methods: "După adresă sau număr cadastral", action: "Caută acum" },
  ru: { title: "Проверьте любой объект", methods: "По адресу или кадастровому номеру", action: "Найти сейчас" },
  en: { title: "Check any property", methods: "By address or cadastral number", action: "Search now" },
};
const snapshots = { land: landSnapshot, apartment: apartmentSnapshot };
const registryLabels = {
  ro: {},
  ru: {
    "Teren": "Земельный участок",
    "Pentru construcţii": "Под застройку",
    "invelis rigid": "Твёрдое покрытие",
    "Apeduct permanent": "Постоянное водоснабжение",
    "Centrala": "Центральная",
    "Da": "Да",
    "Nu": "Нет",
    "Apartament": "Квартира",
    "Bloc cu apartamente": "Многоквартирный дом",
    "Satisfacatoare": "Удовлетворительное",
    "panouri din beton mari": "Крупные бетонные панели",
    "Centrala functioneaza": "Центральная, действует",
    "Construcție": "Строение",
    "Anexe gospodărești": "Хозяйственные постройки",
    "Garaj": "Гараж",
    "Bucătărie de vară": "Летняя кухня",
    "Casă de locuit individuală": "Индивидуальный жилой дом",
    "Casă de locuit": "Жилой дом",
    "argila cotelet (lampaci, chirpici)": "Глиняные блоки (лампач, саман)",
    "ardezie (foi din asbociment)": "Шифер (асбестоцементные листы)",
    "Fără reparație": "Без ремонта",
    "Reparație cosmetică": "Косметический ремонт",
    "Euroreparație": "Евроремонт",
    "Dat în exploatare": "Сдан в эксплуатацию",
    "Are nevoie de reparație": "Требуется ремонт",
  },
  en: {
    "Teren": "Land",
    "Pentru construcţii": "For construction",
    "invelis rigid": "Hard-surfaced road",
    "Apeduct permanent": "Permanent piped water supply",
    "Centrala": "Mains sewerage",
    "Da": "Yes",
    "Nu": "No",
    "Apartament": "Apartment",
    "Bloc cu apartamente": "Apartment building",
    "Satisfacatoare": "Satisfactory",
    "panouri din beton mari": "Large concrete panels",
    "Centrala functioneaza": "Working mains connection",
    "Construcție": "Building",
    "Anexe gospodărești": "Outbuildings",
    "Garaj": "Garage",
    "Bucătărie de vară": "Summer kitchen",
    "Casă de locuit individuală": "Detached house",
    "Casă de locuit": "Residential house",
    "argila cotelet (lampaci, chirpici)": "Clay blocks (adobe)",
    "ardezie (foi din asbociment)": "Asbestos-cement roofing sheets",
    "Fără reparație": "Unrenovated",
    "Reparație cosmetică": "Cosmetically renovated",
    "Euroreparație": "Fully renovated",
    "Dat în exploatare": "Commissioned",
    "Are nevoie de reparație": "Needs renovation",
  },
};

function CadastruExampleCardHint({ title, description, additionalDescription, paddedCard }) {
  return (
    <div role="note" className={`flex items-start gap-2.5 border-t border-sky-100 bg-sky-50 px-5 py-3.5 text-sm leading-relaxed text-sky-950 sm:px-7 ${paddedCard ? "-mx-5 -mb-5 mt-5 rounded-b-[calc(var(--radius-2xl)-2px)] sm:-mx-7 sm:-mb-7 sm:mt-7" : ""}`}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" className="mt-0.5 h-5 w-5 shrink-0 text-sky-700" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 11v5m0-8h.01" />
      </svg>
      <div>
        <strong className="font-semibold">{title}</strong>
        <p>{description}</p>
        {additionalDescription && <p className="mt-2">{additionalDescription}</p>}
      </div>
    </div>
  );
}

export default function CadastruExamplePage({ type, lang }) {
  const { copy: localizedCopy, mapImageName } = cadastruExamples[type];
  const snapshot = snapshots[type];
  const t = (key) => translations[lang][key] ?? ro[key];
  const copy = localizedCopy[lang];
  const mobileSearch = mobileSearchCopy[lang];
  const searchPath = `/${lang}/cadastru`;
  const cardHint = (key, paddedCard = false) => (
    <CadastruExampleCardHint
      title={t(`cadastru.exampleHint.${key}.title`)}
      description={t(`cadastru.exampleHint.${key}.description`)}
      additionalDescription={key === type ? t("cadastru.exampleHint.registryCoverage") : undefined}
      paddedCard={paddedCard}
    />
  );
  const localize = (value) => registryLabels[lang][value] ?? value;
  const localizeFields = (fields) => Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, localize(value)]));
  const localizeProperty = ({ utilities, ...property }) => ({
    ...localizeFields(property),
    address: copy.address,
    ...(utilities && { utilities: localizeFields(utilities) }),
  });
  const cadastral = {
    ...snapshot.cadastral,
    lands: snapshot.cadastral.lands?.map(localizeProperty),
    buildings: snapshot.cadastral.buildings?.map(localizeProperty),
    apartment: snapshot.cadastral.apartment && localizeProperty(snapshot.cadastral.apartment),
    building: snapshot.cadastral.building && localizeFields(snapshot.cadastral.building),
  };
  const market = snapshot.market && {
    ...snapshot.market,
    address: copy.buildingAddress ?? copy.address,
    listings: snapshot.market.listings.map((listing) => ({ ...listing, renovationLabel: localize(listing.renovationLabel) })),
  };

  return (
    <LanguageProvider initialLang={lang}>
      <div lang={lang} className="min-h-screen flex flex-col bg-gray-50">
        <Navbar />
        <main className="flex-1">
          <section className="mx-auto w-full max-w-5xl px-6 pb-12 pt-4 sm:pb-16 sm:pt-10 lg:pb-20 lg:pt-12 max-sm:[&>aside]:max-w-none max-sm:[&>section]:mx-0">
            <div className="mb-4 grid grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center gap-x-2 gap-y-3 sm:mb-6 sm:block">
              <BackButton href={searchPath} className="col-start-1 row-start-1 max-sm:h-11 max-sm:w-11 max-sm:justify-center max-sm:gap-0 max-sm:rounded-xl max-sm:text-gray-600 max-sm:hover:bg-gray-100 sm:mb-6">
                <span className="sr-only sm:not-sr-only">{t("cadastru.backToSearch")}</span>
              </BackButton>
              <h1 className="col-start-2 row-start-1 min-w-0 text-center text-xl font-bold leading-tight tracking-tight text-gray-950 sm:text-left sm:text-4xl sm:font-extrabold sm:leading-10">
                {copy.heading ?? copy.title}
              </h1>
            </div>
            <p className="mb-2 text-base leading-relaxed text-gray-700">{copy.intro}</p>
            <p className="mb-5 text-sm text-gray-600">{copy.snapshot}</p>

            {copy.reportLabel && (
              <p className="mb-2 text-sm font-medium text-gray-600">{copy.reportLabel}</p>
            )}
            <div className="overflow-visible bg-gray-50 p-1 max-sm:px-0 max-sm:[&_.max-w-xl]:max-w-none">
              <CadastralDataCard cadastral={cadastral}
                footer={snapshot.buildingContacts && (
                  <CadastruBuildingManagement savedContacts={snapshot.buildingContacts}>
                    <div className="mt-4 overflow-hidden rounded-xl">{cardHint("buildingManagement")}</div>
                  </CadastruBuildingManagement>
                )}
                cardFooter={cardHint(type)}>
                <CadastruResultMapCard location={snapshot.location} cardFooter={cardHint(`map.${type}`)}>
                  <CadastruParcelMap location={snapshot.location} cadastral={snapshot.cadastral}
                    footprintSketchLabel={copy.footprintSketchLabel}
                    showConstructionLabels={type !== "apartment"}
                    fallback={<CadastruExampleMap address={copy.address} imageName={mapImageName} fitOnMobile={type === "apartment"} />} />
                </CadastruResultMapCard>
              </CadastralDataCard>
            </div>
            <CadastruNearbyCard nearby={snapshot.nearby} showOpenStreetMapCredit={false} cardFooter={cardHint("nearby", true)} />
            <CadastruPublicTransportCard transport={snapshot.transport} cardFooter={cardHint("transport", true)} />
            <CadastruMunicipalReportsCard reports={snapshot.reports} cardFooter={cardHint("reports", true)} />
            <CadastruListingsCard data={market} cardFooter={cardHint("market")}>
              {snapshot.valuationPath && (
                <Link href={snapshot.valuationPath}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-white px-6 py-3 text-base font-semibold text-emerald-950 shadow-sm transition-colors hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-300 sm:w-auto">
                  {t("cadastru.valuationCta")}
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
                    <path d="M5 12h14" /><path d="m13 6 6 6-6 6" />
                  </svg>
                </Link>
              )}
            </CadastruListingsCard>

            <div className="mt-8 hidden rounded-2xl border border-gray-200 bg-white p-6 text-center sm:p-8 lg:block">
              <h2 className="text-xl font-bold text-gray-950 sm:text-2xl">{t("cadastru.newSearchTitle")}</h2>
              <Link href={searchPath}
                className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-primary px-6 py-3 text-base font-semibold text-white transition-colors hover:bg-primary-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:w-auto">
                <svg aria-hidden="true" className="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" />
                </svg>
                {t("cadastru.newSearch")}
              </Link>
            </div>
            <p className="mt-6 text-center text-xs text-gray-500">
              <a href="https://ipcbi.gov.md" className="underline">ipcbi.gov.md</a>
              {" · "}
              <a href="https://www.openstreetmap.org/copyright" className="underline">© OpenStreetMap contributors</a>
              {" · Powered by "}
              <a href="https://www.geoapify.com/" className="underline">Geoapify</a>
            </p>
          </section>
        </main>
        <Footer />
        <MobileActionDockSpacer className="max-[360px]:h-[calc(7.5rem+env(safe-area-inset-bottom))]" />
        <MobileActionDock label={t("cadastru.newSearch")}>
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="text-sm font-semibold leading-tight text-emphasis">{mobileSearch.title}</p>
              <p className="text-xs leading-4 text-secondary">{mobileSearch.methods}</p>
            </div>
            <Link href={searchPath}
              className={`${mobileDockActionClass} bg-emerald-700 hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary`}>
              <svg aria-hidden="true" className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" />
              </svg>
              {mobileSearch.action}
            </Link>
          </div>
        </MobileActionDock>
      </div>
    </LanguageProvider>
  );
}
