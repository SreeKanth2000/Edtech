import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

export default function config(phase: string): NextConfig {
  // Database driver: a local SQLite file in `next dev`, Cloudflare D1 in builds (src/db/index.ts).
  const dbDriver = phase === PHASE_DEVELOPMENT_SERVER ? "./src/db/driver.local.ts" : "./src/db/driver.d1.ts";
  return {
    env: {
      NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL || process.env.URL || "http://localhost:3000",
    },
    // A separate output folder lets a production check build run beside `next dev` (NEXT_DIST_DIR=.next-check).
    distDir: process.env.NEXT_DIST_DIR || ".next",
    turbopack: { resolveAlias: { "@db-driver": dbDriver } },
    // The local SQLite client is native code: load it from node_modules in dev, never bundle it.
    serverExternalPackages: ["@libsql/client", "libsql"],
  };
}
