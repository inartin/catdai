import NewsListPageContent from "@/app/noutati/NewsListPageContent";
import { getNewsRequestLanguage, translations } from "@/app/noutati/news-i18n";
import { fetchPublishedNewsPosts, hasRussianNewsTranslation, localizeNewsPost } from "@/lib/news-posts";
import { localizedPublicPath, publicPageAlternates } from "@/lib/language";

export async function generateMetadata() {
  const lang = await getNewsRequestLanguage();
  const canonicalPath = localizedPublicPath("/noutati", lang);
  const title = translations[lang]["news.title"];
  const description = translations[lang]["news.subtitle"];

  return {
    title: `${title} | CatDai`,
    description,
    alternates: {
      canonical: canonicalPath,
      languages: publicPageAlternates("/noutati"),
    },
    openGraph: {
      title,
      description,
      url: canonicalPath,
      siteName: "CatDai",
      type: "website",
      locale: lang === "ru" ? "ru_MD" : "ro_MD",
    },
    twitter: {
      card: "summary",
      title,
      description,
    },
  };
}

export const dynamic = "force-dynamic";

export default async function NoutatiPage() {
  const [lang, posts] = await Promise.all([getNewsRequestLanguage(), fetchPublishedNewsPosts()]);
  const newsPosts = (lang === "ru" ? posts.filter(hasRussianNewsTranslation) : posts)
    .map((post) => localizeNewsPost(post, lang));

  return <NewsListPageContent newsPosts={newsPosts} />;
}
