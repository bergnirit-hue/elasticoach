import type { MetadataRoute } from "next";

/**
 * EC-53 — PWA manifest, so the app can be installed to the home screen.
 * start_url `/` opens the right area for the user (see app/page.tsx).
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Elasticoach",
    short_name: "Elasticoach",
    description: "ליווי תזונה ואימון למאמנות ולמתאמנות",
    lang: "he",
    dir: "rtl",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f6f8fb",
    theme_color: "#1aa39c",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
