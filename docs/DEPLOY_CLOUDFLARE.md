# Deploying High Achivers on Cloudflare

Everything runs on Cloudflare: the site and its server code on **Workers**, data in **D1**, files in **R2**, lesson video in **Stream**, background work on **Queues** and **Cron Triggers**. Supabase and Netlify are no longer used by this code. The old Netlify site keeps running until you switch the domain over.

## Architecture

```
Browser ──► highachivers.com (Cloudflare edge: WAF rules, cache)
              │
              ▼
        Worker  cloudflare/worker.ts
          ├─ edge cache for public pages (home, /courses, subject pages, about…)
          ├─ D1 session per request (reads from the nearest replica, ha_d1b cookie)
          ├─ blocks /api/internal/* from outside
          ├─ queue consumer ─┐     cron "17 * * * *" ─┐
          │                  ▼                        ▼
          │          /api/internal/jobs (in-process only): emails, Razorpay events, hourly cleanup
          ▼
        Next.js app (OpenNext build in .open-next/)
          ├─ Better Auth  (/api/auth/*: email+password, Google, phone OTP, reset)
          ├─ src/lib/permissions.ts: every access rule (replaces Supabase RLS)
          └─ Drizzle ORM ──► D1 (SQLite)

  R2 bucket ◄── signed upload/download links (notes, submissions, doubt images, library)
  Stream    ◄── signed playback tokens, enrolled students only, nothing loads before Play
  Resend    ◄── email (password reset and notifications), sent through the queue
  MSG91     ◄── SMS codes (sign-in and parental consent)
  Razorpay  ──► /api/webhooks/razorpay (signature-checked, idempotent)
```

Key files: `wrangler.jsonc` (environments and bindings), `cloudflare/worker.ts` (cache, D1 sessions, queues, cron), `src/db/schema.ts` and `drizzle/migrations/` (database), `src/lib/auth-core/server.ts` (sign-in), `src/lib/permissions.ts` (who can see what; mapped rule by rule in `docs/SECURITY_MIGRATION.md`).

## Environments

| | Local | Staging | Production |
|---|---|---|---|
| Address | http://localhost:3000 | https://high-achivers-staging.highachievers2027.workers.dev | https://highachivers.com (once the domain is attached) |
| Worker | `next dev` | `high-achivers-staging` | `high-achivers-production` |
| Database | `.data/local.db` (a SQLite file) | D1 `high-achivers-staging` | D1 `high-achivers-production` (created; migrations and catalogue applied) |
| Queues | jobs run inline | `high-achivers-jobs-staging` (+ `-dlq`) | `high-achivers-jobs-production` (+ `-dlq`) |
| Public build values | `.env.local` | `cloudflare/staging.public.env` | `cloudflare/production.public.env` |
| Secrets | `.env.local` (never committed) | `wrangler secret put … --env staging` | `wrangler secret put … --env production` |

`cloudflare/*.public.env` may only contain `NEXT_PUBLIC_*` values. The build script refuses anything else, so a secret can't be committed by accident.

## Secrets

Set each with `npx wrangler secret put NAME --env production` (it asks for the value; nothing is stored in the repo). Staging already has the ones marked ✓.

