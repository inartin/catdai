"use client";

import Footer from "@/components/Footer";
import Navbar from "@/components/Navbar";
import NewsViewCount from "@/components/NewsViewCount";
import AuthRequiredModal from "@/components/AuthRequiredModal";
import NewsArticleContent from "./NewsArticleContent";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useTranslation } from "@/context/LanguageContext";
import { supabase } from "@/lib/supabase";
import { recordNewsView } from "@/lib/news-view-tracking";
import { localizedPublicPath } from "@/lib/language";

function fmtDate(value, lang) {
  if (!value) return "";
  return new Date(value).toLocaleDateString(lang === "ru" ? "ru-RU" : "ro-RO", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function upvoteCount(value) {
  return Number.isFinite(Number(value)) ? Number(value) : 0;
}

export default function NewsPostPageContent({ post, latestNewsPosts, articleHtml, jsonLdHtml }) {
  const { lang, t } = useTranslation();
  const { session, loading: authLoading, clearAuthError } = useAuth();
  const [openImage, setOpenImage] = useState(null);
  const closeImageButtonRef = useRef(null);
  const [count, setCount] = useState(() => upvoteCount(post.upvote_count));
  const [views, setViews] = useState(() => ({ postId: post.id, count: post.view_count }));
  const [upvoted, setUpvoted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [upvoteMessage, setUpvoteMessage] = useState("");
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    function recordView() {
      if (document.visibilityState !== "visible") return;
      document.removeEventListener("visibilitychange", recordView);
      recordNewsView(post.id)
        .then((payload) => {
          if (payload && !cancelled) setViews({ postId: post.id, count: payload.count });
        })
        .catch(() => {});
    }
    document.addEventListener("visibilitychange", recordView);
    recordView();
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", recordView);
    };
  }, [post.id]);

  useEffect(() => {
    if (!openImage) return undefined;

    const previousFocus = document.activeElement;
    function handleImageKeyDown(event) {
      if (event.key === "Escape") setOpenImage(null);
      if (event.key === "Tab") event.preventDefault();
    }

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleImageKeyDown);
    closeImageButtonRef.current?.focus();

    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleImageKeyDown);
      previousFocus?.focus();
    };
  }, [openImage]);

  useEffect(() => {
    setCount(upvoteCount(post.upvote_count));
    setUpvoted(false);
  }, [post.id, post.upvote_count]);

  useEffect(() => {
    if (authLoading || !session?.access_token) return;

    let cancelled = false;
    fetch(`/api/news/upvotes?post_id=${encodeURIComponent(post.id)}`, {
      headers: { Authorization: `Bearer ${session.access_token}` },
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => {
        if (!payload || cancelled) return;
        setCount(upvoteCount(payload.count));
        setUpvoted(!!payload.upvoted);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [authLoading, post.id, session?.access_token]);

  async function submitUpvote(accessToken) {
    const response = await fetch("/api/news/upvotes", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ post_id: post.id, access_token: accessToken }),
    });
    const payload = await response.json().catch(() => ({}));
    return { response, payload };
  }

  async function handleUpvote() {
    setUpvoteMessage("");

    const { data: freshSessionData } = await supabase.auth.getSession();
    const accessToken = freshSessionData?.session?.access_token || session?.access_token;

    if (!accessToken) {
      clearAuthError();
      setIsAuthModalOpen(true);
      return;
    }

    if (upvoted || isSubmitting) return;

    setIsSubmitting(true);
    try {
      let { response, payload } = await submitUpvote(accessToken);

      if (!response.ok) {
        if (response.status === 401) {
          const { data: refreshedSessionData } = await supabase.auth.refreshSession();
          const refreshedAccessToken = refreshedSessionData?.session?.access_token;

          if (refreshedAccessToken) {
            ({ response, payload } = await submitUpvote(refreshedAccessToken));
          }

          if (response.status === 401) {
            setUpvoteMessage(t("news.upvoteFailed"));
            return;
          }
        }

        if (!response.ok) {
          setUpvoteMessage(payload?.error || t("news.upvoteFailed"));
          return;
        }
      }

      if (!response.ok) {
        setUpvoteMessage(payload?.error || t("news.upvoteFailed"));
        return;
      }

      setCount(upvoteCount(payload.count));
      setUpvoted(true);
    } catch {
      setUpvoteMessage(t("news.upvoteFailed"));
    } finally {
      setIsSubmitting(false);
    }
  }

  function openArticleImage(event) {
    const image = event.target.closest?.(".news-content img");
    if (!image) return;

    setOpenImage({
      src: image.currentSrc || image.src,
      alt: image.alt || post.title,
    });
  }

  return (
    <div className="min-h-screen flex flex-col bg-gray-50">
      <Navbar />
      <main className="flex-1">
        <div className="mx-auto grid w-full max-w-6xl gap-8 px-4 py-7 sm:px-6 sm:py-12 lg:grid-cols-[minmax(0,1fr)_340px] lg:py-14">
          <article className="min-w-0">
            <script
              type="application/ld+json"
              dangerouslySetInnerHTML={{ __html: jsonLdHtml }}
            />

            <Link
              href={localizedPublicPath("/noutati", lang)}
              className="group mb-4 flex w-fit items-center gap-1.5 text-gray-500 transition-colors hover:text-gray-700"
            >
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5 transition-transform group-hover:-translate-x-0.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M19 12H5M12 19l-7-7 7-7" />
              </svg>
              <span className="text-sm font-medium">{t("news.back")}</span>
            </Link>

            <header className={`grid items-start gap-3 sm:gap-x-6${post.cover_image_url ? " grid-cols-[minmax(0,1fr)_6.5rem] sm:grid-cols-[minmax(0,1fr)_11rem] sm:grid-rows-[auto_1fr] lg:grid-cols-[minmax(0,1fr)_12rem]" : ""}`}>
              <h1 className="col-span-full text-2xl leading-tight font-extrabold wrap-anywhere text-balance tracking-tight text-gray-950 sm:col-span-1 sm:text-3xl lg:text-[2rem]">
                {post.title}
              </h1>

              <div className="self-center sm:self-start">
                <div className="flex flex-wrap items-center gap-2 sm:gap-x-3">
                  <time
                    dateTime={post.created_at}
                    className={`text-sm font-medium text-gray-500${post.cover_image_url ? " max-sm:basis-full" : ""}`}
                  >
                    {fmtDate(post.created_at, lang)}
                  </time>
                  <button
                    type="button"
                    onClick={handleUpvote}
                    disabled={isSubmitting || upvoted}
                    className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-3.5 py-2 text-sm font-semibold transition-colors ${
                      upvoted
                        ? "cursor-default border-primary/20 bg-primary/10 text-primary"
                        : "cursor-pointer border-gray-200 bg-white text-gray-700 hover:border-primary/30 hover:bg-primary/5 hover:text-primary"
                    } disabled:opacity-80`}
                    aria-pressed={upvoted}
                    aria-label={upvoted ? t("news.upvoted") : t("news.upvote")}
                  >
                    <span aria-hidden="true" className="text-base leading-none">👍</span>
                    <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
                      {count}
                    </span>
                  </button>
                  <NewsViewCount
                    count={views.postId === post.id ? views.count : post.view_count}
                    label={t("news.uniqueViews")}
                    className="min-h-10 rounded-full border border-gray-200 bg-white px-3.5 py-2 text-sm"
                  />
                </div>
                {upvoteMessage && (
                  <p className="mt-2 text-sm font-medium text-amber-700">{upvoteMessage}</p>
                )}
              </div>

              {post.cover_image_url && (
                <button
                  type="button"
                  aria-label={t("news.expandCover")}
                  aria-haspopup="dialog"
                  onClick={() => setOpenImage({ src: post.cover_image_url, alt: post.title })}
                  className="h-24 w-full cursor-zoom-in overflow-hidden rounded-xl border border-gray-200 bg-white transition-colors hover:border-primary/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:col-start-2 sm:row-span-2 sm:row-start-1 sm:h-36 lg:h-40"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={post.cover_image_url} alt="" className="block size-full object-contain" />
                </button>
              )}
            </header>

            <NewsArticleContent articleHtml={articleHtml} onImageClick={openArticleImage} lang={lang} />
          </article>

          {latestNewsPosts.length > 0 && (
            <aside className="lg:pt-9">
              <section className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
                <div className="border-b border-gray-100 p-6 sm:p-8">
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-semibold text-gray-900">{t("news.latestTitle")}</h2>
                    <span className="shrink-0 rounded-lg bg-primary/10 px-3 py-1.5 text-sm font-bold text-primary">
                      {latestNewsPosts.length}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-gray-400">{t("news.latestSubtitle")}</p>

                  <div className="mt-5 space-y-3">
                    {latestNewsPosts.map((entry) => (
                      <Link
                        key={entry.id}
                        href={localizedPublicPath(`/noutati/${entry.slug}`, lang)}
                        className="group block rounded-xl border border-gray-100 p-3 transition-colors hover:border-primary/30 hover:bg-primary/5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-400">
                          <p>{fmtDate(entry.created_at, lang)}</p>
                          <div className="flex items-center gap-2">
                            <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-gray-500">
                              <svg
                                viewBox="0 0 24 24"
                                className="h-3.5 w-3.5"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2.2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                aria-hidden="true"
                              >
                                <path d="M12 5v14M5 12l7-7 7 7" />
                              </svg>
                              {upvoteCount(entry.upvote_count)}
                            </span>
                            <NewsViewCount count={entry.view_count} label={t("news.uniqueViews")} />
                          </div>
                        </div>
                        <h3 className="mt-1 text-sm font-semibold leading-snug text-gray-900 group-hover:text-primary">
                          {entry.title}
                        </h3>
                      </Link>
                    ))}
                  </div>
                </div>
              </section>
            </aside>
          )}
        </div>
      </main>
      {openImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={openImage.alt}
          onClick={() => setOpenImage(null)}
        >
          <button
            ref={closeImageButtonRef}
            type="button"
            aria-label={t("news.closeImage")}
            onClick={() => setOpenImage(null)}
            className="absolute right-4 top-4 rounded-full bg-white/10 px-3 py-1.5 text-2xl leading-none text-white transition-colors hover:bg-white/20"
          >
            ×
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={openImage.src}
            alt={openImage.alt}
            className="max-h-[92vh] max-w-[96vw] object-contain"
            onClick={(event) => event.stopPropagation()}
          />
        </div>
      )}
      <AuthRequiredModal
        open={isAuthModalOpen}
        showCopy={false}
        onClose={() => setIsAuthModalOpen(false)}
      />
      <Footer />
    </div>
  );
}
