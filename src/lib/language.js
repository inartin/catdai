export const LANGUAGES = ["ro", "ru", "en"];
export const OG_LOCALES = { ro: "ro_MD", ru: "ru_MD", en: "en_GB" };

export function normalizeLanguage(value) {
  return LANGUAGES.includes(value) ? value : "ro";
}

export function cadastruLanguageAlternates(path = "/cadastru") {
  return { ro: `/ro${path}`, ru: `/ru${path}`, en: `/en${path}`, "x-default": `/ro${path}` };
}

export const BILINGUAL_PUBLIC_PATHS = [
  "/", "/estimeaza", "/evaluare", "/calculator", "/alerts", "/pricing", "/verifica-anunt",
];

export function publicPageAlternates(path) {
  const ro = ["/", "/calculator", "/pricing", "/verifica-anunt"].includes(path) ? path : `/ro${path}`;
  const ru = path === "/" ? "/ru" : `/ru${path}`;
  return { ro, ru, "x-default": ro };
}

export function localizedPublicPath(path, lang) {
  const alternates = publicPageAlternates(path);
  return lang === "ru" ? alternates.ru : alternates.ro;
}
