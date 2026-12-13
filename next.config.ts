import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

function responseHeaders(production: boolean): NextConfig["headers"] {
  return async () => [
    {
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: "base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ...(production ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }] : []),
      ],
    },
    {
      source: "/:page(login|register|account|forgot-password|reset-password|admin|library|mutuals|my-orbit|suggestions|rights|report|search|shared)/:section*",
      headers: [
        { key: "Cache-Control", value: "private, no-store" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "X-Robots-Tag", value: "noindex" },
      ],
    },
    {
      source: "/resources/:path*",
      headers: [
        { key: "Cache-Control", value: "private, no-store" },
        { key: "Referrer-Policy", value: "no-referrer" },
      ],
    },
    {
      source: "/lost-and-found",
      has: [{ type: "query", key: "mine" }],
      headers: [
        { key: "Cache-Control", value: "private, no-store" },
        { key: "X-Robots-Tag", value: "noindex" },
      ],
    },
    { source: "/netlore-sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
  ];
}

export default function config(phase: string): NextConfig {
  const pageExtensions = ["tsx", "ts", "jsx", "js"];
  if (phase === PHASE_DEVELOPMENT_SERVER) {
    pageExtensions.unshift("dev.tsx");
    return { pageExtensions, headers: responseHeaders(false), logging: { browserToTerminal: false }, devIndicators: false };
  }
  return {
    pageExtensions, headers: responseHeaders(true), typescript: { tsconfigPath: "tsconfig.build.json" },
    outputFileTracingIncludes: {
      "/api/share/card/**": ["./public/branding/wordmark-*.svg", "./public/fonts/fonts.conf", "./public/fonts/ibm-plex-sans-latin-wght-normal.woff2"],
    },
    ...(process.env.NETLORE_ISOLATED_BUILD === "1"
      ? { distDir: ".next-production", typescript: { tsconfigPath: "tsconfig.production.json" } } : {}),
  };
}
