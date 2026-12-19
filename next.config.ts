import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // EC-53: old links (bookmarks, emails, the home screen) go to the new areas.
  // Temporary redirects, so they can still change. Query strings are kept.
  async redirects() {
    return [
      { source: "/me", destination: "/client", permanent: false },
      { source: "/calendar", destination: "/client/calendar", permanent: false },
      { source: "/settings", destination: "/client/settings", permanent: false },
      { source: "/clients", destination: "/coach", permanent: false },
      { source: "/clients/:id", destination: "/coach/clients/:id", permanent: false },
      { source: "/menus/:path*", destination: "/coach/menus/:path*", permanent: false },
      { source: "/coach-rules", destination: "/coach/rules", permanent: false },
    ];
  },
  // Auth relies on per-request cookies, so keep rendering dynamic for now.
  // We can revisit cacheComponents once the data layer is in place.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
