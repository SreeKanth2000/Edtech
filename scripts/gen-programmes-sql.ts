/**
 * Writes supabase/migrations/20261220000001_programmes.sql from
 * src/lib/programmes/seed.ts: the tables, row-level security and the seed rows.
 * Run: npx tsx scripts/gen-programmes-sql.ts
 * Every insert is an upsert, so the file is safe to run more than once.
 */
import { writeFileSync } from "node:fs";
import { BOARDS, OFFERINGS, PROGRAMMES, SUBJECTS } from "../src/lib/programmes/seed";

const q = (v: string | null | undefined) => (v == null ? "null" : `'${v.replace(/'/g, "''")}'`);
const arr = (v: string[]) => `array[${v.map(q).join(", ")}]::text[]`;
const json = (v: unknown) => (v == null ? "null" : `${q(JSON.stringify(v))}::jsonb`);

const out: string[] = [];
out.push(`-- =====================================================================
-- Programmes, exam boards, subjects and offerings (the Courses menu and the
-- /courses/[programme]/[subject] pages). Generated from src/lib/programmes/seed.ts
-- by scripts/gen-programmes-sql.ts: edit that file and regenerate, or add rows
-- here directly; the site reads these tables, so a new subject needs no code.
--
-- Additive only: two new tables, new board and subject rows, and two nullable
-- columns on courses. CBSE/ICSE/State courses (courses.board) are untouched.
-- Safe to run more than once.
-- =====================================================================

create table if not exists public.programmes (
  id         text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),  -- 'igcse', 'a-level'
  name       text not null,                                             -- 'AS & A Level'
  helper     text not null default '',                                  -- menu helper line
  age_range  text,                                                      -- '16–19'
  accent     text not null default '#2f80ff',                           -- CSS colour for accents
  position   integer not null default 0,
  active     boolean not null default true
);

-- One row per programme + board + subject: what a student can actually enrol on.
create table if not exists public.offerings (
  id               text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  programme_id     text not null references public.programmes (id),
  board_id         text not null references public.boards (id),
  subject_id       text not null references public.subjects (id),
  code             text,                              -- headline code: '0455', 'YEC11'
  -- [{ key, label, code, pricePaise (SAMPLE, GST incl.), papers: [{ name, format, duration, marks, weight }] | null }]
  levels           jsonb not null default '[]',
  grading          text not null,                     -- 'A* to G', '1 to 7'
  exam_sessions    text[] not null default '{}',
  syllabus_years   text,                              -- null = still being confirmed
  notes            text,
  qualification_id text,                              -- syllabus tree (public.qualifications), when imported
  topics           jsonb,                             -- ["unit title", ...]; null = still being confirmed
  includes         text[] not null default '{}',
  add_on           jsonb,                             -- { name, pricePaise }
  position         integer not null default 0,
  active           boolean not null default true
);
create index if not exists offerings_programme_subject on public.offerings (programme_id, subject_id, position);

-- Courses link to an offering and a level (both optional, so existing courses keep working).
alter table public.courses add column if not exists offering_id text references public.offerings (id);
alter table public.courses add column if not exists level text;
create index if not exists courses_offering on public.courses (offering_id, status);

alter table public.programmes enable row level security;
alter table public.offerings  enable row level security;

drop policy if exists "public read" on public.programmes;
create policy "public read" on public.programmes for select using (active or public.is_admin());
drop policy if exists "public read" on public.offerings;
create policy "public read" on public.offerings for select using (active or public.is_admin());
drop policy if exists "admin writes" on public.programmes;
create policy "admin writes" on public.programmes for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin writes" on public.offerings;
create policy "admin writes" on public.offerings for all using (public.is_admin()) with check (public.is_admin());
`);

out.push("-- ---------- Seed ----------");
for (const b of BOARDS)
  out.push(
    `insert into public.boards (id, name, short_name, position) values (${q(b.id)}, ${q(b.name)}, ${q(b.shortName)}, ${b.position})\n  on conflict (id) do update set name = excluded.name, short_name = excluded.short_name;`,
  );
for (const s of SUBJECTS)
  out.push(`insert into public.subjects (id, name, position) values (${q(s.id)}, ${q(s.name)}, ${s.position})\n  on conflict (id) do update set name = excluded.name;`);
for (const p of PROGRAMMES)
  out.push(
    `insert into public.programmes (id, name, helper, age_range, accent, position) values (${q(p.id)}, ${q(p.name)}, ${q(p.helper)}, ${q(p.ageRange)}, ${q(p.accent)}, ${p.position})\n  on conflict (id) do update set name = excluded.name, helper = excluded.helper, age_range = excluded.age_range, accent = excluded.accent, position = excluded.position;`,
  );
for (const o of OFFERINGS)
  out.push(
    `insert into public.offerings (id, programme_id, board_id, subject_id, code, levels, grading, exam_sessions, syllabus_years, notes, qualification_id, topics, includes, add_on, position) values (
  ${q(o.id)}, ${q(o.programmeId)}, ${q(o.boardId)}, ${q(o.subjectId)}, ${q(o.code)},
  ${json(o.levels)},
  ${q(o.grading)}, ${arr(o.examSessions)}, ${q(o.syllabusYears)}, ${q(o.notes)}, ${q(o.qualificationId)},
  ${json(o.topics)},
  ${arr(o.includes)}, ${json(o.addOn)}, ${o.position})
  on conflict (id) do update set programme_id = excluded.programme_id, board_id = excluded.board_id, subject_id = excluded.subject_id,
    code = excluded.code, levels = excluded.levels, grading = excluded.grading, exam_sessions = excluded.exam_sessions,
    syllabus_years = excluded.syllabus_years, notes = excluded.notes, qualification_id = excluded.qualification_id,
    topics = excluded.topics, includes = excluded.includes, add_on = excluded.add_on, position = excluded.position;`,
  );

writeFileSync("supabase/migrations/20261220000001_programmes.sql", out.join("\n\n") + "\n");
console.log(`wrote ${PROGRAMMES.length} programmes, ${OFFERINGS.length} offerings`);
