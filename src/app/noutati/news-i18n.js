import { getUrlLanguage } from "@/lib/request-language";
import ro from "@/locales/ro.json";
import ru from "@/locales/ru.json";

export const translations = { ro, ru };

export async function getNewsRequestLanguage() {
  return (await getUrlLanguage()) === "ru" ? "ru" : "ro";
}