| Secret | What it is | Staging |
|---|---|---|
| `BETTER_AUTH_SECRET` | Random 32+ character string that signs sessions. Use a **different** one for production: `openssl rand -base64 32` | ✓ |
| `BETTER_AUTH_URL` | The site's own address, e.g. `https://highachivers.com` | ✓ |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in | ✓ |
| `RESEND_API_KEY`, `EMAIL_FROM` | Email sending (`High Achivers <no-reply@highachivers.com>`) | ✓ |
| `TURNSTILE_SECRET_KEY` | Bot check on sign-in, sign-up, OTP, reset. **Staging uses Cloudflare's always-pass test key** | ✓ (test) |
| `REQUIRE_PARENT_CONSENT` | `true` to hold students until a parent verifies by SMS | ✓ |
| `CONSENT_OTP_SECRET` | Random string for consent codes | ✓ |
| `MSG91_AUTH_KEY`, `MSG91_TEMPLATE_ID` | SMS codes | missing |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | File storage | missing |
| `STREAM_CUSTOMER_CODE`, `STREAM_SIGNING_KEY_ID`, `STREAM_SIGNING_KEY_JWK` | Lesson video. Set by `npm run stream:setup -- --production` | missing |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Payments | webhook only (test value) |
| `AI_API_KEY` (+ optional `AI_MODEL`, `AI_MONTHLY_SPEND_LIMIT_INR`, `AI_DAILY_LIMIT_PER_TEACHER`) | AI marking, library answers and the course AI assistant | ✓ |
| `AI_GATEWAY_URL` (or `CF_ACCOUNT_ID` + `AI_GATEWAY_ID`), optional `AI_GATEWAY_TOKEN` | Route Claude calls through Cloudflare AI Gateway | missing |
| `SENTRY_DSN` | Optional error reporting | — |

Public build values (in `cloudflare/production.public.env`): `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`.

## Dashboard steps (one-time)

1. **Workers Paid plan** (Workers & Pages → Plans, about $5/month). Required: the Free plan stops any request after 10 ms of CPU, and staging hits that limit under even 50 users (see `docs/SCALING.md`).
2. **Turnstile**: Turnstile → Add widget → domain `highachivers.com`, mode *Managed*. Put the site key in `cloudflare/production.public.env` and the secret in `TURNSTILE_SECRET_KEY`.
3. **R2**: create a private bucket, an API token with Object Read & Write on it, and a CORS rule allowing `PUT` with header `content-type` from your site's address.
4. **Stream**: enable Stream, create an API token with *Stream: Edit*, put `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_STREAM_API_TOKEN` in `.env.local`, run `npm run stream:setup -- --production`. Upload videos with *Require signed URLs* on.
5. **D1 read replication**: Storage & Databases → D1 → `high-achivers-production` → Settings → Read replication → Enable.
6. **WAF rate limits and alerts**: see `docs/SCALING.md`.
7. **Custom domain**: Workers & Pages → `high-achivers-production` → Settings → Domains & Routes → Add → `highachivers.com` (and `www`). Edge caching of public pages only works on a custom domain.
8. **Razorpay**: Dashboard → Webhooks → URL `https://highachivers.com/api/webhooks/razorpay`, events `payment.captured`, `payment.failed`, `order.paid`; copy its secret into `RAZORPAY_WEBHOOK_SECRET`.
9. **Google**: add `https://highachivers.com/api/auth/callback/google` to the OAuth client's redirect URIs, then *Publish app*.
10. **AI Search** (course resources): AI Search → Create → instance `high-achivers-staging` (and `high-achivers-production`), data source R2 bucket of the same name, path prefix `ai-index/`. Then add to the matching env in `wrangler.jsonc`: `"ai_search": [{ "binding": "AI_SEARCH", "instance_name": "<name>" }]` and redeploy. The instance must exist before the deploy. Until then the assistant uses keyword search over the same pages.
11. **AI Gateway** (optional): AI → AI Gateway → Create gateway `high-achivers`. Set `CF_ACCOUNT_ID` and `AI_GATEWAY_ID` (or `AI_GATEWAY_URL`) as secrets; if you turn on *Authenticated gateway*, also `AI_GATEWAY_TOKEN`.
12. **Builds from GitHub** (optional): Workers & Pages → the Worker → Settings → Build → Connect. Build command `npm run cf:build:staging` (or `:production`), deploy command `npx wrangler deploy --env staging --autoconfig=false`.

## Deploying

```bash
npm run lint && npm test && npm run typecheck   # checks
npm run db:migrate:production                   # only when drizzle/migrations changed: run BEFORE the deploy
npm run cf:deploy:production                    # build + upload
npm run content:import -- --production          # only when content/ changed
```

Staging is the same with `staging`. Make a database change with `npm run db:generate` after editing `src/db/schema.ts`; migrations must be additive (add columns/tables) so the running version keeps working while the new one rolls out.

