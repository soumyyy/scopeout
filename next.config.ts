import type { NextConfig } from "next";

const config: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite", "postgres"],
  poweredByHeader: false,
  agentRules: false,
  outputFileTracingIncludes: { "/**": ["./content/guides/*.json", "./assets/*.ttf"] },
  async rewrites() {
    return [{ source: "/guides/:slug.md", destination: "/api/guides/:slug/markdown" }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
};

export default config;
