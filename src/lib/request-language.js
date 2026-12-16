import { cookies, headers } from "next/headers";
import { LANGUAGES, normalizeLanguage } from "@/lib/language";

export async function getUrlLanguage() {
  const lang = (await headers()).get("x-catdai-lang");
  return LANGUAGES.includes(lang) ? lang : undefined;
}

export async function getRequestLanguage() {
  const [urlLang, cookieStore] = await Promise.all([getUrlLanguage(), cookies()]);
  return urlLang || normalizeLanguage(cookieStore.get("catdai-lang")?.value);
}
