import { installation } from "../../theme/runtime.mjs";

export const dynamic = "force-static";

export function GET() {
  return Response.json({
    name: "CatDai",
    short_name: "CatDai",
    icons: [
      {
        src: "/web-app-manifest-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable"
      },
      {
        src: "/web-app-manifest-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable"
      }
    ],
    theme_color: installation.theme,
    background_color: installation.background,
    display: "standalone"
  }, { headers: { "Content-Type": "application/manifest+json" } });
}
