import { defineConfig } from "drizzle-kit";

// Migrations for Cloudflare D1 (SQLite). Generate: npm run db:generate
// Apply locally: npm run db:migrate:local · to staging: npm run db:migrate:staging
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/db/schema.ts",
  out: "./drizzle/migrations",
});
