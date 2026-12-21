# High Achivers — Economics, Business & Accounting for top grades

Web portal for Economics, Business and Accounting across IGCSE, O Level, AS & A Level,
IB Diploma and AP: a public website, a student hub, a teacher hub and a school admin area.
Brand and logo files: [docs/BRAND.md](docs/BRAND.md).
The requirements are in [docs/requirements.pdf](docs/requirements.pdf).

**Principle:** courses are data. Boards, qualifications, the syllabus tree, concepts,
questions and diagram tasks live in reviewed files under `content/` and are loaded into the
database, so adding a board or subject means new content, not new code.

## Stack

| Layer | Choice |
| --- | --- |
| App | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4 |
| Database | Cloudflare D1 (SQLite) with Drizzle ORM; a local SQLite file in development |
| Auth | Better Auth (email + password, Google, phone OTP) |
| Files | Cloudflare R2, private, via short-lived signed links |
| Payments | Razorpay (Milestone 4) |
| Video | Cloudflare Stream |
| AI (tutor, question writing, marking feedback) | AI model API, with a monthly spend limit |
| SMS (parent consent OTP) | MSG91 |
| Hosting | Cloudflare Workers (OpenNext adapter) |

## Roles

- **Student**: signs up themselves. Optionally (`REQUIRE_PARENT_CONSENT=true`), a parent
  or guardian confirms by SMS OTP before the student can use the app (DPDP Act). This is
  off for now. Parents have no account.
- **Teacher**: created by an admin; sees only assigned courses and their students.
- **Admin**: full access.

Every rule is enforced on the server in one permissions module (`src/lib/permissions.ts`), not just in the UI. See `docs/SECURITY_MIGRATION.md`.

## Getting started

### 1. Install

```bash
npm install
cp .env.example .env.local
```

### 2. Create the local database

```bash
npm run db:migrate:local      # creates .data/local.db with every table
npm run content:import        # syllabus + approved questions and diagrams
```

On a test database, `npm run content:import -- --drafts` loads the drafts too.

### 3. Fill in .env.local

At minimum set `BETTER_AUTH_SECRET` (any long random string). Google sign-in, email,
SMS and file uploads each switch on when their keys are set; see `.env.example`.

### 4. Run

```bash
npm run dev
```

Open http://localhost:3000. Parent consent is off by default (`REQUIRE_PARENT_CONSENT=false`),
so students go straight to the app after sign-up. If you turn it on without MSG91 keys,
consent codes are printed in the terminal running `npm run dev`.

### 5. Make yourself an admin

Sign up once, then:

```bash
npm run db:set-role -- you@example.com admin
npm run db:set-role -- someone@example.com teacher
```

Add `--staging` or `--production` to change a deployed database (needs `npx wrangler login`).
After that, admins change roles from **Admin → Teachers**.

## Project structure

```
src/
  app/
    (auth)/            login, signup, password reset + server actions
    (site)/[page]/     public placeholder pages (Milestone 2)
    api/auth/          Better Auth (email, Google, phone OTP, reset)
    onboarding/consent parent consent by SMS OTP
    learn/             student app
    teach/             teacher app
    admin/             admin panel
  components/          UI primitives, app shell
  config/brand.ts      brand name and contact details (one place to rebrand)
  db/                  Drizzle schema and database drivers (D1 / local SQLite)
  lib/                 auth, permissions, data queries, R2, money, phone, SMS
  proxy.ts             login redirect for app areas
drizzle/migrations/    database schema (applied to D1 and the local file)
supabase/              the old Postgres schema, kept for reference only
```

## Rebranding

Change `src/config/brand.ts` and the colour tokens at the top of `src/app/globals.css`.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Production build (also type-checks and lints) |
| `npm run start` | Serve the production build |
| `npm run lint` | ESLint |
| `npm test` | Unit tests (Vitest), including the content checks |
| `npm run content:check` | Validates every file in `content/` (no database needed) |
| `npm run content:import` | Loads `content/` into the database (needs the service role key) |

## Content

```
content/
  concepts.json   shared concepts used across boards
  syllabus/       one file per qualification: board, units, topics, learning outcomes
  questions/      question bank (format from the technical plan)
  diagrams/       diagram tasks and their expected answers
  topics/         notes in Markdown, one folder per subject
```

Every question and diagram stays a draft until a reviewer signs it off (set
`"review_state": "approved"` or fill `reviewed_by`). Only approved items are imported into a
production database. All sample items in this repository are drafts, and the syllabus files
must be checked against each board's current published syllabus before launch.

## Deploying

See `docs/DEPLOY_CLOUDFLARE.md` for environments, secrets and the deploy steps. When you turn on parent consent
(`REQUIRE_PARENT_CONSENT=true`), also set `MSG91_AUTH_KEY` and `MSG91_TEMPLATE_ID` (a
DLT-approved OTP template): in production, consent SMS fails loudly if these are missing.
