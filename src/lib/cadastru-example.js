import { OG_LOCALES } from "./language.js";

const landPaths = {
  ro: "/ro/cadastru/date-cadastrale-teren",
  ru: "/ru/cadastru/kadastrovye-dannye-uchastka",
  en: "/en/cadastru/land-cadastral-data",
};

const apartmentPaths = {
  ro: "/ro/cadastru/date-cadastrale-apartament",
  ru: "/ru/cadastru/kadastrovye-dannye-kvartiry",
  en: "/en/cadastru/apartment-cadastral-data",
};

const landCopy = {
  ro: {
    title: "Număr cadastral pentru teren și construcții în Moldova",
    heading: "Numărul cadastral al terenului și al construcțiilor",
    address: "mun. Chișinău, str. Odesa 52",
    footprintSketchLabel: "Schiță 3D a construcțiilor. Înălțimi orientative.",
    description: "Vezi cum verifici numărul cadastral al unui teren în Moldova. Exemplu de raport cu suprafața, destinația, valoarea cadastrală și construcțiile pe hartă.",
    intro: "Poți găsi numărul cadastral după adresă și verifica datele despre teren și construcții. Raportul de mai jos arată ce informații găsești pentru un teren de 903 m² cu trei construcții pe str. Odesa 52 din Chișinău.",
    snapshot: "Date consultate la 7 decembrie 2026. Pentru date actualizate, pornește o căutare nouă.",
  },
  ru: {
    title: "Кадастровый номер земельного участка в Молдове",
    heading: "Кадастровый номер земельного участка и строений",
    address: "мун. Кишинёв, ул. Одесская, 52",
    footprintSketchLabel: "Схема строений. Высота условная.",
    description: "Как проверить кадастровый номер земельного участка в Молдове. Пример отчёта с площадью, назначением, кадастровой стоимостью и строениями на карте.",
    intro: "Поиск помогает найти кадастровый номер по адресу и проверить данные об участке и строениях. Ниже приведён пример отчёта об участке площадью 903 м² с тремя строениями по адресу Кишинёв, ул. Одесская, 52.",
    snapshot: "Данные проверены 7 декабря 2026 года. Чтобы получить актуальные сведения, начните новый поиск.",
  },
  en: {
    title: "Land cadastral number lookup in Moldova",
    heading: "Cadastral numbers for land and buildings",
    address: "52 Odesa Street, Chișinău",
    footprintSketchLabel: "Building sketch. Approximate heights.",
    description: "See how to look up a land cadastral number in Moldova. The sample report shows land area, registered use, cadastral value and building outlines on a map.",
    intro: "Look up a cadastral number by address to see records for the land and its buildings. This sample report shows what a lookup returns for a 903 m² plot with three buildings at 52 Odesa Street, Chișinău.",
    snapshot: "Data checked on 7 December 2026. Start a new search for up-to-date information.",
  },
};

const apartmentCopy = {
  ro: {
    title: "Exemplu de raport cadastral – Apartament",
    address: "mun. Chișinău, str. Alecu Russo 59/4, ap. 81",
    buildingAddress: "Chișinău · str. Alecu Russo 59/4",
    description: "Exemplu gratuit de raport cadastral pentru un apartament din Moldova, cu număr cadastral, suprafață, etaj, valoare cadastrală și hartă.",
    intro: "Vezi suprafața, etajul, valoarea cadastrală și datele despre bloc.",
    snapshot: "Date consultate la 7 decembrie 2026.",
    reportLabel: "Exemplu real • Acces gratuit",
  },
  ru: {
    title: "Пример кадастрового отчёта о квартире",
    address: "мун. Кишинёв, ул. Алеку Руссо, 59/4, кв. 81",
    buildingAddress: "Кишинёв · ул. Алеку Руссо, 59/4",
    description: "Бесплатный пример кадастрового отчёта о квартире в Молдове. Кадастровый номер, площадь, этаж, кадастровая стоимость и расположение на карте.",
    intro: "Площадь, этаж, кадастровая стоимость и сведения о доме.",
    snapshot: "Данные проверены 7 декабря 2026 года.",
    reportLabel: "Реальный пример • Бесплатный доступ",
  },
  en: {
    title: "Sample cadastral report – Apartment",
    address: "Apartment 81, 59/4 Alecu Russo Street, Chișinău",
    buildingAddress: "Chișinău · 59/4 Alecu Russo Street",
    description: "Free sample cadastral report for an apartment in Moldova, with its cadastral number, area, floor, assessed value and location on the map.",
    intro: "See the apartment’s area, floor, cadastral value and building details.",
    snapshot: "Data checked on 7 December 2026.",
    reportLabel: "Real example • Free access",
  },
};

export const cadastruExamples = {
  land: { paths: landPaths, copy: landCopy, mapImageName: "odesa-52" },
  apartment: { paths: apartmentPaths, copy: apartmentCopy, mapImageName: "alecu-russo-59-4" },
};

export const cadastruExampleClickSources = {
  "/cadastru": "Main Cadastru page",
};

export function findCadastruExample(pathname) {
  return Object.values(cadastruExamples).find(({ paths }) => Object.values(paths).includes(pathname));
}

export function cadastruExampleAlternates(paths) {
  return { ...paths, "x-default": paths.ro };
}

export function cadastruExampleMetadata(type, lang) {
  const example = cadastruExamples[type];
  const copy = example.copy[lang];
  const title = `${copy.title} | Catdai`;
  const { description } = copy;
  const canonical = example.paths[lang];

  return {
    title,
    description,
    alternates: { canonical, languages: cadastruExampleAlternates(example.paths) },
    openGraph: {
      title,
      description,
      url: canonical,
      siteName: "Catdai",
      type: "website",
      locale: OG_LOCALES[lang],
      alternateLocale: Object.values(OG_LOCALES).filter((locale) => locale !== OG_LOCALES[lang]),
    },
    twitter: { card: "summary", title, description },
  };
}
