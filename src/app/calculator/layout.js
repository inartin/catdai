import { LanguageProvider } from "@/context/LanguageContext";
import { getRequestLanguage } from "@/lib/request-language";
import { localizedPublicPath, publicPageAlternates } from "@/lib/language";
import ro from "@/locales/ro.json";
import ru from "@/locales/ru.json";

const translations = { ro, ru };

async function getCalculatorLanguage() {
  return (await getRequestLanguage()) === "ru" ? "ru" : "ro";
}

export async function generateMetadata() {
  const lang = await getCalculatorLanguage();
  const title = translations[lang]["calculator.pageTitle"];

  return {
    title: `${title} | Catdai`,
    description: translations[lang]["calculator.metaDescription"],
    alternates: {
      canonical: localizedPublicPath("/calculator", lang),
      languages: publicPageAlternates("/calculator"),
    },
  };
}

export default async function CalculatorLayout({ children }) {
  const lang = await getCalculatorLanguage();
  return <LanguageProvider key={lang} initialLang={lang}>{children}</LanguageProvider>;
}
