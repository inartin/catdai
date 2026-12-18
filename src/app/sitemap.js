import { supabaseAdmin } from "@/lib/supabase-admin";
import { auctionsConfigured } from "@/lib/auctions-api";
import { getCanonicalSiteUrl } from "@/lib/seo";
import { BILINGUAL_PUBLIC_PATHS, cadastruLanguageAlternates, localizedPublicPath, publicPageAlternates } from "@/lib/language";
import { cadastruExampleAlternates, cadastruExamples } from "@/lib/cadastru-example";
import { fetchPublishedNewsPosts, hasRussianNewsTranslation } from "@/lib/news-posts";

export const revalidate = 3600;

const INDEXABLE_STATIC_PATHS = [
  "/ro/cadastru",
  "/ru/cadastru",
  "/en/cadastru",
  "/ro/cumparare-sau-chirie",
  "/ru/cumparare-sau-chirie",
  "/en/cumparare-sau-chirie",
  "/about",
  "/terms",
  "/privacy",
  "/refund",
  "/ro/faq",
  "/ru/faq",
  "/ro/preturi-apartamente/chisinau/botanica",
  "/ru/ceny-kvartir/kishinev/botanika",
  "/ro/preturi-apartamente/chisinau/botanica-constructii-noi",
  "/ru/ceny-kvartir/kishinev/botanika-novostroy",
];

export default async function sitemap() {
  const siteUrl = getCanonicalSiteUrl();

  const absoluteAlternates = (paths) => Object.fromEntries(
    Object.entries(paths).map(([language, path]) => [language, `${siteUrl}${path}`])
  );
  const auctionPaths = auctionsConfigured() ? ["/ro/licitatii", "/ru/licitatii", "/en/licitatii"] : [];
  const entries = [...INDEXABLE_STATIC_PATHS, ...auctionPaths].map((path) => ({
    url: `${siteUrl}${path}`,
    lastModified: new Date(),
    ...(/^\/(ro|ru|en)\/(cadastru|cumparare-sau-chirie|licitatii)$/.test(path) ? {
      alternates: { languages: absoluteAlternates(cadastruLanguageAlternates(path.replace(/^\/(ro|ru|en)/, ""))) },
    } : {}),
  }));

  for (const path of BILINGUAL_PUBLIC_PATHS) {
    const languages = absoluteAlternates(publicPageAlternates(path));
    entries.push(...[languages.ro, languages.ru].map((url) => ({ url, alternates: { languages } })));
  }

  const newsLanguages = absoluteAlternates(publicPageAlternates("/noutati"));
  entries.push(...[newsLanguages.ro, newsLanguages.ru].map((url) => ({ url, alternates: { languages: newsLanguages } })));

  for (const { paths } of Object.values(cadastruExamples)) {
    const languages = absoluteAlternates(cadastruExampleAlternates(paths));
    entries.push(...Object.values(paths).map((path) => ({
      url: `${siteUrl}${path}`,
      alternates: { languages },
    })));
  }

  try {
    const { data, error } = await supabaseAdmin
      .from("shared_links")
      .select("slug, created_at")
      .not("slug", "is", null);

    if (!error && data?.length) {
      const dynamicEntries = data
        .filter((entry) => entry.slug)
        .map((entry) => ({
          url: `${siteUrl}/imobil/${entry.slug}`,
          lastModified: entry.created_at ? new Date(entry.created_at) : new Date(),
        }));

      entries.push(...dynamicEntries);
    }
  } catch (error) {
    console.error("[sitemap] shared links failed:", error);
  }

  try {
    const posts = await fetchPublishedNewsPosts({ includeCounts: false });
    const newsEntries = posts.flatMap((post) => {
      const path = `/noutati/${post.slug}`;
      const lastModified = new Date(post.created_at);
      if (!hasRussianNewsTranslation(post)) {
        return [{ url: `${siteUrl}${localizedPublicPath(path, "ro")}`, lastModified }];
      }
      const languages = absoluteAlternates(publicPageAlternates(path));
      return [languages.ro, languages.ru].map((url) => ({ url, lastModified, alternates: { languages } }));
    });

    entries.push(...newsEntries);
  } catch (error) {
    console.error("[sitemap] news failed:", error);
  }

  return entries;
}
