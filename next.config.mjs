import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  // Keep Next.js 16's HTML-limited bots and ensure AI search crawlers get
  // the complete title, canonical and language alternates in the document head.
  htmlLimitedBots: /[\w-]+-Google|Google-[\w-]+|Chrome-Lighthouse|Slurp|DuckDuckBot|baiduspider|yandex|sogou|bitlybot|tumblr|vkShare|quora link preview|redditbot|ia_archiver|Bingbot|BingPreview|applebot|facebookexternalhit|facebookcatalog|Twitterbot|LinkedInBot|Slackbot|Discordbot|WhatsApp|SkypeUriPreview|Yeti|googleweblight|Googlebot|OAI-SearchBot|ChatGPT-User|GPTBot|PerplexityBot|Perplexity-User|ClaudeBot|Claude-SearchBot|Claude-User|Google-Extended/i,
  allowedDevOrigins: ["dev.catdai.md"],
  serverExternalPackages: ["@resvg/resvg-js"],

  turbopack: {
    root: __dirname,
    rules: {
      "**/theme/runtime.mjs": {
        loaders: [join(__dirname, "src/theme/runtime-loader.cjs")],
        as: "*.js",
      },
    },
  },

  async headers() {
    const allowedOrigin =
      process.env.NEXT_PUBLIC_SITE_URL ||
      String(process.env.APP_URL || "").split(",")[0]?.trim() ||
      "";
    const noIndexHeader = [{ key: "X-Robots-Tag", value: "noindex, nofollow" }];

    return [
      {
        source: "/admin/:path*",
        headers: noIndexHeader,
      },
      {
        source: "/profile/:path*",
        headers: noIndexHeader,
      },
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-DNS-Prefetch-Control", value: "on" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.googletagmanager.com https://googleads.g.doubleclick.net https://static.cloudflareinsights.com https://oauth.telegram.org https://cdn.paddle.com https://public.profitwell.com",
              "script-src-elem 'self' 'unsafe-inline' https://www.googletagmanager.com https://googleads.g.doubleclick.net https://static.cloudflareinsights.com https://oauth.telegram.org https://cdn.paddle.com https://public.profitwell.com",
              "style-src 'self' 'unsafe-inline' https://cdn.paddle.com",
              "img-src 'self' data: blob: https: https://www.google.com https://www.google-analytics.com https://www.googletagmanager.com https://www.googleadservices.com https://googleads.g.doubleclick.net https://*.doubleclick.net https://*.googleusercontent.com https://i.simpalsmedia.com https://t.me",
              "font-src 'self'",
              `connect-src 'self' https://*.supabase.co https://oauth.telegram.org https://www.google.com https://mt1.google.com https://mt2.google.com https://www.google-analytics.com https://www.googletagmanager.com https://www.googleadservices.com https://googleads.g.doubleclick.net https://pagead2.googlesyndication.com https://*.google-analytics.com https://analytics.google.com https://*.analytics.google.com https://*.doubleclick.net https://*.paddle.com`,
              "worker-src 'self'",
              "frame-src https://*.paddle.com https://www.google.com/maps",
              "frame-ancestors 'none'",
              "base-uri 'self'",
              "form-action 'self'",
            ].join("; "),
          },
        ],
      },
      {
        source: "/api/:path*",
        headers: [
          { key: "Access-Control-Allow-Origin", value: allowedOrigin },
          { key: "Access-Control-Allow-Methods", value: "GET, POST, OPTIONS" },
          { key: "Access-Control-Allow-Headers", value: "Content-Type, Authorization" },
          { key: "Access-Control-Max-Age", value: "86400" },
          ...noIndexHeader,
        ],
      },
    ];
  },
};

export default nextConfig;
