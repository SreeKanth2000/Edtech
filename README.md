# High Achievers — Economics, Business & Accounting for top grades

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
| App | Next.js 15 (App Router), TypeScript, Tailwind CSS 4 |
| Database, auth, files | Supabase (Postgres + Row Level Security, Auth, Storage) |
| Payments | Razorpay (Milestone 4) |
| Video | Cloudflare Stream |
| AI (tutor, question writing, marking feedback) | AI model API, with a monthly spend limit |
| SMS (parent consent OTP) | MSG91 |
| Hosting | Vercel |

## Roles

- **Student**: signs up themselves. Optionally (`REQUIRE_PARENT_CONSENT=true`), a parent
  or guardian confirms by SMS OTP before the student can use the app (DPDP Act). This is
  off for now. Parents have no account.
- **Teacher**: created by an admin; sees only assigned courses and their students.
- **Admin**: full access.

Every rule is enforced in the database with Row Level Security, not just in the UI.

## Getting started

### 1. Install

```bash
npm install
cp .env.example .env.local
```

### 2. Create the Supabase project

1. Create a project at [supabase.com](https://supabase.com) (region: Mumbai).
2. Copy the project URL, anon key and service role key into `.env.local`.
3. Run the migration: open **SQL Editor**, paste
   `supabase/migrations/20261206000001_init.sql`, run it. (Or with the Supabase CLI:
   `supabase link` then `supabase db push`.)
4. Run `supabase/migrations/20261207000001_curriculum.sql` and then
   `supabase/migrations/20261208000001_qualification_summary.sql` the same way (migrations run in
   file-name order).
5. Load the syllabus and content: `npm run content:import` (only approved questions and
   diagrams). On a test database, `npm run content:import -- --drafts` loads the drafts too.
6. Optional, for local testing only: run `supabase/seed.sql` for sample courses.

### 3. Configure Supabase Auth

In **Authentication → URL Configuration**:

- Site URL: `http://localhost:3000` (your real domain in production)
- Redirect URLs: `http://localhost:3000/auth/callback`, `https://your-domain/auth/callback`

In **Authentication → Providers**:

- **Email**: on. Keep "Confirm email" on for production.
- **Google**: add a Google OAuth client ID and secret.
- **Phone** (mobile OTP login): needs an SMS provider configured in Supabase.

### 4. Run

```bash
npm run dev
```

Open http://localhost:3000. Parent consent is off by default (`REQUIRE_PARENT_CONSENT=false`),
so students go straight to the app after sign-up. If you turn it on without MSG91 keys,
consent codes are printed in the terminal running `npm run dev`.

### 5. Make yourself an admin

Sign up once, then in the Supabase SQL Editor:

```sql
update public.profiles set role = 'admin'
where id = (select id from auth.users where email = 'you@example.com');

-- Remove the student row created at sign-up:
delete from public.students
where profile_id = (select id from auth.users where email = 'you@example.com');
```

To make a teacher (until the admin UI exists, Milestone 6):

```sql
update public.profiles set role = 'teacher' where id = '<user id>';
insert into public.teachers (profile_id, subjects) values ('<user id>', '{Mathematics}');
delete from public.students where profile_id = '<user id>';
```

## Project structure

```
src/
  app/
    (auth)/            login, signup, password reset + server actions
    (site)/[page]/     public placeholder pages (Milestone 2)
    auth/callback/     Google / email-link landing
    onboarding/consent parent consent by SMS OTP
    learn/             student app
    teach/             teacher app
    admin/             admin panel
  components/          UI primitives, app shell
  config/brand.ts      brand name and contact details (one place to rebrand)
  lib/                 auth guards, Supabase clients, money, phone, SMS
  middleware.ts        session refresh + login redirect for app areas
supabase/
  migrations/          database schema, RLS policies, storage buckets
  seed.sql             sample data for development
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

Push to GitHub, import the repo in Vercel, add the variables from `.env.example`, and
add the production `/auth/callback` URL in Supabase. When you turn on parent consent
(`REQUIRE_PARENT_CONSENT=true`), also set `MSG91_AUTH_KEY` and `MSG91_TEMPLATE_ID` (a
DLT-approved OTP template): in production, consent SMS fails loudly if these are missing.
