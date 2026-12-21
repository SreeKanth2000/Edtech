import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Build config for Cloudflare Workers. The incremental cache (R2) and tag cache
// (for edge-cached public pages) are added in the scaling phase: docs/SCALING.md.
export default defineCloudflareConfig({});
