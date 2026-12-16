import { getRequestLanguage, getUrlLanguage } from "@/lib/request-language";
import { localizedPublicPath, publicPageAlternates } from "@/lib/language";
import ro from "@/locales/ro.json";
import ru from "@/locales/ru.json";

const translations = { ro, ru };

export async function generateMetadata() {
  const [requestLang, urlLang] = await Promise.all([getRequestLanguage(), getUrlLanguage()]);
  const lang = requestLang === "ru" ? "ru" : "ro";
  const title = translations[lang]?.["pricing.pageTitle"] || ro["pricing.pageTitle"];
  const description =
    translations[lang]?.["pricing.metaDescription"] || ro["pricing.metaDescription"];

  return {
    title: `${title} | Catdai`,
    description,
    alternates: {
      canonical: localizedPublicPath("/pricing", urlLang),
      languages: publicPageAlternates("/pricing"),
    },
  };
}

export default function PricingLayout({ children }) {
  return children;
}

