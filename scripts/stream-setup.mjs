/**
 * One-time Cloudflare Stream setup for signed lesson videos.
 *
 *   npm run stream:setup                 create the signing key, save it in .env.local
 *   npm run stream:setup -- --staging    ...and copy the three values to staging secrets
 *   npm run stream:setup -- --production ...or to production secrets
 *
 * Needs in .env.local (from the Cloudflare dashboard):
 *   CLOUDFLARE_ACCOUNT_ID         Workers & Pages overview, right-hand column
 *   CLOUDFLARE_STREAM_API_TOKEN   My Profile -> API Tokens, permission "Stream: Edit"
 *   STREAM_CUSTOMER_CODE          optional: found automatically once one video is uploaded
 *
 * The private key is never printed: it goes into .env.local and, with a flag,
 * straight into `wrangler secret put` through stdin.
 */
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync } from "node:fs";

const ENV_FILE = ".env.local";
const target = process.argv.includes("--production") ? "production" : process.argv.includes("--staging") ? "staging" : null;

const env = {};
if (existsSync(ENV_FILE)) {
  for (const line of readFileSync(ENV_FILE, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
const save = (name, value) => {
  appendFileSync(ENV_FILE, `\n${name}=${value}\n`);
  env[name] = value;
};

const account = env.CLOUDFLARE_ACCOUNT_ID;
const token = env.CLOUDFLARE_STREAM_API_TOKEN;
if (!account || !token) {
  console.error("Add CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_STREAM_API_TOKEN to .env.local first (see the top of this file).");
  process.exit(1);
}
const api = async (path, init = {}) => {
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/stream${path}`, {
    ...init,
    headers: { authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.success === false) {
    const msg = body.errors?.map((e) => e.message).join("; ") || res.statusText;
    throw new Error(`Cloudflare API ${path}: ${msg}`);
  }
  return body.result;
};

if (!env.STREAM_SIGNING_KEY_ID || !env.STREAM_SIGNING_KEY_JWK) {
  const key = await api("/keys", { method: "POST" });
  save("STREAM_SIGNING_KEY_ID", key.id);
  save("STREAM_SIGNING_KEY_JWK", key.jwk);
  console.log("Created a Stream signing key and saved it in .env.local.");
} else {
  console.log("Signing key already in .env.local.");
}

if (!env.STREAM_CUSTOMER_CODE) {
  const videos = await api("?limit=1");
  const preview = videos?.[0]?.preview ?? "";
  const code = /customer-([a-z0-9]+)\.cloudflarestream\.com/.exec(preview)?.[1];
  if (code) {
    save("STREAM_CUSTOMER_CODE", code);
    console.log("Found your Stream customer code and saved it in .env.local.");
  } else {
    console.log("Upload one video to Stream, then run this again to find your customer code (or copy it from Stream's dashboard into STREAM_CUSTOMER_CODE).");
  }
}

if (target) {
  for (const name of ["STREAM_CUSTOMER_CODE", "STREAM_SIGNING_KEY_ID", "STREAM_SIGNING_KEY_JWK"]) {
    if (!env[name]) {
      console.log(`Skipped ${name}: not set yet.`);
      continue;
    }
    const r = spawnSync("npx", ["wrangler", "secret", "put", name, "--env", target], {
      input: env[name],
      stdio: ["pipe", "ignore", "inherit"],
      shell: process.platform === "win32",
    });
    console.log(r.status === 0 ? `Set ${name} on ${target}.` : `Failed to set ${name} on ${target}.`);
  }
}
