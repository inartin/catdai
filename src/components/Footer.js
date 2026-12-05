"use client";

import usePaymentProvider from "@/components/usePaymentProvider";
import Image from "next/image";
import Link from "next/link";
import { useTranslation } from "@/context/LanguageContext";
import TelegramIcon from "@/components/icons/TelegramIcon";
import { COOKIE_SETTINGS_EVENT } from "@/lib/google-consent.mjs";
import FooterAppearance from "@/components/FooterAppearance";

function FacebookIcon() {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 16 16" width="18" height="18" fill="var(--brand-facebook)">
      <path d="M16 8.049C16 3.603 12.418 0 8 0S0 3.603 0 8.049C0 12.067 2.926 15.397 6.75 16v-5.625H4.719V8.049H6.75V6.276c0-2.017 1.194-3.131 3.022-3.131.875 0 1.79.157 1.79.157v1.98h-1.008c-.994 0-1.304.621-1.304 1.258v1.509h2.219l-.355 2.326H9.25V16C13.074 15.397 16 12.067 16 8.049z" />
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
  // { icon: <TwitterIcon />, label: "Twitter" },
  // { icon: <YoutubeIcon />, label: "YouTube" },
  // { icon: <InstagramIcon />, label: "Instagram" },
];

const paymentLogos = [
  {
    src: "/brands/mastercard.svg",
    alt: "Mastercard",
    width: 152,
    height: 108,
    className: "h-6 sm:h-7 max-w-[42px]",
  },
  {
    src: "/brands/visa_blue.svg",
    alt: "Visa",
    width: 3385,
    height: 2078,
    className: "h-8 sm:h-11 max-w-[90px]",
  },
  {
    src: "/brands/paddle.svg",
    alt: "Paddle",
    width: 240,
    height: 80,
    className: "h-6 sm:h-7 max-w-[72px]",
  },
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

  const paymentSystems = (
    <div className={`${checkout ? "" : "mt-4"} footer-payment-systems flex items-center justify-center gap-4`} aria-label="Payment systems">
      {paymentLogos.filter(logo => provider === "paddle" || logo.alt !== "Paddle").map((logo) => (
        <Image
          key={logo.alt}
          src={logo.src}
          alt={logo.alt}
          width={logo.width}
          height={logo.height}
          className={`${logo.className} w-auto object-contain opacity-90`}
          loading="lazy"
          unoptimized
        />
      ))}
      {provider === "maib" && (
        <>
          <Image src="/brands/maib.png" alt="maib" width={156} height={44} className="mr-2 h-4 w-auto object-contain sm:h-5" unoptimized />
          <Image src="/brands/mia_clean.svg" alt="MIA" width={245} height={59} className="h-3.5 w-auto object-contain sm:h-4" unoptimized />
        </>
      )}
    </div>
  );

  if (checkout) return (
    <footer className="mt-8 border-t border-divider bg-footer-background">
      <div className="mx-auto max-w-3xl px-6 py-6">
        {paymentSystems}
        <div className="mt-5 flex flex-wrap items-center justify-center gap-x-6 gap-y-3 text-sm text-muted">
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
            <Link href="/noutati" className="hover:text-foreground transition-colors">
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

        {paymentSystems}
      </div>
    </footer>
  );
}
