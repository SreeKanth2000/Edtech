# Scaling High Achivers

What is in place so the site holds up with thousands of students at once, what was measured, and what still has to be switched on in the dashboard.

## What is built

| Area | How | Where |
|---|---|---|
| **Database reads** | D1 Sessions API on every request. Reads go to the nearest read replica; after a write, the `ha_d1b` bookmark cookie (2 minutes) makes that visitor's next reads see their own write. | `cloudflare/worker.ts`, `src/db/driver.d1.ts` |
| **Public pages** | Signed-out visits to home, `/courses`, subject pages, about, pricing, FAQ and legal pages are served from Cloudflare's edge cache for 10 minutes. The cache key includes a version number that goes up whenever a course is created, edited, published or content is imported, so changes show at once. Signed-in visitors and page-to-page navigation data are never cached. | `cloudflare/worker.ts`, `src/lib/public-cache.ts` |
| **Video progress** | Saved every 20 s while playing, on pause, at the end, and once when the tab closes (`sendBeacon`). Nothing loads from Stream until Play. | `lesson-video.tsx`, `/api/progress` |
| **Background work** | Emails and Razorpay events go on a Cloudflare Queue (batches of 10, 5 retries with back-off, then a dead-letter queue). Emails carry an idempotency key, so a retry never sends twice. | `src/lib/jobs/`, `cloudflare/worker.ts` |
| **Payments** | The webhook checks Razorpay's signature, stores each event once (by event id), answers 200 straight away and processes on the queue. A repeated or late event never double-enrols or double-charges; the amount must match the order. | `src/app/api/webhooks/razorpay`, `src/lib/payments/razorpay.ts` |
| **Scheduled jobs** | Hourly cron (`17 * * * *`): deletes expired sessions and codes, and processed webhook records older than 90 days. | `src/lib/jobs/run.ts` |
| **Bots** | Cloudflare Turnstile (invisible unless suspicious) on sign-in, sign-up, phone code and password reset, checked on the server. | `src/components/turnstile.tsx`, `src/lib/turnstile.ts` |
| **Passwords** | Hashed with the runtime's native scrypt (same settings and format as Better Auth's default, about 5× less CPU than its pure-JS fallback). | `src/lib/auth-core/password.ts` |
| **Logs** | Workers Logs on for staging and production (every request; lower `head_sampling_rate` in `wrangler.jsonc` if the log volume gets large). | `wrangler.jsonc` |
| **Backups** | D1 Time Travel is always on (checked on staging). Restore steps are in `docs/DEPLOY_CLOUDFLARE.md`. | — |

## Load test results (staging, 22 Dec 2026)

`loadtest/students.js` (k6) plays a student: browse public pages, sign in once, open the dashboard and a course, watch a lesson (three progress saves 20 s apart), and optionally take a quiz.

A 50-student trial on staging (Workers **Free** plan, workers.dev address, so no edge cache):

- **Sign-up and sign-in:** the first run failed for 1 in 4 bursts with *error 1102 (CPU time exceeded)* while hashing passwords. **Fixed** by switching to native scrypt: a burst of 50 simultaneous sign-ins then all succeeded.
- **Pages and saves:** with the fix, typical responses are 150–350 ms (p95 about 1 s for signed-in pages, 0.8 s for sign-in). A share of requests, including ordinary page renders, still failed with error 1102. That is the Free plan's **10 ms CPU limit per request**, which a server-rendered app exceeds routinely. The Paid plan's limit is 30 s.
- **Not run:** the full 5,000-student test. On the Free plan it would fail for the reason above, and it would also use up the Free plan's 100,000 requests per day within minutes. **Run it after moving to Workers Paid.**

### Running the load test

1. Put staging on the Workers Paid plan.
2. Temporarily lift Better Auth's per-IP limit (all test traffic comes from one machine): `npx wrangler secret put AUTH_RATE_LIMIT --env staging` → `off`.
3. Create test students and enrol them: `node loadtest/seed.mjs --staging 5000 <course-slug>`.
4. Run: `k6 run -e BASE=<staging url> -e COURSE=<course-slug> -e LESSON=<lesson-id> -e ACCOUNTS=5000 loadtest/students.js` (add `-e PEAK=50 -e QUICK=1` for a short trial). 5,000 virtual users needs a large machine or k6 Cloud.
5. **Afterwards:** `npx wrangler secret delete AUTH_RATE_LIMIT --env staging`.

Staging uses Cloudflare's always-pass Turnstile test keys, so the script sends the documented dummy token. Production must use real keys, which reject it.

## Dashboard steps (do once for production)

### WAF rate-limiting rules
Security → WAF → Rate limiting rules → Create, on the `highachivers.com` zone (needs the custom domain). Use *Block* for 10 minutes when exceeded, counting by IP:

| Rule | Match | Limit |
|---|---|---|
| Sign-in | URI path starts with `/api/auth/sign-in` **or** (path `/login` and method `POST`) | 10 requests / 1 minute |
| Sign-up | URI path `/api/auth/sign-up/email` **or** (path `/signup` and method `POST`) | 5 / 1 minute |
| SMS codes | URI path contains `/phone-number/send-otp` **or** `/phone-number/request-password-reset` **or** (path `/onboarding/consent` and method `POST`) | 3 / 1 minute |
| Password reset | URI path `/api/auth/request-password-reset` **or** (path `/reset` and method `POST`) | 5 / 10 minutes |
| Payments | URI path `/api/webhooks/razorpay` | 60 / 1 minute |

Server actions post to the page's own URL, which is why `/login`, `/signup`, `/reset` and `/onboarding/consent` are listed alongside the API paths. Better Auth also has its own small per-IP limiter (on in production), but it is per Worker instance, so the WAF rules are the real defence.

### Alerts
Notifications → Add:
- **Workers: Weekly summary** and **Workers: Error rate** on `high-achivers-production` (e.g. above 2 % for 5 minutes).
- **Queues**: watch the dead-letter queue `high-achivers-jobs-production-dlq` (anything there is a job that failed 5 times).
- **D1**: storage/usage notifications if offered on your plan.

### D1 read replication
Storage & Databases → D1 → `high-achivers-production` → Settings → **Enable read replication**. The code already uses the Sessions API, so nothing else changes.

## Known limits

- Edge caching only works on a custom domain; on `*.workers.dev` every page is rendered fresh (`x-edge-cache: MISS`).
- D1 is a single SQLite database with one writer. Writes from 5,000 students (progress every 20 s ≈ 250 writes/s) are within what D1 handles, but they are the first thing to watch in the load test. If they become the bottleneck, batch progress saves through the queue.
- Certificates and reminder emails don't exist as features yet, so there are no queue jobs for them; adding one is a new `Job` type in `src/lib/jobs/types.ts`.
