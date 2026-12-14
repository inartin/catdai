import { maibProduct } from "@/lib/maib/products.mjs";
import { purchaseMessages } from "@/lib/maib/purchase.mjs";
import { toAbsoluteUrl } from "@/lib/seo";

const BRAND = "CatDai";
const MARKET = "MD";
const COLUMNS = [
  "item_id", "title", "description", "url", "brand", "seller_name", "image_url",
  "availability", "price", "target_countries", "store_country", "is_digital", "offer_id",
];

const OFFERS = [
  {
    product: "cadastru_lookup_single",
    path: "/cadastru",
    image: "/images/cadastru-result-example.png",
    englishImage: "/images/cadastru-result-example-en.png",
    detailKeys: ["cadastru.purchaseAvailabilityNote", "cadastru.pdfDisclaimer"],
    copy: {
      ro: {
        title: "Cadastru online Moldova - raport după adresă sau număr cadastral",
        description: "Caută un apartament, o casă sau un teren din Moldova după adresă ori număr cadastral. Vezi gratuit ce date sunt disponibile, apoi poți cumpăra raportul digital complet cu suprafața, valoarea cadastrală, detalii despre clădire, harta proprietății și descărcare PDF.",
      },
      ru: {
        title: "Кадастр Молдовы онлайн - отчёт по адресу или кадастровому номеру",
        description: "Найдите кадастровый номер квартиры, дома или участка в Молдове по адресу или проверьте объект по известному номеру. Предварительный поиск бесплатный. Полный онлайн-отчёт включает доступные сведения о площади, кадастровой стоимости и здании, карту объекта и скачивание PDF.",
      },
      en: {
        title: "Moldova cadastral lookup by address or cadastral number",
        description: "Look up an apartment, house or land parcel in Moldova by address or cadastral number. Preview the records for free. The full digital report includes the available property area and cadastral value, a map and a downloadable PDF.",
      },
    },
  },
  {
    product: "sale_estimate_single",
    path: "/estimeaza",
    image: "/images/example1.png",
    detailKeys: ["result.pdfDisclaimer"],
    copy: {
      ro: {
        title: "Estimare preț apartament în Chișinău și Durlești",
        description: "Află cât valorează un apartament înainte de vânzare sau cumpărare. După previzualizarea gratuită, poți cumpăra analiza completă cu prețul estimat pe m², intervalul de preț și anunțuri comparabile din Chișinău și Durlești.",
      },
      ru: {
        title: "Оценка стоимости квартиры в Кишинёве и Дурлештах",
        description: "Узнайте, сколько стоит квартира перед покупкой или продажей. После бесплатного предварительного расчёта можно купить полный анализ с ценой за м², диапазоном стоимости и похожими объявлениями в Кишинёве и Дурлештах.",
      },
    },
  },
  {
    product: "pdf_report_single",
    path: "/estimeaza",
    image: "/images/valuation-pdf-sample.png",
    detailKeys: ["result.pdfDisclaimer"],
    copy: {
      ro: {
        title: "Raport PDF de evaluare a apartamentului în Chișinău și Durlești",
        description: "Descarcă un raport CatDai cu valoarea estimată, prețul pe m² și caracteristicile apartamentului. Începe cu o estimare de vânzare sau cumpărare și alege raportul PDF din rezultat.",
      },
      ru: {
        title: "PDF-отчёт об оценке квартиры в Кишинёве и Дурлештах",
        description: "Скачайте отчёт CatDai с рыночной стоимостью квартиры, ценой за м² и характеристиками объекта. Начните с оценки для покупки или продажи и выберите PDF-отчёт на странице результата.",
      },
    },
  },
];

function csvCell(value) {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function buildChatGPTProductFeed(language) {
  const messages = purchaseMessages(language);
  const rows = [COLUMNS.join(",")];

  for (const offer of OFFERS) {
    const copy = offer.copy[language];
    if (!copy) continue;

    const product = maibProduct(offer.product);
    const details = offer.detailKeys.map((key) => messages[key]);
    const image = language === "en" && offer.englishImage ? offer.englishImage : offer.image;
    const record = {
      item_id: product.key,
      title: copy.title,
      description: [copy.description, ...details].join(" "),
      url: toAbsoluteUrl(`/${language}${offer.path}`),
      brand: BRAND,
      seller_name: BRAND,
      image_url: toAbsoluteUrl(image),
      availability: "in_stock",
      price: `${product.amount_mdl.toFixed(2)} ${product.currency_code}`,
      target_countries: MARKET,
      store_country: MARKET,
      is_digital: true,
      offer_id: product.key,
    };
    rows.push(COLUMNS.map((column) => csvCell(record[column])).join(","));
  }

  return `${rows.join("\r\n")}\r\n`;
}
