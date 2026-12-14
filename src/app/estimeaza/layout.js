import { LanguageProvider } from "@/context/LanguageContext";
import { getRequestLanguage } from "@/lib/request-language";
import ro from "@/locales/ro.json";
import ru from "@/locales/ru.json";

const translations = { ro, ru };

async function getEstimateLanguage() {
  return (await getRequestLanguage()) === "ru" ? "ru" : "ro";
}

export async function generateMetadata() {
  const lang = await getEstimateLanguage();
  const title = translations[lang]["estimeaza.pageTitle"];

  return {
    title: `${title} | Catdai`,
    alternates: {
      canonical: `/${lang}/estimeaza`,
      languages: {
        ro: "/ro/estimeaza",
        ru: "/ru/estimeaza",
        "x-default": "/ro/estimeaza",
      },
    },
  };
}

export default async function EstimeazaLayout({ children }) {
  const lang = await getEstimateLanguage();
  return <LanguageProvider key={lang} initialLang={lang}>{children}</LanguageProvider>;
}
