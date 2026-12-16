import { cookies, headers } from "next/headers";
import { localizedPublicPath, publicPageAlternates } from "@/lib/language";
import ro from "@/locales/ro.json";
import ru from "@/locales/ru.json";

const translations = { ro, ru };

export async function generateMetadata() {
  const urlLang = (await headers()).get("x-catdai-lang");
  const cookieLang = (await cookies()).get("catdai-lang")?.value;
  const lang = translations[urlLang] ? urlLang : cookieLang;
  const title = translations[lang]?.["alerts.pageTitle"] || ro["alerts.pageTitle"];
  const canonicalLang = lang === "ru" ? "ru" : "ro";

  return {
    title: `${title} | Catdai`,
    description: translations[canonicalLang]["alerts.metaDescription"],
    alternates: {
      canonical: localizedPublicPath("/alerts", canonicalLang),
      languages: publicPageAlternates("/alerts"),
    },
  };
}

export default function AlertsLayout({ children }) {
  return children;
}
