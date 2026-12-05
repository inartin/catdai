CatDai Project Overview
CatDai is a real estate valuation platform for Moldova that estimates market values of properties (initially apartments) using automated data collection from 999.md and other sources.

Core Functionality
Property Valuation:

Users input property details (zone, m², rooms, floor, renovation, etc.)
Receives recommended market price, fast sale/premium scenarios, price range + confidence level
Supports both sale and rent estimates via /api/estimate and /api/estimate-rent
Analyzes 999.md sale listing links on /anunt against the market valuation result
Includes cadastral data integration (IPCBI details, construction year, utilities, wall material)
PDF report generation with QR codes and comprehensive valuation data
Monetization planned:

Free tier: limited estimates and simple yield calculator
Paid single actions and one-property package shown in the reusable Pricing section
Paddle payment backend routes are prepared for one-time products and the Extra monthly subscription; Paddle has a minimal standalone default payment link page for test payments. Paynet is not used whatsoever.
Monthly plans shown for active users and agents
Tech Stack
Framework & Runtime:

Next.js 16.1.6 (App Router)
React 19.2.3
Node.js with PM2 deployment (ecosystem.config.cjs)
Database & Backend:

Supabase (PostgreSQL) for auth, listings, price history, estimates, PDF events
Redis for caching (24h TTL for live prices API)
Server-side RPC functions for valuation logic
Infrastructure:

Tailwind CSS 4 with PostCSS
Sharp for image processing
QRCode generation for PDF reports
Cloudflared tunnel for local dev testing (scripts/dev-tunnel.sh); `pnpm dev` and `pnpm test` also start the MAIB reconciliation/receipt worker with the development env and dev.catdai.md receipt links. Stopping the launcher or any service stops the server, worker and tunnel together. See docs/maib-payments.md for SMTP configuration.
Key Features
Authentication:

Google OAuth via Supabase
Telegram Login Widget (custom implementation with app-managed users: telegram-<id>@auth.catdai.md)
PKCE flow with auto-refresh tokens
Profile management at /profile with account deletion
SEO & Analytics:

Dynamic sitemap.xml and robots.txt
OG/Twitter metadata for shared result pages (/imobil/[slug])
JSON-LD structured data
Cookie consent banner
Ad source tracking (ZDG and Reddit campaigns) with user journey analytics
Admin routes marked noindex
Market Data:

Live prices API (/api/prices) proxying external parser
Redis-cached with 24h TTL + in-memory stale fallback
Tables: listing, owner, listing_price_history
District comparisons and relevant listings display
PDF Generation:

Browser-based PDF creation (src/lib/browser-pdf.js)
Authorization system via /api/pdf-generation-authorizations
Event logging in pdf_generation_events table
Demo generation: pnpm run pdf:demo
Project Structure

src/
├── app/              # Next.js App Router pages & API routes
├── components/       # React components (Hero, PropertyForm, EstimateResult, etc.)
├── context/          # LanguageContext, AuthContext
├── lib/              # Utilities (supabase, seo, tracking, browser-pdf)
└── locales/          # i18n (ro.json, ru.json)
docs/                 # Comprehensive documentation
scripts/              # Dev tunnel, PDF demo generation
db/                   # SQL schemas for Supabase tables


### Styling and theme tokens

`src/theme/light.json` holds the light-theme values, Tailwind scales and fixed renderer values. `src/theme/dark.json` supplies dark values for semantic tokens, component styles and Tailwind colors by role. PostCSS compiles both files through `@catdai-theme` in `src/app/globals.css`.

Use semantic utilities such as `bg-surface`, `text-muted` and `border-divider` for new interface styles. CSS modules and inline SVG can read `--theme-*` variables directly. Keep selectors, individual layout dimensions and keyframes with the component styles. The JSON also holds the admin palette and fixed values for logos, map rendering, printed reports and the install manifest.

The CSS build resolves `light.component` tokens in the declarations that use them. Tailwind scans app source for utilities. The admin layout loads its stylesheet and palette. The runtime build imports only the fixed renderer values from the token file.

The footer Appearance control defaults to Light. A small inline script restores the saved Light or Dark choice from local storage before first paint and syncs changes across tabs. The setting uses the same static HTML and stylesheet for every visitor.

Dark-mode text fields, selects and textareas share a recessed fill, a brighter field border and a keyboard focus outline. Use `data-field-shell` on a wrapper that draws the boundary around a field and its unit or adornment.

Development Workflow
Scripts:

pnpm dev - Local development (port 3000)
pnpm test - Dev tunnel via Cloudflared
pnpm build - Production build
pnpm pdf:demo - Generate demo PDF report
Configuration:

next.config.mjs - Turbopack enabled, custom headers, noindex routes
eslint.config.mjs - Next.js core-web-vitals config
Environment variables for Supabase, Telegram, API tokens
Project .npmrc keeps only shared install behavior. Do not commit machine-specific absolute pnpm store paths; set local store-dir in user-level pnpm config when needed.
Current State
Implemented: Auth, valuation (sale/rent), PDF reports, pricing UI, SEO, analytics, market data integration, Paddle payment schema, and backend payment flow preparation
SEO Status: Not blocked by technical issues, robots.txt allows crawling, sitemap available, Google has crawled homepage
Deployment: PM2 production setup on port 3000
Production host `aws2` has 2 GiB of swap at `/swapfile` (root-owned, mode `0600`), enabled persistently through `/etc/fstab`. This provides memory headroom when builds share the host with running services; heavy swap use can still slow builds.
The project is production-ready with comprehensive documentation in docs/ covering auth, valuation, SEO, market data, and admin features.
