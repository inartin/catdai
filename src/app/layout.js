import { Geist } from "next/font/google";
import { Suspense } from "react";
import { LanguageProvider } from "@/context/LanguageContext";
import { AuthProvider } from "@/context/AuthContext";
import CookieBanner from "@/components/CookieBanner";
import AdSourceTracker from "@/components/AdSourceTracker";
import OnlineUsersTracker from "@/components/OnlineUsersTracker";
import FeedbackWidget from "@/components/FeedbackWidget";
import GuestAccountPrompt from "@/components/GuestAccountPrompt";
import { getCanonicalSiteUrl, serializeJsonLd } from "@/lib/seo";
import { getUrlLanguage } from "@/lib/request-language";
import ro from "@/locales/ro.json";
import { COOKIE_CONSENT_KEY, googleConsentByChoice } from "@/lib/google-consent.mjs";
import { appearanceBootstrap } from "@/theme/appearance.mjs";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

export const metadata = {
  metadataBase: new URL(getCanonicalSiteUrl()),
  manifest: "/manifest.json",
  title: ro["landing.metaTitle"],
  description: ro["landing.metaDescription"],
};

export const viewport = {
  colorScheme: "light",
};

export default async function RootLayout({ children }) {
  const urlLang = await getUrlLanguage();
  const gaId = process.env.NEXT_PUBLIC_GA_ID;
  const googleAdsTagId = "AW-18184166002";
  const googleAdsConversionLabel = "Afy1CNv4g7McEPK08d5D";
  const googleTagIds = [googleAdsTagId, gaId].filter(Boolean);
  const googleAdsConversionSendTo = googleAdsConversionLabel
    ? `${googleAdsTagId}/${googleAdsConversionLabel}`
    : null;
  const siteUrl = getCanonicalSiteUrl();

  const organizationJsonLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "CatDai",
    url: siteUrl,
    logo: `${siteUrl}/icon1.png`,
    contactPoint: [
      {
        "@type": "ContactPoint",
        contactType: "customer support",
        email: "info@catdai.md",
      },
    ],
  };

  const websiteJsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "CatDai",
    url: siteUrl,
    inLanguage: ["ro", "ru", "en"],
  };

  return (
    <html lang={urlLang || "ro"} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: appearanceBootstrap }} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(organizationJsonLd) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(websiteJsonLd) }}
        />
        {googleTagIds.length > 0 && (
          <>
            <script
              dangerouslySetInnerHTML={{
                __html: `
                  window.dataLayer = window.dataLayer || [];
                  function gtag(){window.dataLayer.push(arguments);}
                  var isAdminRoute = window.location.pathname.startsWith('/admin');
                  var isDevCadastruRoute = ${process.env.NODE_ENV === "development"} && /^\\/(?:ro\\/|ru\\/|en\\/)?cadastru(?:\\/|$)/.test(window.location.pathname);
                  if (!isAdminRoute && !isDevCadastruRoute) {
                    var consentByChoice = ${JSON.stringify(googleConsentByChoice)};
                    var cookieConsent;
                    try { cookieConsent = localStorage.getItem(${JSON.stringify(COOKIE_CONSENT_KEY)}); } catch {}
                    gtag('consent', 'default', Object.hasOwn(consentByChoice, cookieConsent)
                      ? consentByChoice[cookieConsent] : consentByChoice.denied);
                  }
                `,
              }}
            />
            <script async src={`https://www.googletagmanager.com/gtag/js?id=${googleAdsTagId}`} />
            <script
              dangerouslySetInnerHTML={{
                __html: `
                  window.dataLayer = window.dataLayer || [];
                  function gtag(){window.dataLayer.push(arguments);}
                  var isAdminRoute = window.location.pathname.startsWith('/admin');
                  var isDevCadastruRoute = ${process.env.NODE_ENV === "development"} && /^\\/(?:ro\\/|ru\\/|en\\/)?cadastru(?:\\/|$)/.test(window.location.pathname);
                  if (!isAdminRoute && !isDevCadastruRoute) {
                  gtag('js', new Date());
                  ${googleTagIds
                    .map(
                      (tagId) => `
                  gtag('config', '${tagId}', {
                    page_path: window.location.pathname,
                  });`
                    )
                    .join("")}
                  ${
                    googleAdsConversionSendTo
                      ? `
                  window.catdaiTrackGoogleAdsConversion = function(callback) {
                    gtag('event', 'conversion', {
                      send_to: '${googleAdsConversionSendTo}',
                      event_callback: callback,
                    });
                  };`
                      : ""
                  }
                  }
                `,
              }}
            />
          </>
        )}
      </head>
      <body className={`${geistSans.variable} antialiased`}>
        <LanguageProvider initialLang={urlLang}>
          <AuthProvider>
            <Suspense fallback={null}><AdSourceTracker /></Suspense>
            <OnlineUsersTracker />
            <GuestAccountPrompt />
            {children}
            <FeedbackWidget />
          </AuthProvider>
          <CookieBanner />
        </LanguageProvider>
      </body>
    </html>
  );
}
