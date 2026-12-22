/**
 * The Worker entry: wraps the handler OpenNext builds from the Next.js app
 * (opennext.js.org/cloudflare/howtos/custom-worker) and adds what a plain
 * Next.js app can't do on its own. docs/SCALING.md explains each part.
 *
 *  1. D1 read replication: every request runs in one D1 session. After a
 *     write, a short-lived cookie carries the session's bookmark so the
 *     user's next page is served by a replica that already has their write.
 *  2. Edge cache: public marketing and course pages for signed-out visitors
 *     are cached in each Cloudflare location, keyed by a content version
 *     that bumps whenever courses or the catalogue change.
 *  3. Queues + Cron: background jobs (emails, payment webhooks) and the
 *     hourly maintenance run inside the app through /api/internal/jobs,
 *     which only this file can reach.
 */
import handler from "@open-next-worker";
import type { Job } from "../src/lib/jobs/types";

interface Env {
  DB: D1Database;
  JOBS?: Queue<Job>;
  [binding: string]: unknown;
}

const BOOKMARK_COOKIE = "ha_d1b";
const BOOKMARK_MAX_AGE = 120; // seconds: replicas catch up well within this
const SESSION_COOKIE = "better-auth.session_token";
const PUBLIC_PAGE = /^\/(?:courses(?:\/[a-z0-9-]+\/[a-z0-9-]+)?|pricing|about|contact|faq|terms|privacy|refunds)?\/?$/;
const EDGE_TTL = 600; // seconds; content changes also bump the version

/** Shared with /api/internal/jobs through the isolate's globals; made on first use (no randomness at startup). */
function internalToken() {
  const g = globalThis as { __HA_INTERNAL_TOKEN?: string };
  g.__HA_INTERNAL_TOKEN ??= crypto.randomUUID();
  return g.__HA_INTERNAL_TOKEN;
}

function readCookie(header: string, name: string) {
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return null;
}

/** Runs the app with this request's D1 session, resuming from the visitor's bookmark if they wrote recently. */
async function runApp(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const saved = readCookie(request.headers.get("cookie") ?? "", BOOKMARK_COOKIE);
  const bookmark = saved && /^[A-Za-z0-9-]{1,200}$/.test(saved) ? saved : "first-unconstrained";
  const session = env.DB.withSession(bookmark);
  const response = await handler.fetch(request, { ...env, DB_SESSION: session }, ctx);

  if (request.method === "GET" || request.method === "HEAD") return response;
  const latest = session.getBookmark();
  if (!latest) return response;
  const out = new Response(response.body, response);
  out.headers.append("set-cookie", `${BOOKMARK_COOKIE}=${latest}; Path=/; Max-Age=${BOOKMARK_MAX_AGE}; HttpOnly; Secure; SameSite=Lax`);
  return out;
}

function isEdgeCacheable(request: Request, url: URL) {
  return (
    request.method === "GET" &&
    PUBLIC_PAGE.test(url.pathname) &&
    !(request.headers.get("cookie") ?? "").includes(SESSION_COOKIE) &&
    !request.headers.has("rsc") &&
    !request.headers.has("next-router-prefetch") &&
    !url.searchParams.has("_rsc")
  );
}

async function publicVersion(env: Env) {
  const v = await env.DB.withSession("first-unconstrained")
    .prepare("SELECT version FROM cache_versions WHERE name = 'public'")
    .first<number>("version");
  return v ?? 0;
}

async function edgeCached(request: Request, env: Env, ctx: ExecutionContext, url: URL): Promise<Response> {
  let key: Request;
  try {
    const params = new URLSearchParams([...url.searchParams].sort(([a], [b]) => a.localeCompare(b)));
    params.set("__v", String(await publicVersion(env)));
    key = new Request(`${url.origin}${url.pathname}?${params}`);
  } catch (err) {
    console.error("edge cache: version lookup failed", err);
    return runApp(request, env, ctx);
  }
  const cache = caches.default;
  const hit = await cache.match(key);
  if (hit) {
    const out = new Response(hit.body, hit);
    out.headers.set("x-edge-cache", "HIT");
    out.headers.set("cache-control", "private, no-cache"); // browsers revalidate; the edge holds the copy
    return out;
  }

  const response = await runApp(request, env, ctx);
  const type = response.headers.get("content-type") ?? "";
  if (response.status === 200 && type.includes("text/html") && !response.headers.has("set-cookie")) {
    const copy = new Response(response.clone().body, response);
    copy.headers.set("cache-control", `public, max-age=${EDGE_TTL}`);
    copy.headers.delete("vary");
    ctx.waitUntil(cache.put(key, copy));
  }
  const out = new Response(response.body, response);
  out.headers.set("x-edge-cache", "MISS");
  return out;
}

/** Hands jobs to the app (same isolate, no network) and returns one result per job. */
async function runJobs(env: Env, ctx: ExecutionContext, jobs: Job[]): Promise<("ok" | "retry")[]> {
  const request = new Request("https://internal.invalid/api/internal/jobs", {
    method: "POST",
    headers: { "content-type": "application/json", "x-ha-internal": internalToken() },
    body: JSON.stringify({ jobs }),
  });
  // Jobs write: use the primary so they never act on stale reads.
  const response = await handler.fetch(request, { ...env, DB_SESSION: env.DB.withSession("first-primary") }, ctx);
  if (!response.ok) throw new Error(`jobs route answered ${response.status}`);
  return ((await response.json()) as { results: ("ok" | "retry")[] }).results;
}

export default {
  async fetch(request, env, ctx) {
    internalToken();
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/internal/")) return new Response("Not found", { status: 404 });
    if (isEdgeCacheable(request, url)) return edgeCached(request, env, ctx, url);
    return runApp(request, env, ctx);
  },

  async queue(batch, env, ctx) {
    let results: ("ok" | "retry")[];
    try {
      results = await runJobs(env, ctx, batch.messages.map((m) => m.body));
    } catch (err) {
      console.error("queue batch failed", err);
      batch.retryAll({ delaySeconds: 30 });
      return;
    }
    batch.messages.forEach((message, i) => {
      if (results[i] === "ok") message.ack();
      else message.retry({ delaySeconds: Math.min(600, 15 * 2 ** message.attempts) });
    });
  },

  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(
      runJobs(env, ctx, [{ type: "maintenance.hourly" }]).then((r) => {
        if (r[0] !== "ok") console.error("hourly maintenance failed");
      }),
    );
  },
} satisfies ExportedHandler<Env, Job>;
