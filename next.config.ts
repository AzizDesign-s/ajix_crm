import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // Keep sign-in form arguments out of development logs.
  logging: { serverFunctions: false },
  serverExternalPackages: ["exceljs", "@react-pdf/renderer", "pg"],
  // PDF routes read bundled fonts from public/fonts at runtime.
  outputFileTracingIncludes: {
    "/api/quotations/[id]/pdf": ["./public/fonts/**/*"],
    "/api/invoices/[id]/pdf": ["./public/fonts/**/*", "./public/ajix-invoice-logo.png"],
    "/[locale]/app/quotations/[id]": ["./public/fonts/**/*"],
  },
  experimental: {
    serverActions: { bodySizeLimit: "6mb" },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/api/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
    ];
  },
};

export default withNextIntl(nextConfig);
