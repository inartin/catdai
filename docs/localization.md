# Localization

## Stage
Romanian and Russian UI; English is available for Cadastru search/results/shared reports and MAIB/Paddle checkout/payment pages. Romanian remains the default.

## How It Works
- Translations live in `src/locales/ro.json`, `src/locales/ru.json`, and the scoped `src/locales/en.json`. Other domains retain Romanian fallback; they are not advertised as English pages.
- `LanguageProvider` stores selected language in `localStorage` and the `catdai-lang` cookie.
- URL prefixes `/ro/...`, `/ru/...`, and scoped `/en/...` set the language. English rewrites cover Cadastru, compact reports and payment routes only. Payment URLs also accept `lang=en`.
- The root layout reads the language set by the proxy at request time so localized URLs render the correct `<html lang>` and initial language provider on the server. Unprefixed URLs default to Romanian at the root. Route layouts that support a language cookie use the URL language first.
- FAQ copy is centralized in `src/lib/faq-content.js`, with separate localized datasets for the full FAQ pages and the landing-page FAQ preview.
- The full FAQ dataset includes localized cadastral lookup-by-address copy for both Romanian and Russian FAQ pages.
- Proxy rewrites localized paths to the base route and sets the language header. Explicit localized FAQ, market and Cadastru example pages keep their own routes.

## UI
- The public auction browser supports RO/RU/EN on `/licitatii` and its lot details. Switching languages preserves filters and reads the locale from the route. Gazette text stays in its published language.
- The buy/rent simulator supports RO/RU/EN UI and server metadata at localized `/cumparare-sau-chirie` routes. Its domain copy lives in `src/lib/buy-rent-copy.js`; English estimation links explicitly use the Romanian estimator.
- Desktop Navbar shows only the current language by default. Clicking it expands the other languages horizontally to its left; selection, outside click, focus leaving the selector, or Escape collapses it. The mobile menu always shows all available language buttons in one row, highlighting the current language. RO/RU are available throughout, plus EN on Cadastru search, result and compact-report routes. Switching preserves the query and fragment and navigates the document so rewritten route layouts refresh SEO metadata.
- `document.documentElement.lang` follows selected language.
- Use the normal ASCII dash `-` in authored RO/RU/EN copy, email subjects/bodies, metadata and empty-value placeholders.
- `/estimeaza` sets a localized browser title from `estimeaza.metaTitle`.
- `/evaluare` sets a localized browser title from `evaluare.pageTitle`.
- `/anunt` sets a localized browser title from `anunt.pageTitle`.
- `/alerts` sets a localized browser title from `alerts.pageTitle`.
- `/cadastru` has RO/RU/EN server metadata, search/result copy, example images, loading/error states, nearby/transport/report cards, and checkout actions. Known registry categories are translated for English display; official names, identifiers, unknown values and source-authored free text remain intact. For other rights in rem, notes and restrictions, the registry status `Nu există` displays as `Nu sunt înregistrate` in RO/RU; English keeps `None`. The worker returns the clearer status for new saves; the display fallback also covers older saved values without rewriting them.
- `/` and `/ru` are the Romanian and Russian homepage canonicals. The homepage and public tools serve localized titles, descriptions and page copy before hydration.
- `/estimeaza` and `/calculator` use the RO/RU URL prefix before the `catdai-lang` cookie for server metadata and initial copy. The calculator keeps the current path when opening or editing a result. `/evaluare` and `/alerts` also prioritize the prefix in metadata.
- MAIB and Paddle checkout/status pages use RO/RU/EN copy and server metadata. English survives guest checkout, order snapshots, receipts, retry and property-return links. `20261030152614_english_maib_payment_language.sql` was applied to the shared CatDai database on 30 October 2026; it permits English order snapshots while retaining Romanian as the default.
- Standalone Cadastru payment emails use `maib.cadastruReceipt*` in all three locales. The saved order language controls the subject, searched-address/number label, body and public report URL; official addresses and identifiers remain as searched.
- Localized FAQ routes exist at `/ro/faq` and `/ru/faq`.
- News uses `/ro/noutati` and `/ro/noutati/[slug]` as the Romanian canonical URLs and `/ru/noutati` and `/ru/noutati/[slug]` for translated Russian content. The URL determines article language. The original unprefixed URLs continue to render Romanian.
- Landing 999.md analyzer feature paper labels are localized through `linkAnalyzer.feature*` keys.

## Current Default
Romanian (`ro`).

## Related Files
- `src/context/LanguageContext.js`
- `src/proxy.js`
- `src/components/Navbar.js`
- `src/app/anunt/layout.js`
- `src/locales/ro.json`
- `src/locales/ru.json`
- `src/locales/en.json`
- `src/lib/language.js`
- `src/lib/request-language.js`

Focused checks: `pnpm exec node --experimental-vm-modules scripts/test-cadastru-english.mjs`, `scripts/test-cadastru-number-urls.mjs`, and `scripts/test-cadastru-sharing.mjs`.
