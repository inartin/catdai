import { LanguageProvider } from "@/context/LanguageContext";
import { getRequestLanguage } from "@/lib/request-language";
import { localizedPublicPath, publicPageAlternates } from "@/lib/language";
import ro from "@/locales/ro.json";
import ru from "@/locales/ru.json";

const translations = { ro, ru };

async function getEstimateLanguage() {
  return (await getRequestLanguage()) === "ru" ? "ru" : "ro";
}

export async function generateMetadata() {
  const lang = await getEstimateLanguage();
  const title = translations[lang]["estimeaza.metaTitle"];

  return {
    title: `${title} | Catdai`,
    description: translations[lang]["estimeaza.metaDescription"],
    alternates: {
      canonical: localizedPublicPath("/estimeaza", lang),
      languages: publicPageAlternates("/estimeaza"),
    },
  };
}

export default async function EstimeazaLayout({ children }) {
  const lang = await getEstimateLanguage();
  return <LanguageProvider key={lang} initialLang={lang}>{children}</LanguageProvider>;
}
