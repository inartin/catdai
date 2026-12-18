import NewsPostPageContent from "@/app/noutati/[slug]/NewsPostPageContent";
import { getNewsRequestLanguage } from "@/app/noutati/news-i18n";
import { getNewsExcerpt, getTextFromNewsHtml, sanitizeNewsHtml } from "@/lib/news-content";
import { fetchPublishedNewsPostBySlug, fetchPublishedNewsPosts, hasRussianNewsTranslation, localizeNewsPost } from "@/lib/news-posts";
import { serializeJsonLd, toAbsoluteUrl } from "@/lib/seo";
import { localizedPublicPath, publicPageAlternates } from "@/lib/language";
import { notFound, redirect } from "next/navigation";

export const dynamic = "force-dynamic";

const analysisCoverPath = "/news/chisinau-preturi-2026/coperta-analiza-chisinau";

function getSocialCover(post, lang) {
  const cover = post.cover_image_url?.trim();
  if (!cover) return undefined;

  const analysisCover = `${analysisCoverPath}.png`;
  if (cover === analysisCover || cover === `https://catdai.md${analysisCover}`) {
    return {
      url: toAbsoluteUrl(`${analysisCoverPath}-social.jpg`),
      type: "image/jpeg",
      width: 1200,
      height: 630,
      alt: lang === "ru"
        ? "В Кишинёве агентства в целом просили на 10,4% больше за м², а за сопоставимые квартиры - на 2,3% больше."
        : "În Chișinău, agențiile cereau cu 10,4% mai mult pe m² în ansamblu și cu 2,3% mai mult la apartamente comparabile.",
    };
  }

  try {
    const url = new URL(toAbsoluteUrl(cover));
    if (["https:", "http:"].includes(url.protocol)) return { url: url.href, alt: post.title };
  } catch {
    return undefined;
  }
}

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const [lang, original] = await Promise.all([
    getNewsRequestLanguage(),
    fetchPublishedNewsPostBySlug(slug),
  ]);

  if (!original) {
    return {
      title: `${lang === "ru" ? "Новость недоступна" : "Noutate indisponibilă"} | CatDai`,
      robots: {
        index: false,
        follow: false,
      },
    };
  }

  const hasRussian = hasRussianNewsTranslation(original);
  const articleLang = lang === "ru" && hasRussian ? "ru" : "ro";
  const post = localizeNewsPost(original, articleLang);
  const basePath = `/noutati/${post.slug}`;
  const path = localizedPublicPath(basePath, articleLang);
  const description = getNewsExcerpt(post.description);
  const cover = getSocialCover(post, articleLang);
  const images = cover ? [cover] : undefined;

  return {
    title: `${post.title} | CatDai`,
    description,
    alternates: {
      canonical: path,
      ...(hasRussian ? { languages: publicPageAlternates(basePath) } : {}),
    },
    openGraph: {
      title: post.title,
      description,
      url: path,
      siteName: "CatDai",
      type: "article",
      locale: articleLang === "ru" ? "ru_MD" : "ro_MD",
      publishedTime: post.created_at,
      images,
    },
    twitter: {
      card: cover ? "summary_large_image" : "summary",
      title: post.title,
      description,
      images,
    },
  };
}

export default async function NewsPostPage({ params }) {
  const { slug } = await params;
  const [lang, original, allNewsPosts] = await Promise.all([
    getNewsRequestLanguage(),
    fetchPublishedNewsPostBySlug(slug),
    fetchPublishedNewsPosts(),
  ]);

  if (!original) notFound();
  if (lang === "ru" && !hasRussianNewsTranslation(original)) {
    redirect(localizedPublicPath(`/noutati/${original.slug}`, "ro"));
  }
  const post = localizeNewsPost(original, lang);

  const latestNewsPosts = allNewsPosts
    .filter((entry) => entry.slug !== post.slug && (lang !== "ru" || hasRussianNewsTranslation(entry)))
    .slice(0, 5)
    .map((entry) => localizeNewsPost(entry, lang));
  const postUrl = toAbsoluteUrl(localizedPublicPath(`/noutati/${post.slug}`, lang));
  const articleHtml = sanitizeNewsHtml(post.description);
  const articleText = getTextFromNewsHtml(articleHtml);
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: post.title,
    description: articleText,
    inLanguage: lang,
    datePublished: post.created_at,
    dateModified: post.created_at,
    mainEntityOfPage: postUrl,
    url: postUrl,
    publisher: {
      "@type": "Organization",
      name: "CatDai",
      url: toAbsoluteUrl("/"),
    },
    image: post.cover_image_url ? [post.cover_image_url] : undefined,
  };

  return (
    <NewsPostPageContent
      post={post}
      latestNewsPosts={latestNewsPosts}
      articleHtml={articleHtml}
      jsonLdHtml={serializeJsonLd(jsonLd)}
    />
  );
}
