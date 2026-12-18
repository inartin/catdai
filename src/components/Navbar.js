"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { findCadastruExample } from "@/lib/cadastru-example";
import { BILINGUAL_PUBLIC_PATHS, localizedPublicPath } from "@/lib/language";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "@/context/LanguageContext";
import { useAuth } from "@/context/AuthContext";
import LoginButton from "@/components/LoginButton";
import AlertIcon from "@/components/icons/AlertIcon";
import CloseIcon from "@/components/icons/CloseIcon";
import MenuIcon from "@/components/icons/MenuIcon";
import Tooltip from "@/components/Tooltip";
import { formatLocalizedDate, normalizeLocalizedDateText } from "@/lib/localized-date";
import catdaiLogo from "../../public/logo/catdai-web.webp";

const NOTIFICATION_POLL_INTERVAL_MS = 60_000;

export const GO_HOME_EVENT = "catdai-go-home";

export function emitGoHome() {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(GO_HOME_EVENT));
}

function NotificationButton({ disabled = false, open, unreadCount, onClick, t }) {
  return (
    <button
      type="button"
      aria-controls="notification-sidebar"
      aria-expanded={open}
      aria-label={t("notifications.open")}
      disabled={disabled}
      onClick={onClick}
      className={`relative inline-flex h-9 w-9 items-center justify-center rounded-lg border transition-colors ${
        open && !disabled
          ? "border-primary bg-primary-light text-primary-dark"
          : disabled
            ? "cursor-not-allowed border-control-border bg-surface-muted text-gray-300"
            : "border-control-border bg-surface-muted text-secondary hover:border-control-border-hover hover:bg-surface-hover hover:text-heading"
      }`}
    >
      <AlertIcon size={18} />
      {unreadCount > 0 && (
        <span className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full border-2 border-surface bg-red-500">
          <span className="sr-only">{t("notifications.unreadCount", { count: unreadCount })}</span>
        </span>
      )}
    </button>
  );
}

