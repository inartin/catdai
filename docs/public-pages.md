# Public Pages And App Shell

## Stage
Implemented.

## Public Pages
- `/ro/licitatii`, `/ru/licitatii` and `/en/licitatii` show the published title or property type, status, transaction type, address, area, starting price, auction date and time, and publication date for free. All filters and sorting are public except cadastral-number search. The 149 MDL auction pass unlocks the cadastral and edition numbers on the list, lot details and cadastral-number search for 30 days from payment. The results use shareable URLs and retain active filters while paging. Specify a currency for price ranges.
- The auction page defaults to indexed auctions with upcoming dates and no published cancellation, postponement, completed result or elapsed application deadline. All auctions and cadastral history include earlier rounds. In development, the visible auction list refreshes once a minute.
- The auction filter form starts collapsed on all screen sizes and expands below the results heading from the Filters button on its right.
- Starting prices are rounded to whole currency units on list cards; lot details retain the available decimal precision.
- Auction filters use client navigation. Listing-card interactions prefetch the linked detail page and, for paid viewers, its verified details. The auction layout starts the pass check alongside page loading, showing the public fields immediately and neutral placeholders while access is being verified.
- Each auction result card links to its detail page. Public list responses include only the card fields and a cadastral-number availability flag for the placeholder. Public lot details include the starting price, locality and district, property and land areas, auction date, application deadline, lease duration, auction type and a safe property description when published. The description can include land, buildings, areas and room or construction counts, with unrecognized notice text omitted from the public response. Missing values and the absence of linked previous auctions or official notice links are visible to all viewers. The pass unlocks the full address, cadastral numbers, venue, participation fee and deposit, conditions, organizer and contacts, source edition and direct notice links, and linked auction history. The actions beside each cadastral number scroll to the cadastral data and auction history cards. The history card links to all auctions for each cadastral number. Gazette text stays in its published language.
- Empty auction notice fields use localized "Not specified" labels, with Romanian grammatical agreement. Lease duration on sale lots uses "Not applicable" when no duration is recorded.
- Auction list cards show a blue cadastral availability badge to all viewers when at least one published cadastral number has a verified, usable record. The list exposes only a boolean for this badge. Apply `20261219111840_auction_cadastral_availability.sql` after the cadastral enrichment migration to enable the batched lookup.
- Lot details include a full-width official cadastral data card, grouped by linked property and its available apartment, building, land and construction data. Each category and individual construction has its own lightly tinted, bordered panel, arranged in two columns on wide screens and stacked on mobile. On mobile each linked record starts collapsed, showing its available header and a localized details toggle; desktop displays the full record. Constructions are ordered by their two-digit cadastral suffix, shown at the right of each heading with access. It uses the existing verified cadastral records, including saved shared building details. With an auction pass, all available values are visible on the page. Other viewers receive the same field layout and blurred placeholders with no cadastral values in the payload. Area, distance, percentage and currency units remain visible beside the placeholders. If no record is available, the card shows a localized unavailable message without a lock; a partially enriched lot also indicates that some properties lack data.
- Lot details with saved coordinates or outlines show the existing Cadastru interactive map in a sticky desktop sidebar and above the detailed cards on mobile, where the map starts collapsed and loads when opened. It includes satellite/street views, numbered construction outlines and available 3D sketches. Lots with several mapped properties can switch between their cadastral numbers. The auction pass unlocks exact map data from the same attached cadastral records. Public viewers see a locked map panel with no location or geometry in the response; missing map data is indicated separately.
- The public Romanian, Russian and English auction pages highlight that data is collected from official sources. After the pass check, the list shows the named source and its logo and links, and lot pages show specific official notices. The guide renders with the public page even when there are no results.
- The auction service uses the existing Supabase project through service-only functions. Apply `20261215083020_catdai_auction_data_api.sql` before starting it and `20261218141756_auction_cache_revision.sql` to enable revision-based Redis freshness. The worker checks for new editions on startup and daily at 08:00 Europe/Chișinău; each committed lot or active document change advances the cache revision. Open-list results expire after one minute because auction dates and registration deadlines can pass independently of the import.
- Local development and production read the auction index through the same service-only Supabase RPC by default, using `SUPABASE_URL` and `SUPABASE_SERVICE_KEY`. `AUCTIONS_API_URL` overrides the source with a private Express upstream. To use the local preview service, start it separately and set `AUCTIONS_API_URL=http://127.0.0.1:8790`.
- `/ro/cumparare-sau-chirie`, `/ru/cumparare-sau-chirie`, `/en/cumparare-sau-chirie`: free housing-cost calculator for rent versus buying, rent-budget affordability and renovating an owned home to move in. See [simulator](buy-rent-simulator.md).
- `/` and `/ru` serve the Romanian and Russian landing pages with hero, categories, how it works, and examples.
- Landing page ends with a compact product FAQ preview focused on calculation logic, input data, and seller-type price differences, plus a link to the full FAQ page.
- Landing example-results section is titled `Cum arată o estimare` and uses a subtitle about real CatDai-generated result examples.
- Landing hero copy positions the product as apartment market analysis for sellers, buyers, and monthly rent context.
- Landing hero subtitle says the product estimates the market price for sale, purchase, or rent.
- Landing places Cadastru between the market scope cards and the 999.md analyzer section in a full-width pale sage background band with faint grid lines and generous vertical spacing. Content stays aligned to the existing card width, without an enclosing card border or shadow. Its atlas-style panel reuses the animated Moldova outline with an illustrative parcel boundary, survey vertices, and building footprint beneath the pulsing location dot (decorative, with reduced-motion support). The panel footer shows a cadastral-number example without a prefix; the tilted background parcel grid is omitted; concise RO/RU copy highlights property data, map location, and nearby context. The Romanian headline breaks between its two sentences. The `Caută date cadastrale` CTA (localized in Russian) opens the localized cadastral search page by address or number.
- Landing shows compact sell/buy/rent scope cards between the main market card and the Cadastru section.
- Landing scope card descriptions explain realistic seller pricing before publishing or accepting an agent offer, buyer price checks against similar area/parameters, and estimated rent by area and characteristics.
- Landing mobile replaces the three large sell/buy/rent scope cards with one compact grouped card using small chips.
- Landing marks visible rent scope labels with a localized `În curând` / `Скоро` badge until rent analysis is active.
- Landing real estate market card keeps the desktop center column focused on the Chișinău image and market context, while the CTA still routes to the existing `/estimeaza` flow.
- Landing mobile combines live prices and compact four-month trend charts in one softly blurred Chișinău image-backed market card, with the city in the header, each price label above its matching green or blue chart, the first known price shown above the chart's starting point, and analyzed-listing count at the bottom.
- Both market-card layouts use the same compressed 712 × 520 WebP (`public/images/cd-imobil.webp`, about 63 KiB).
- The market image, the compact CatDai logo used by the navbar and market charts, and footer payment logos are imported as static assets. Next.js gives them content-hashed URLs and a one-year cache lifetime in production.
- The full Chișinău market card is clickable and opens a scrollable popup with separate four-month new-build and secondary-market charts for Chișinău sectors available in the `/estimeaza` form; sectors whose request fails or has no usable trend data are hidden. Landing and popup trends exclude snapshots before 1 July 2026.
- Each popup open is recorded through a deferred browser-idle beacon and atomically increments the current Chișinău calendar-day counter, so analytics do not block the popup or district-chart loading.
- Landing places the 999.md link analyzer below the Cadastru section on both desktop and mobile.
- Immediately after the analyzer, `LandingBuyRent` introduces the housing calculator in a separate pale warm off-white band. A receipt illustration shows €500 monthly rent over 20 years (€120,000), explicitly assuming constant rent and no additional costs, followed by the question of buying with the same monthly budget. RO/RU/EN copy and a localized simulator CTA; stacked layout on mobile.
- Landing 999.md link analyzer shows flat white paper-style feature tabs with custom line icons dropping from under the analyzer for price analysis, similar-listing comparison, duplicate checks, and price history.
- Landing shows an all-time usage-stat card between the product scope/link analyzer and `How it works`, using the same white surface, `rounded-2xl`, emerald border, and standard landing shadow as the existing market card.
- Landing `How it works` intro says users can see whether the price is below market, near market, or too high.
- Landing `How it works` steps are input data, market price, similar listings, and rapid/medium/premium price levels; the step layout allows longer labels on mobile and desktop.
- Landing `How it works` mobile trust note uses a compact left-icon layout so the two-line copy stays balanced.
- Landing hero has the `Evaluează gratuit` primary CTA button below the hero text and routes directly to `/estimeaza`.
- The desktop real estate card is supporting market context only; the primary CTA lives in the hero.
- The landing page how-it-works steps render as a compact two-column grid on mobile and a horizontal arrow flow on larger screens.
- `/faq`, `/ro/faq`, `/ru/faq`.
- `/ro/cadastru` and `/ru/cadastru` for official cadastral lookup by address or cadastral number.
- The search page links to both free cadastral reports in a localized examples card below the search and map grid. On mobile the card sits directly below the map.
- The Cadastru search examples link to a server-rendered land cadastral data report in [Romanian](/ro/cadastru/date-cadastrale-teren), [Russian](/ru/cadastru/kadastrovye-dannye-uchastka) and [English](/en/cadastru/land-cadastral-data). The slugs describe cadastral data for land, using Odesa 52 as the example in the body. Each URL has its own canonical and shares reciprocal language alternates in metadata and the sitemap. The language selector links to the matching localized report.
- The example reuses the result cards with the 7 December 2026 snapshot in `src/data/cadastru-examples/odesa-52.json`. It includes the parcel, three constructions, nearby places, public transport routes, municipal reports and market data. Both examples use the live Cadastru result’s interactive satellite, street and 3D map with saved cadastral outlines. The apartment sketch starts on floor 3; the land sketch uses all three verified building footprints with approximate heights. Local imagery is available if the interactive map fails. The new-search action opens the localized Cadastru form.
- The apartment example uses the same static report layout in [Romanian](/ro/cadastru/date-cadastrale-apartament), [Russian](/ru/cadastru/kadastrovye-dannye-kvartiry) and [English](/en/cadastru/apartment-cadastral-data). The Alecu Russo 59/4, apartment 81 snapshot adds apartment and building details, a building-management directory entry and a valuation link with the known apartment fields prefilled. Its canonical URLs and language alternates are separate from the land example.
- Below the `lg` breakpoint, both Cadastru examples use the shared floating bottom banner for a localized property search. It highlights lookup by address or cadastral number and links to the localized Cadastru form.
- Both reports attach RO/RU/EN information strips to the cadastral data, map, nearby places, transport, municipal reports and market cards. The cadastral and map hints are specific to the property type. The apartment example also explains the source and confirmation status of its building management contacts. The market hint stays visible when listings are collapsed.
- `/calculator` and `/ru/calculator` for the Romanian and Russian rent-yield calculator. Results stay on the current path.
- `/buget` is a responsive, bilingual purchase-budget UI preview. It uses local illustrative savings, monthly-payment, home-price, and bank-rate data; sliders and bank selection only update the on-page scenario. The page is noindex until real data and financing terms are connected.
- `/pricing` for the standalone pricing page; the same reusable pricing section also appears near the bottom of the landing page before the FAQ preview.
- `/verifica-anunt` for 999.md listing-link analysis; `/999` permanently redirects there as a shortcut, and generated listing-analysis results render on noindex `/anunt`.
- `/ro/noutati` and `/ru/noutati` list localized public real estate news and analysis cards from `news_posts`. `/ro/noutati/[slug]` and `/ru/noutati/[slug]` render each available article at its canonical localized URL. Existing unprefixed news URLs also work.
- The news list keeps its intro subtitle wide on desktop so the short description does not wrap too early.
- `/ro/preturi-apartamente/chisinau/botanica` and `/ru/ceny-kvartir/kishinev/botanika` are static SEO market-analysis pages for a saved Botanica old-building apartment valuation snapshot.
- `/ro/preturi-apartamente/chisinau/botanica-constructii-noi` and `/ru/ceny-kvartir/kishinev/botanika-novostroy` are the matching new-building pages, linked from the old-building pages and back.
- `/about`.
- `/terms`.
- `/privacy`.
- `/refund`.
- Terms describe MAIB ordering, one-time credit purchases, digital delivery, system requirements, personal-data processing, card-currency conversion and linked Privacy/Refund policies. Terms, Privacy and Refund publish only the merchant IDNO and contact email from `src/lib/merchant.mjs`. MAIB refunds go to the original card; general acceptance and credit activation do not waive statutory withdrawal rights. The precise withdrawal period/exceptions still need review for the digital service model.

