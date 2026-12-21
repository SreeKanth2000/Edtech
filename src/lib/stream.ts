import "server-only";

/**
 * Cloudflare Stream playback for lesson videos.
 *
 * Videos are uploaded with "Require signed URLs" on, so a video ID alone plays
 * nothing. The server signs a short-lived token for one video with the Stream
 * signing key (RS256 JWT), after checking the viewer may read the lesson.
 * Self-signing needs no Stream API call per view, so it isn't rate limited
 * (developers.cloudflare.com/stream/viewing-videos/securing-your-stream).
 *
 * Environment (server only, set with `npm run stream:setup`):
 *   STREAM_CUSTOMER_CODE   the xxxx in customer-xxxx.cloudflarestream.com
 *   STREAM_SIGNING_KEY_ID  key id from POST /accounts/{id}/stream/keys
 *   STREAM_SIGNING_KEY_JWK the key's `jwk` value (base64 JSON), a secret
 */

/** How long a playback token lasts. Long enough for one sitting; a reload signs a new one. */
const TOKEN_TTL_SEC = 4 * 60 * 60;

/** Stream video IDs are 32 hex characters. */
export const isStreamVideoId = (id: string) => /^[a-f0-9]{32}$/i.test(id);

function config() {
  const customer = process.env.STREAM_CUSTOMER_CODE?.trim();
  const keyId = process.env.STREAM_SIGNING_KEY_ID?.trim();
  const jwk = process.env.STREAM_SIGNING_KEY_JWK?.trim();
  return customer && keyId && jwk ? { customer, keyId, jwk } : null;
}

export const isStreamConfigured = () => config() !== null;

const b64url = (bytes: Uint8Array) => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
};
const jsonB64url = (value: unknown) => b64url(new TextEncoder().encode(JSON.stringify(value)));

let keyCache: { id: string; key: Promise<CryptoKey> } | null = null;

function signingKey(keyId: string, jwkBase64: string) {
  if (keyCache?.id !== keyId) {
    const jwk = JSON.parse(atob(jwkBase64)) as JsonWebKey;
    keyCache = {
      id: keyId,
      key: crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]),
    };
  }
  return keyCache.key;
}

/** A signed token for one video, valid for TOKEN_TTL_SEC. */
export async function signVideoToken(videoId: string, now = Date.now()): Promise<string> {
  const c = config();
  if (!c) throw new Error("Cloudflare Stream isn't configured");
  const header = jsonB64url({ alg: "RS256", kid: c.keyId });
  const payload = jsonB64url({ sub: videoId, kid: c.keyId, exp: Math.floor(now / 1000) + TOKEN_TTL_SEC });
  const unsigned = `${header}.${payload}`;
  const signature = await crypto.subtle.sign(
    { name: "RSASSA-PKCS1-v1_5" },
    await signingKey(c.keyId, c.jwk),
    new TextEncoder().encode(unsigned),
  );
  return `${unsigned}.${b64url(new Uint8Array(signature))}`;
}

/**
 * The player URL for one video. `preload=none` so nothing streams before the
 * viewer acts; this URL is only requested after they press play, so
 * `autoplay=true` just starts the playback they asked for.
 */
export async function playerUrl(videoId: string, startSec = 0): Promise<string> {
  const c = config();
  if (!c) throw new Error("Cloudflare Stream isn't configured");
  const token = await signVideoToken(videoId);
  const params = new URLSearchParams({ preload: "none", autoplay: "true" });
  if (startSec > 5) params.set("startTime", `${Math.floor(startSec)}s`);
  return `https://customer-${c.customer}.cloudflarestream.com/${token}/iframe?${params}`;
}
