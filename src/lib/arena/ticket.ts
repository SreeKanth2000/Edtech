/**
 * A short-lived, signed pass to a live room. The app (which knows who is signed in) issues it;
 * the Worker checks the signature before connecting the browser to the room's Durable Object.
 * Plain Web Crypto, so the same code runs in the app, the Worker and the tests.
 */
import type { Avatar } from "./room-core";

export type Ticket = {
  /** Room code. */
  code: string;
  /** Player (profile) id. */
  pid: string;
  tag: string;
  avatar: Avatar;
  host: boolean;
  gameId: string;
  seconds: number;
  /** Expiry, ms since epoch. */
  exp: number;
};

export const TICKET_TTL_MS = 5 * 60_000;

const enc = new TextEncoder();

function b64url(bytes: Uint8Array) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(s: string) {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function key(secret: string) {
  if (!secret) throw new Error("No signing secret.");
  return crypto.subtle.importKey("raw", enc.encode(`arena-room:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function signTicket(t: Ticket, secret: string) {
  const body = b64url(enc.encode(JSON.stringify(t)));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await key(secret), enc.encode(body)));
  return `${body}.${b64url(sig)}`;
}

/** The ticket's contents if the signature is right, it hasn't expired and it is for this room; otherwise null. */
export async function verifyTicket(token: string, secret: string, code: string, now = Date.now()): Promise<Ticket | null> {
  const [body, sig] = String(token).split(".");
  if (!body || !sig) return null;
  try {
    const ok = await crypto.subtle.verify("HMAC", await key(secret), fromB64url(sig), enc.encode(body));
    if (!ok) return null;
    const t = JSON.parse(new TextDecoder().decode(fromB64url(body))) as Ticket;
    if (typeof t.exp !== "number" || t.exp < now || t.code !== code || typeof t.pid !== "string") return null;
    return t;
  } catch {
    return null;
  }
}