Make a user an admin or teacher: `npm run db:set-role -- someone@example.com admin --production`.

On Windows, `wrangler dev`/`opennextjs-cloudflare deploy` crash in the local runtime; the `cf:*` scripts avoid it by building with OpenNext and uploading with plain `wrangler deploy`. GitHub builds run on Linux and are unaffected.

## Rolling back

- **Code**: `npx wrangler deployments list --env production`, then `npx wrangler rollback <version-id> --env production` (or Workers & Pages → the Worker → Deployments → *Rollback*). Instant; the previous version keeps serving.
- **Data**: D1 Time Travel keeps point-in-time restore points (7 days on Free, 30 on Paid). `npx wrangler d1 time-travel info high-achivers-production --env production` shows the current bookmark; `npx wrangler d1 time-travel restore high-achivers-production --env production --timestamp=<ISO time>` restores the whole database to that moment. Restoring is all-or-nothing, so note the current bookmark first so you can undo it.
- **A stuck background job**: failed jobs retry 5 times with back-off, then land in `high-achivers-jobs-production-dlq` (Queues in the dashboard shows them).

## Bulk-importing books into the Resource Library

Large PDFs (over the 50 MB browser upload limit) go in with a script that reads
each file name (subject, SL/HL, type, authors, edition, publisher, year),
creates the IB Economics and IB Business Management courses if missing, uploads
each book to R2 under a clear name, reads its text and records it in D1:

```
npx tsx --env-file=.env.local scripts/import-resources.mts "C:\path\to\folder" --env staging --dry-run   # check the plan
npx tsx --env-file=.env.local scripts/import-resources.mts "C:\path\to\folder" --env staging
```

For production, run it with `R2_BUCKET=high-achivers-production` and `--env production`.
Re-running replaces a book rather than duplicating it. If AI Search is set up,
start a sync afterwards (AI Search → the instance → Sync) so it picks up the new pages.

### Any other course: `--course`

Add `--course <slug>` (the course's web address name, from Admin → Courses) to
put every PDF in a folder into that course's library, tagged with its
programme, board and subject:

```
npx tsx --env-file=.env.local scripts/import-resources.mts "C:\path\to\folder" --env staging --course igcse-economics --dry-run
npx tsx --env-file=.env.local scripts/import-resources.mts "C:\path\to\folder" --env staging --course igcse-economics
```

## Question bank (Paper maker)

The bank is built from past papers, mark schemes and MCQ files in the library,
with no AI. Name the files so their type and pairs are clear:

| File | Read as |
|---|---|
| `0455_s23_qp_12.pdf` / `0455_s23_ms_12.pdf` | Cambridge question paper / its mark scheme (paired automatically) |
| `4EC1_01_que_20230601.pdf` / `4EC1_01_msc_20230824.pdf` | Edexcel question paper / mark scheme |
| `Economics paper 1 HL May 2022.pdf` / `… markscheme May 2022.pdf` | Other boards: paper, level and session from the words |
| `Inflation topic MCQs.pdf` | Topic-wise MCQs with the answer list printed at the end |

After uploading (in the browser, or with the script above), open
**Admin → Question bank** and click **Update question bank**. It reads new and
changed files in the background, a few at a time, and the page shows progress.
A file whose name doesn't say its type can be set in the table there.

MCQs with no answer list or mark scheme get a suggested answer from the
course notes, shown with * for teachers to check; adding the real mark scheme
and clicking Update question bank replaces it. Written questions without a mark
scheme show "No answer yet". Scanned PDFs (no text layer) can't be read.

## AI on or off

`AI_GENERATION` (a Worker variable, default off) decides how the teacher tools work:

- **off**: Quizzes use the Paper maker; Slides, Flashcards, Notes, Lesson
  planner and Ask build from the course files and the question bank. No Claude
  API key or credits needed.
- **true**: the same sections also offer "Generate with AI" (needs `AI_API_KEY` and credits).

