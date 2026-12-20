import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  output: "standalone",
  productionBrowserSourceMaps: false,
  serverExternalPackages: ["esbuild", "tailwindcss", "typescript"],
  // Ensure runtime esbuild/Tailwind v4 preview & 1-click publish bundles have full browser React + Tailwind CSS files in standalone & serverless deployments.
  outputFileTracingIncludes: {
    "/api/projects/*/live-preview": [
      "./node_modules/react/**/*",
      "./node_modules/react-dom/**/*",
      "./node_modules/scheduler/**/*",
      "./node_modules/tailwindcss/**/*",
    ],
    "/api/projects/*/publish": [
      "./node_modules/react/**/*",
      "./node_modules/react-dom/**/*",
      "./node_modules/scheduler/**/*",
      "./node_modules/tailwindcss/**/*",
    ],
    "/api/starter-kits/*/preview": [
      "./node_modules/react/**/*",
      "./node_modules/react-dom/**/*",
      "./node_modules/scheduler/**/*",
      "./node_modules/tailwindcss/**/*",
    ],
    "/api/showcase/preview/*": [
      "./node_modules/react/**/*",
      "./node_modules/react-dom/**/*",
      "./node_modules/scheduler/**/*",
      "./node_modules/tailwindcss/**/*",
    ],
  },
  experimental: {
    agentUpgrade: "security",
    serverSourceMaps: false,
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-DNS-Prefetch-Control", value: "off" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), interest-cohort=()",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