function formatNotificationTime(value, lang) {
  return formatLocalizedDate(value, lang, {
    day: "2-digit",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function LanguageSelector({ lang, includeEnglish, onChange, label }) {
  const selectorRef = useRef(null);
  const languages = includeEnglish ? ["ro", "ru", "en"] : ["ro", "ru"];

  useEffect(() => {
    const closeOutside = (event) => {
      const selector = selectorRef.current;
      if (selector && !selector.contains(event.target)) selector.open = false;
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, []);

  return (
    <details
      ref={selectorRef}
      className="group relative shrink-0"
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !event.currentTarget.open) return;
        event.stopPropagation();
        event.currentTarget.open = false;
        event.currentTarget.querySelector("summary")?.focus();
      }}
    >
      <summary
        aria-label={`${label}: ${lang.toUpperCase()}`}
        className="inline-flex h-9 cursor-pointer list-none items-center rounded-lg border border-control-border bg-surface-muted px-2.5 text-sm font-medium text-body transition-colors hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary group-open:rounded-l-none [&::-webkit-details-marker]:hidden"
      >
        {lang.toUpperCase()}
      </summary>
      <div role="group" aria-label={label} className="absolute right-full top-0 z-10 flex h-9 items-center rounded-l-lg border border-r-0 border-control-border bg-surface p-0.5 shadow-sm">
        {languages.filter((language) => language !== lang).map((language) => (
          <button
            key={language}
            type="button"
            onClick={() => {
              selectorRef.current.open = false;
              onChange(language);
            }}
            className="h-full cursor-pointer rounded-md px-3 text-sm font-medium text-secondary transition-colors hover:bg-surface-hover hover:text-heading focus-visible:outline-2 focus-visible:outline-primary"
          >
            {language.toUpperCase()}
          </button>
        ))}
      </div>
    </details>
  );
}

function NotificationSidebar({ open, notifications, onClear, onClose, loading, lang, t }) {
  const unreadCount = notifications.filter((notification) => !notification.read_at).length;

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60]">
      <button
        type="button"
        aria-label={t("notifications.close")}
        className="absolute inset-0 h-full w-full cursor-default bg-gray-950/20"
        onClick={onClose}
      />
      <aside
        id="notification-sidebar"
        aria-label={t("notifications.title")}
        className="absolute right-0 top-0 flex h-full w-full max-w-md flex-col border-l border-control-border bg-surface shadow-2xl sm:w-[420px]"
      >
        <div className="flex items-start justify-between gap-4 border-b border-divider px-5 py-5">
          <div>
            <p className="text-lg font-semibold text-emphasis">{t("notifications.title")}</p>
            <p className="mt-1 text-sm text-muted">
              {unreadCount > 0
                ? t("notifications.unreadSummary", { count: unreadCount })
                : t("notifications.noUnread")}
            </p>
          </div>
          <button
            type="button"
            aria-label={t("notifications.close")}
            onClick={onClose}
            className="inline-flex h-9 w-9 flex-none items-center justify-center rounded-lg border border-control-border bg-surface-muted text-secondary transition-colors hover:border-control-border-hover hover:bg-surface-hover hover:text-heading"
          >
            <CloseIcon size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4">
          {notifications.length > 0 ? (
            <div className="space-y-3">
              {notifications.map((notification) => (
                <article
                  key={notification.id}
                  className={`rounded-lg border p-4 ${
                    !notification.read_at
                      ? "border-primary/30 bg-primary-light"
                      : "border-control-border bg-surface"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={`mt-1.5 h-2.5 w-2.5 flex-none rounded-full ${
                        !notification.read_at ? "bg-primary" : "bg-gray-300"
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-3">
                        <h2 className="text-sm font-semibold text-emphasis">{notification.title}</h2>
                        <span
                          className={`rounded-full px-2 py-1 text-[11px] font-semibold leading-none ${
                            !notification.read_at
                              ? "bg-surface text-primary-dark"
                              : "bg-surface-hover text-muted"
                          }`}
                        >
                          {!notification.read_at ? t("notifications.unread") : t("notifications.read")}
                        </span>
                      </div>
                      <p className="mt-1 whitespace-pre-line text-sm leading-5 text-secondary">
                        {normalizeLocalizedDateText(notification.body, lang)}
                      </p>
                      <time className="mt-3 block text-xs font-medium text-subtle">
                        {formatNotificationTime(notification.created_at, lang)}
                      </time>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ) : loading ? (
            <div className="flex h-full min-h-72 flex-col items-center justify-center rounded-lg border border-dashed border-control-border px-6 text-center">
              <p className="text-sm font-semibold text-emphasis">{t("notifications.loading")}</p>
            </div>
          ) : (
            <div className="flex h-full min-h-72 flex-col items-center justify-center rounded-lg border border-dashed border-control-border px-6 text-center">
              <p className="text-sm font-semibold text-emphasis">{t("notifications.emptyTitle")}</p>
              <p className="mt-2 text-sm leading-5 text-muted">{t("notifications.emptyBody")}</p>
            </div>
          )}
        </div>

        <div className="border-t border-divider px-5 py-4">
          <button
            type="button"
            onClick={onClear}
            disabled={notifications.length === 0 || loading}
            className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-gray-950 px-4 text-sm font-semibold text-white transition-colors hover:bg-gray-800 disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-muted"
          >
            {t("notifications.clear")}
          </button>
        </div>
      </aside>
    </div>
  );
}

export default function Navbar({ showControls = true, homeHref, compact = false }) {
  const pathname = usePathname();
  const router = useRouter();
  const { lang, setLang, t } = useTranslation();
  const { isAuthenticated, loading, session } = useAuth();
  const mobileMenuRef = useRef(null);
  const [mobileMenuPath, setMobileMenuPath] = useState(null);
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const mobileMenuOpen = showControls && mobileMenuPath === pathname;
  const notificationDisabled = loading || !isAuthenticated;
  const effectiveNotificationOpen = isAuthenticated && notificationOpen;
  const unreadNotificationCount = notifications.filter((notification) => !notification.read_at).length;
  const basePath = pathname.replace(/^\/(ro|ru|en)(?=\/|$)/, "") || "/";
  const resolvedHomeHref = homeHref ?? localizedPublicPath("/", lang);
  const estimateHref = localizedPublicPath("/estimeaza", lang);
  const calculatorHref = localizedPublicPath("/calculator", lang);
  const pricingHref = localizedPublicPath("/pricing", lang);
  const cadastruHref = `/${lang}/cadastru`;
  const isCadastruPath = pathname === "/cadastru" || /^\/(ro|ru|en)\/cadastru\/?$/.test(pathname);
  const isCadastruRoute = /^\/(?:(?:ro|ru|en)\/)?(?:cadastru(?:\/|$)|c\/)/.test(pathname);
  const isBuyRentRoute = /^\/(?:(?:ro|ru|en)\/)?cumparare-sau-chirie\/?$/.test(pathname);
  const isAuctionsRoute = /^\/(?:(?:ro|ru|en)\/)?licitatii(?:\/|$)/.test(pathname);
  const isNewsRoute = /^\/noutati(?:\/|$)/.test(basePath);
  const localizedRoute = isCadastruRoute || isBuyRentRoute || isAuctionsRoute;
  const isCalculatorPath = basePath === "/calculator";
  const isPricingPath = basePath === "/pricing";

  const handleLogoClick = (e) => {
    if (pathname === resolvedHomeHref) {
      e.preventDefault();
      emitGoHome();
      router.replace(resolvedHomeHref);
    }
  };

  const handleLangChange = (nextLang) => {
    setLang(nextLang);
    setMobileMenuPath(null);

    const example = findCadastruExample(pathname);
    if (example) {
      const target = example.paths[nextLang];
      if (pathname !== target) window.location.assign(`${target}${window.location.search}${window.location.hash}`);
    } else if (localizedRoute || isNewsRoute || basePath === "/faq" || BILINGUAL_PUBLIC_PATHS.includes(basePath)) {
      const target = localizedRoute || basePath === "/faq"
        ? `/${nextLang}${basePath}`
        : localizedPublicPath(basePath, nextLang);
      // These URLs rewrite to one route. A document navigation also refreshes
      // the server layout metadata, which the client router otherwise retains.
      if (pathname !== target) window.location.assign(`${target}${window.location.search}${window.location.hash}`);
    }
  };

  useEffect(() => {
    if (!mobileMenuOpen) return;

    const onPointerDown = (event) => {
      if (mobileMenuRef.current?.contains(event.target)) return;
      setMobileMenuPath(null);
    };

    const onKeyDown = (event) => {
      if (event.key === "Escape") setMobileMenuPath(null);
    };

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (!showControls) return;
    const accessToken = session?.access_token;

    if (!isAuthenticated || !accessToken) {
      setNotifications([]);
      setNotificationOpen(false);
      return;
    }

    let cancelled = false;

    const loadNotifications = async () => {
      setNotificationsLoading(true);
      try {
        const response = await fetch("/api/notifications?limit=20", {
          cache: "no-store",
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        const payload = await response.json().catch(() => ({}));
        if (!cancelled && response.ok) {
          setNotifications(Array.isArray(payload.notifications) ? payload.notifications : []);
        }
      } finally {
        if (!cancelled) setNotificationsLoading(false);
      }
    };

    loadNotifications();
    const intervalId = window.setInterval(loadNotifications, NOTIFICATION_POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [showControls, isAuthenticated, session?.access_token]);

  const updateNotifications = useCallback(async (action, ids = []) => {
    const accessToken = session?.access_token;
    if (!accessToken) return false;

    try {
      const response = await fetch("/api/notifications", {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action, ids }),
      });
      return response.ok;
    } catch {
      return false;
    }
  }, [session?.access_token]);

  const markVisibleNotificationsRead = useCallback(() => {
    const unreadIds = notifications
      .filter((notification) => !notification.read_at)
      .map((notification) => notification.id);

    if (unreadIds.length === 0) return;

    const readAt = new Date().toISOString();
    setNotifications((current) =>
      current.map((notification) =>
        unreadIds.includes(notification.id) ? { ...notification, read_at: readAt } : notification
      )
    );
    updateNotifications("read", unreadIds);
  }, [notifications, updateNotifications]);

  const handleNotificationClose = useCallback(() => {
    markVisibleNotificationsRead();
    setNotificationOpen(false);
  }, [markVisibleNotificationsRead]);

  useEffect(() => {
    if (!showControls || !notificationOpen) return;

    const onKeyDown = (event) => {
      if (event.key === "Escape") handleNotificationClose();
    };

    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [showControls, handleNotificationClose, notificationOpen]);

  const handleNotificationToggle = () => {
    if (notificationDisabled) return;

    setMobileMenuPath(null);
    if (notificationOpen) {
      handleNotificationClose();
    } else {
      setNotificationOpen(true);
    }
  };

  const handleNotificationClear = () => {
    if (notifications.length === 0) return;
    setNotifications([]);
    updateNotifications("archive");
  };

  return (
    <>
    <header className="relative sticky top-0 z-50 border-b border-divider bg-surface">
      <div className={`max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between ${compact ? "h-12 sm:h-16" : "h-16"}`}>
        <Link
          href={resolvedHomeHref}
          aria-label={t("nav.homeAriaLabel")}
          className="flex shrink-0 items-center gap-2 whitespace-nowrap text-foreground sm:gap-3"
          onClick={handleLogoClick}
          >
          <img
            src={catdaiLogo.src}
            alt=""
            width={catdaiLogo.width}
            height={catdaiLogo.height}
            className="h-9 w-auto object-contain sm:h-11"
          />
          <span className="hidden text-base font-semibold tracking-tight min-[400px]:inline sm:text-lg">Cât Dai?</span>
          {/* <Tooltip text={t("nav.betaTooltip")}>
            <span className="inline-flex h-5 items-center rounded-full border border-control-border bg-surface-muted px-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
              beta
            </span>
          </Tooltip> */}
        </Link>

        {showControls && <div className="hidden items-center gap-1 md:flex lg:gap-3">
          <Link
            href={estimateHref}
            className={`inline-flex h-9 items-center rounded-lg px-2.5 text-sm font-medium leading-none transition-colors ${
              basePath === "/estimeaza"
                ? "bg-surface-muted text-heading"
                : "text-secondary hover:bg-surface-muted hover:text-heading"
            }`}
          >
            {t("nav.estimate")}
          </Link>
          <Link
            href={cadastruHref}
            className={`inline-flex h-9 items-center rounded-lg px-2.5 text-sm font-medium leading-none transition-colors ${
              isCadastruPath
                ? "bg-surface-muted text-heading"
                : "text-secondary hover:bg-surface-muted hover:text-heading"
            }`}
          >
            {t("nav.cadastru")}
          </Link>
          <Link
            href={`/${lang}/licitatii`}
            aria-current={isAuctionsRoute ? 'page' : undefined}
            className={`inline-flex h-9 items-center rounded-lg px-2.5 text-sm font-medium leading-none transition-colors ${
              isAuctionsRoute ? "bg-surface-muted text-heading" : "text-secondary hover:bg-surface-muted hover:text-heading"
            }`}
          >
            {t("nav.auctions")}
          </Link>
          <Link
            href={calculatorHref}
            className={`inline-flex h-9 items-center rounded-lg px-2.5 text-sm font-medium leading-none transition-colors ${
              isCalculatorPath
                ? "bg-surface-muted text-heading"
                : "text-secondary hover:bg-surface-muted hover:text-heading"
            }`}
          >
            {t("nav.calculator")}
          </Link>
          <Link
            href={pricingHref}
            className={`inline-flex h-9 items-center rounded-lg px-2.5 text-sm font-medium leading-none transition-colors ${
              isPricingPath
                ? "bg-surface-muted text-heading"
                : "text-secondary hover:bg-surface-muted hover:text-heading"
            }`}
          >
            {t("nav.pricing")}
          </Link>
          <LoginButton className="inline-flex h-9 items-center rounded-lg px-2.5 leading-none text-secondary hover:bg-surface-muted hover:text-heading" />
          <NotificationButton
            disabled={notificationDisabled}
            open={effectiveNotificationOpen}
            unreadCount={unreadNotificationCount}
            onClick={handleNotificationToggle}
            t={t}
          />
          <LanguageSelector lang={lang} includeEnglish={localizedRoute} onChange={handleLangChange} label={t("nav.langAriaLabel")} />
        </div>}

        {showControls && <div ref={mobileMenuRef} className="flex items-center gap-1.5 sm:gap-2 md:hidden">
          <Link
            href={pricingHref}
            aria-current={isPricingPath ? "page" : undefined}
            onClick={() => setMobileMenuPath(null)}
            className={`inline-flex h-9 items-center whitespace-nowrap rounded-lg border px-2.5 text-sm font-medium leading-none transition-colors hover:border-control-border-hover hover:bg-surface-hover hover:text-heading ${
              isPricingPath ? "border-control-border-hover bg-surface-hover text-heading" : "border-control-border bg-surface-muted text-body"
            }`}
          >
            {t("nav.pricing")}
          </Link>
          <LoginButton
            className="inline-flex h-9 items-center rounded-lg border border-control-border bg-surface-muted px-2.5 leading-none text-body hover:border-control-border-hover hover:bg-surface-hover hover:text-heading"
            onPress={() => setMobileMenuPath(null)}
          />
          {isAuthenticated && (
            <NotificationButton
              disabled={notificationDisabled}
              open={effectiveNotificationOpen}
              unreadCount={unreadNotificationCount}
              onClick={handleNotificationToggle}
              t={t}
            />
          )}
          <button
            type="button"
            aria-label={t("nav.menu")}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuPath((prev) => (prev === pathname ? null : pathname))}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-control-border bg-surface-muted text-secondary transition-colors hover:border-control-border-hover hover:bg-surface-hover hover:text-heading"
          >
            <MenuIcon size={18} />
          </button>

          {mobileMenuOpen && (
            <div className="absolute right-4 top-full z-50 mt-2 w-56 rounded-2xl border border-control-border bg-surface p-3 shadow-lg">
              <div className="space-y-2">
                <Link
                  href={estimateHref}
                  onClick={() => setMobileMenuPath(null)}
                  className={`flex w-full items-center rounded-xl px-3 py-2 text-left text-sm font-medium ${
                    basePath === "/estimeaza"
                      ? "bg-surface-muted text-heading"
                      : "text-body hover:bg-surface-muted hover:text-heading"
                  }`}
                >
                  {t("nav.estimate")}
                </Link>
                <Link
                  href={cadastruHref}
                  onClick={() => setMobileMenuPath(null)}
                  className={`flex w-full items-center rounded-xl px-3 py-2 text-left text-sm font-medium ${
                    isCadastruPath
                      ? "bg-surface-muted text-heading"
                      : "text-body hover:bg-surface-muted hover:text-heading"
                  }`}
                >
                  {t("nav.cadastru")}
                </Link>
                <Link
                  href={`/${lang}/licitatii`}
                  aria-current={isAuctionsRoute ? 'page' : undefined}
                  onClick={() => setMobileMenuPath(null)}
                  className={`flex w-full items-center rounded-xl px-3 py-2 text-left text-sm font-medium ${
                    isAuctionsRoute ? "bg-surface-muted text-heading" : "text-body hover:bg-surface-muted hover:text-heading"
                  }`}
                >
                  {t("nav.auctions")}
                </Link>
                <Link
                  href={calculatorHref}
                  onClick={() => setMobileMenuPath(null)}
                  className={`flex w-full items-center rounded-xl px-3 py-2 text-left text-sm font-medium ${
                    isCalculatorPath
                      ? "bg-surface-muted text-heading"
                      : "text-body hover:bg-surface-muted hover:text-heading"
                  }`}
                >
                  {t("nav.calculator")}
                </Link>
                <div className="rounded-xl border border-control-border bg-surface-muted p-1">
                  <p className="px-2 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-widest text-subtle">
                    {t("nav.langAriaLabel")}
                  </p>
                  <div role="group" aria-label={t("nav.langAriaLabel")} className="flex gap-1 rounded-lg bg-surface p-0.5">
                    {((localizedRoute) ? ["ro", "ru", "en"] : ["ro", "ru"]).map((language) => (
                      <button
                        key={language}
                        type="button"
                        onClick={() => handleLangChange(language)}
                        aria-pressed={lang === language}
                        className={`h-9 flex-1 cursor-pointer rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-primary ${lang === language ? "bg-surface-muted text-heading shadow-sm" : "text-muted hover:bg-surface-muted hover:text-heading"}`}
                      >
                        {language.toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>}
      </div>
    </header>
    {showControls && isAuthenticated && (
      <NotificationSidebar
        open={effectiveNotificationOpen}
        notifications={notifications}
        onClear={handleNotificationClear}
        onClose={handleNotificationClose}
        loading={notificationsLoading}
        lang={lang}
        t={t}
      />
    )}
    </>
  );
}
