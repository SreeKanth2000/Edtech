import "server-only";
import { headers } from "next/headers";

/**
 * Verifies a Turnstile token with Cloudflare (siteverify). Used by the auth
 * server actions: they call Better Auth in-process, which skips its captcha
 * plugin (that one guards the public /api/auth endpoints). Passes when
 * TURNSTILE_SECRET_KEY isn't set, so local development needs no keys.
 */
export async function passesBotCheck(form: FormData): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true;
  const token = form.get("cf-turnstile-response");
  if (typeof token !== "string" || !token || token.length > 2048) return false;
  const h = await headers();
  const body = new URLSearchParams({ secret, response: token });
  const ip = h.get("cf-connecting-ip");
  if (ip) body.set("remoteip", ip);
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body });
    const out = (await res.json()) as { success?: boolean };
    return out.success === true;
  } catch (err) {
    console.error("Turnstile verification failed", err);
    return false;
  }
}
