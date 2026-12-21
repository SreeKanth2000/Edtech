import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Unit tests for libraries, data and permissions (no browser). Run with `npm test`.
// The database is a throwaway local SQLite file (tests/helpers/db.ts).
export default defineConfig({
  resolve: {
    alias: {
      "@db-driver": fileURLToPath(new URL("./src/db/driver.local.ts", import.meta.url)),
      "server-only": fileURLToPath(new URL("./tests/helpers/server-only.ts", import.meta.url)),
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: { include: ["tests/**/*.test.ts"], environment: "node" },
});