## App Shell
- The shared navbar links the logo, estimator, Cadastru, calculator and pricing to the current language's public pages. It also includes the beta badge and tooltip, login/profile link, language switcher and notification button.
- MAIB checkout uses the shared navbar with only the home logo link visible, using the same spacing and responsive sizing as the rest of the site.
- The notification button opens a right sidebar for authenticated users, stays visible but disabled while auth is loading or anonymous, loads the user's active `user_notifications` rows, formats dates with full capitalized month names, marks unread rows as read when the sidebar closes, and archives rows when cleared.
- Shared footer. Its `Noutăți` link routes to the localized news list; footer legal links include Terms, Privacy, and Refund; Telegram remains only as the social icon link. Footer displays Visa/Mastercard plus the official MAIB bank logo and adjacent MIA logo when MAIB is selected, or Paddle when Paddle is selected, from `public/brands`; Paynet is not shown because it is not used.
- The shared footer centers payment logos in matching 60 × 36 px badges and preserves their original proportions. MAIB checkout displays compact Mastercard, Visa and MIA badges in the payment form.
- Footer links use two left-aligned groups on mobile from 360px: navigation (including FAQ) on the left and legal links on the right, with Telegram centered below. Narrower screens stack the groups; from 640px, links form a centered wrapping row. Navigation and legal links retain at least 44px of touch height.
- The regular and MAIB checkout footers offer Light and Dark icon buttons with accessible labels in RO, RU and EN. Light is the default. The browser remembers the selection in local storage. Paddle opens its payment frame in the selected appearance.
- Both footers use a pure black background in Dark mode.
- Cookie banner is global.
- PWA manifest and app icons are present.

## Current Product Scope
- Real estate valuation is active.
- Other categories shown on the landing page are not active flows yet.

## Related Files
- `src/app/page.js`
- `src/app/api/landing-stats/route.js`
- `src/components/HomeContent.js`
- `src/components/LandingUsageStats.js`
- `src/components/Navbar.js`
- `src/components/Footer.js`
- `src/components/CookieBanner.js`
- `src/app/manifest.json/route.js`
