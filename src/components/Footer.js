"use client";

import usePaymentProvider from "@/components/usePaymentProvider";
import Link from "next/link";
import { useTranslation } from "@/context/LanguageContext";
import { localizedPublicPath } from "@/lib/language";
import TelegramIcon from "@/components/icons/TelegramIcon";
import { COOKIE_SETTINGS_EVENT } from "@/lib/google-consent.mjs";
import FooterAppearance from "@/components/FooterAppearance";
import PaymentLogos from "@/components/PaymentLogos";

function FacebookIcon() {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 16 16" width="18" height="18" fill="var(--brand-facebook)">
      <path d="M16 8.049C16 3.603 12.418 0 8 0S0 3.603 0 8.049C0 12.067 2.926 15.397 6.75 16v-5.625H4.719V8.049H6.75V6.276c0-2.017 1.194-3.131 3.022-3.131.875 0 1.79.157 1.79.157v1.98h-1.008c-.994 0-1.304.621-1.304 1.258v1.509h2.219l-.355 2.326H9.25V16C13.074 15.397 16 12.067 16 8.049z" />
    </svg>
  );
}

function ChatGPTIcon() {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 16 16" width="18" height="18" fill="currentColor">
      <path d="M14.949 6.547a3.94 3.94 0 0 0-.348-3.273 4.11 4.11 0 0 0-4.4-1.934A4.1 4.1 0 0 0 8.423.2 4.15 4.15 0 0 0 6.305.086a4.1 4.1 0 0 0-1.891.948 4.04 4.04 0 0 0-1.158 1.753 4.1 4.1 0 0 0-1.563.679A4 4 0 0 0 .554 4.72a3.99 3.99 0 0 0 .502 4.731 3.94 3.94 0 0 0 .346 3.274 4.11 4.11 0 0 0 4.402 1.933c.382.425.852.764 1.377.995.526.231 1.095.35 1.67.346 1.78.002 3.358-1.132 3.901-2.804a4.1 4.1 0 0 0 1.563-.68 4 4 0 0 0 1.14-1.253 3.99 3.99 0 0 0-.506-4.716m-6.097 8.406a3.05 3.05 0 0 1-1.945-.694l.096-.054 3.23-1.838a.53.53 0 0 0 .265-.455v-4.49l1.366.778q.02.011.025.035v3.722c-.003 1.653-1.361 2.992-3.037 2.996m-6.53-2.75a2.95 2.95 0 0 1-.36-2.01l.095.057L5.29 12.09a.53.53 0 0 0 .527 0l3.949-2.246v1.555a.05.05 0 0 1-.022.041L6.473 13.3c-1.454.826-3.311.335-4.15-1.098m-.85-6.94A3.02 3.02 0 0 1 3.07 3.949v3.785a.51.51 0 0 0 .262.451l3.93 2.237-1.366.779a.05.05 0 0 1-.048 0L2.585 9.342a2.98 2.98 0 0 1-1.113-4.094zm11.216 2.571L8.747 5.576l1.362-.776a.05.05 0 0 1 .048 0l3.265 1.86a3 3 0 0 1 1.173 1.207 2.96 2.96 0 0 1-.27 3.2 3.05 3.05 0 0 1-1.36.997V8.279a.52.52 0 0 0-.276-.445m1.36-2.015-.097-.057-3.226-1.855a.53.53 0 0 0-.53 0L6.249 6.153V4.598a.04.04 0 0 1 .019-.04L9.533 2.7a3.07 3.07 0 0 1 3.257.139c.474.325.843.778 1.066 1.303.223.526.289 1.103.191 1.664zM5.503 8.575 4.139 7.8a.05.05 0 0 1-.026-.037V4.049c0-.57.166-1.127.476-1.607s.752-.864 1.275-1.105a3.08 3.08 0 0 1 3.234.41l-.096.054-3.23 1.838a.53.53 0 0 0-.265.455zm.742-1.577 1.758-1 1.762 1v2l-1.755 1-1.762-1z" />
    </svg>
  );
}

function TwitterIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
      <path d="M23 3a10.9 10.9 0 0 1-3.14 1.53 4.48 4.48 0 0 0-7.86 3v1A10.66 10.66 0 0 1 3 4s-4 9 5 13a11.64 11.64 0 0 1-7 2c9 5 20 0 20-11.5a4.5 4.5 0 0 0-.08-.83A7.72 7.72 0 0 0 23 3z" />
    </svg>
  );
}

function YoutubeIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
      <path d="M22.54 6.42a2.78 2.78 0 0 0-1.94-2C18.88 4 12 4 12 4s-6.88 0-8.6.46a2.78 2.78 0 0 0-1.94 2A29 29 0 0 0 1 11.75a29 29 0 0 0 .46 5.33A2.78 2.78 0 0 0 3.4 19.13C5.12 19.56 12 19.56 12 19.56s6.88 0 8.6-.46a2.78 2.78 0 0 0 1.94-2 29 29 0 0 0 .46-5.25 29 29 0 0 0-.46-5.33z" />
      <polygon points="9.75 15.02 15.5 11.75 9.75 8.48 9.75 15.02" fill="var(--theme-on-accent)" />
    </svg>
  );
}

function InstagramIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="w-5 h-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
    </svg>
  );
}

const socialLinks = [
  { icon: <TelegramIcon />, label: "Telegram", href: "https://t.me/catdaimd" },
  { icon: <FacebookIcon />, label: "Facebook", href: "https://www.facebook.com/catdai.md" },
  { icon: <ChatGPTIcon />, label: "ChatGPT", href: "https://chatgpt.com/b/catdai-md" },
  // { icon: <TwitterIcon />, label: "Twitter" },
  // { icon: <YoutubeIcon />, label: "YouTube" },
  // { icon: <InstagramIcon />, label: "Instagram" },
];

export default function Footer({ checkout = false }) {
  const { lang, t } = useTranslation();
  const provider = usePaymentProvider();
  const faqHref = lang === "ru" ? "/ru/faq" : "/ro/faq";
  const cookieSettings = (
    <button type="button" onClick={() => window.dispatchEvent(new Event(COOKIE_SETTINGS_EVENT))}
      className="min-h-11 cursor-pointer text-left transition-colors hover:text-foreground">
      {t("cookies.settings")}
    </button>
  );

  if (checkout) return (
    <footer className="mt-8 border-t border-divider bg-footer-background">
      <div className="mx-auto max-w-3xl px-6 py-6">
        <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3 text-sm text-muted">
          <Link href="/terms" className="transition-colors hover:text-foreground">{t("footer.terms")}</Link>
          <Link href="/privacy" className="transition-colors hover:text-foreground">{t("footer.privacy")}</Link>
          <Link href="/refund" className="transition-colors hover:text-foreground">{t("footer.refund")}</Link>
          {cookieSettings}
          <FooterAppearance />
        </div>
        <p className="mt-4 text-center text-xs text-subtle">{t("footer.copyright")}</p>
      </div>
    </footer>
  );

  return (
    <footer className="bg-footer-background border-t border-divider mt-8">
      <div className="max-w-7xl mx-auto px-6 py-8">
        <div className="grid grid-cols-1 min-[360px]:grid-cols-2 items-start gap-x-6 gap-y-4 text-left text-sm text-muted sm:flex sm:flex-wrap sm:items-center sm:justify-center sm:gap-y-2">
          <div className="flex flex-col sm:contents [&>a]:flex [&>a]:min-h-11 [&>a]:items-center">
            <Link href={`/${lang}/cumparare-sau-chirie`} className="hover:text-primary transition-colors">
              {t("nav.buyRent")}
            </Link>
            <Link href="/about" className="hover:text-foreground transition-colors">
              {t("nav.about")}
            </Link>
            <Link href={localizedPublicPath("/noutati", lang)} className="hover:text-foreground transition-colors">
              {t("nav.news")}
            </Link>
            <Link href={faqHref} className="hover:text-foreground transition-colors">
              {t("footer.faq")}
            </Link>
          </div>
          <div className="flex flex-col sm:contents [&>a]:flex [&>a]:min-h-11 [&>a]:items-center">
            <Link href="/terms" className="hover:text-foreground transition-colors">
              {t("footer.terms")}
            </Link>
            <Link href="/privacy" className="hover:text-foreground transition-colors">
              {t("footer.privacy")}
            </Link>
            <Link href="/refund" className="hover:text-foreground transition-colors">
              {t("footer.refund")}
            </Link>
            {cookieSettings}
          </div>

          <div className="col-span-full flex min-h-11 items-center justify-center gap-3 text-subtle">
            {socialLinks.map((s) => (
              <Link
                key={s.label}
                href={s.href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={s.label}
                className="hover:text-foreground transition-colors"
              >
                {s.icon}
              </Link>
            ))}
            <FooterAppearance />
          </div>
        </div>

        <p className="text-center text-xs text-subtle mt-4">
          {t("footer.copyright")}
        </p>

        <PaymentLogos provider={provider} className="mt-4 footer-payment-systems" />
      </div>
    </footer>
  );
}
