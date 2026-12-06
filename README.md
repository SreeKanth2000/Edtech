# [BRAND] — K-12 online academy

Production web platform for an online K-12 academy in India: students buy and take
courses, teachers build and grade them, the owner runs everything from an admin panel.

**Status:** Milestone 1 (Foundation) is complete. See the product spec for the full
build plan.

## Stack

| Layer | Choice |
| --- | --- |
| App | Next.js 15 (App Router), TypeScript, Tailwind CSS 4 |
| Database, auth, files | Supabase (Postgres + Row Level Security, Auth, Storage) |
| Payments | Razorpay (Milestone 4) |
| Video | Mux (Milestone 3) |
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
4. Optional, for local testing only: run `supabase/seed.sql` for sample courses.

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

## Deploying

Push to GitHub, import the repo in Vercel, add the variables from `.env.example`, and
add the production `/auth/callback` URL in Supabase. When you turn on parent consent
(`REQUIRE_PARENT_CONSENT=true`), also set `MSG91_AUTH_KEY` and `MSG91_TEMPLATE_ID` (a
DLT-approved OTP template): in production, consent SMS fails loudly if these are missing.
