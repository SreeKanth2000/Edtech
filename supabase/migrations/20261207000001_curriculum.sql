-- =====================================================================
-- Curriculum as data (docs/requirements.pdf, "Database tables": content group)
--
-- Boards, qualifications, the syllabus tree, shared concepts, the question
-- bank and diagram tasks are rows, so adding a board or subject means new
-- content rows, not new code. Rows are loaded from the reviewed files in
-- content/ by scripts/import-content.ts (service role).
--
-- Text ids (e.g. 'ib', 'cie-igcse-0455', 'econ-ped-001') match the content
-- files, so re-importing updates rows in place.
-- =====================================================================

create type public.review_state  as enum ('draft', 'review', 'approved', 'retired');
create type public.question_type as enum ('mcq', 'calculation', 'short', 'extended', 'data_response', 'diagram');

-- Teachers and admins (content staff).
create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('teacher', 'admin') from public.profiles where id = auth.uid()), false)
$$;

-- ---------- Boards, subjects, qualifications ----------
create table public.boards (
  id         text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),   -- 'ib', 'cie'
  name       text not null,                                              -- 'International Baccalaureate'
  short_name text not null,                                              -- 'IB'
  position   integer not null default 0,
  active     boolean not null default true
);

create table public.subjects (
  id       text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),     -- 'economics'
  name     text not null,
  position integer not null default 0
);

create table public.qualifications (
  id               text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'), -- 'cie-igcse-0455'
  board_id         text not null references public.boards (id),
  subject_id       text not null references public.subjects (id),
  name             text not null,                    -- 'Cambridge IGCSE Economics'
  short_name       text not null,                    -- 'IGCSE Economics'
  code             text,                             -- '0455'
  levels           text[] not null default '{}',     -- {'SL','HL'} / {'Core','Extended'} / {'AS','A'}
  syllabus_version text not null,                    -- e.g. '2027-2029'
  status           public.review_state not null default 'draft',
  position         integer not null default 0,
  updated_at       timestamptz not null default now()
);
create index on public.qualifications (board_id, subject_id);

-- ---------- Syllabus tree ----------
create table public.units (
  id               text primary key,                 -- '<qualification>:<code>'
  qualification_id text not null references public.qualifications (id) on delete cascade,
  code             text not null,
  title            text not null,
  levels           text[] not null default '{}',
  position         integer not null default 0
);
create index on public.units (qualification_id, position);

create table public.topics (
  id               text primary key,                 -- '<qualification>:<code>'
  unit_id          text not null references public.units (id) on delete cascade,
  qualification_id text not null references public.qualifications (id) on delete cascade, -- denormalised
  code             text not null,
  title            text not null,
  position         integer not null default 0
);
create index on public.topics (unit_id, position);

-- Shared master concepts, used across boards (e.g. 'price-elasticity-of-demand').
create table public.concepts (
  id      text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name    text not null,
  summary text not null default ''
);

create table public.learning_outcomes (
  id               text primary key,                 -- '<qualification>:<code>'
  topic_id         text not null references public.topics (id) on delete cascade,
  qualification_id text not null references public.qualifications (id) on delete cascade,
  code             text not null,
  statement        text not null,
  levels           text[] not null default '{}',
  concept_id       text references public.concepts (id),
  position         integer not null default 0
);
create index on public.learning_outcomes (topic_id, position);
create index on public.learning_outcomes (concept_id);

-- ---------- Sources (citations for any published material used) ----------
create table public.sources (
  id       text primary key,
  citation text not null,
  url      text,
  licence  text not null default ''
);

-- ---------- Question bank ----------
-- Separate from the per-lesson quiz tables in the first migration: one bank,
-- tagged by concept and qualification, that quizzes and papers draw from.
-- Answers and markschemes are staff-only; students get questions without
-- them through server routes (student hub).
create table public.bank_questions (
  id           text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'), -- 'econ-ped-001'
  concept_id   text not null references public.concepts (id),
  type         public.question_type not null,
  levels       text[] not null default '{}',
  stem         text not null,
  options      jsonb,                               -- mcq: [{ "id": "a", "label": "…" }]
  answer       text not null,
  markscheme   text not null default '',
  marks        smallint not null check (marks > 0),
  explanation  text not null default '',
  source       text not null default 'original',   -- 'original' or a sources.id
  review_state public.review_state not null default 'draft',
  reviewed_by  uuid references public.profiles (id),
  reviewed_at  timestamptz,
  updated_at   timestamptz not null default now()
);
create index on public.bank_questions (concept_id, review_state);

create table public.bank_question_qualifications (
  question_id      text not null references public.bank_questions (id) on delete cascade,
  qualification_id text not null references public.qualifications (id) on delete cascade,
  syllabus_version text,
  primary key (question_id, qualification_id)
);
create index on public.bank_question_qualifications (qualification_id);

-- ---------- Diagram tasks ----------
create table public.diagrams (
  id           text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  concept_id   text not null references public.concepts (id),
  title        text not null,
  levels       text[] not null default '{}',
  task         jsonb not null,                      -- what the student is given and asked to do
  answer       jsonb not null,                      -- the expected end state (staff-only)
  review_state public.review_state not null default 'draft',
  updated_at   timestamptz not null default now()
);

create table public.diagram_qualifications (
  diagram_id       text not null references public.diagrams (id) on delete cascade,
  qualification_id text not null references public.qualifications (id) on delete cascade,
  primary key (diagram_id, qualification_id)
);

-- ---------- Reviews and error reports ----------
create table public.content_reviews (
  id          uuid primary key default gen_random_uuid(),
  item_type   text not null check (item_type in ('question', 'diagram', 'lesson', 'syllabus')),
  item_id     text not null,
  reviewer_id uuid not null references public.profiles (id),
  decision    public.review_state not null,
  notes       text not null default '',
  created_at  timestamptz not null default now()
);
create index on public.content_reviews (item_type, item_id, created_at desc);

create table public.error_reports (
  id          uuid primary key default gen_random_uuid(),
  item_type   text not null check (item_type in ('question', 'diagram', 'lesson', 'syllabus', 'page')),
  item_id     text not null,
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  message     text not null check (length(message) between 3 and 2000),
  status      text not null default 'open' check (status in ('open', 'fixed', 'dismissed')),
  created_at  timestamptz not null default now()
);
create index on public.error_reports (status, created_at desc);

-- ---------- Lessons and courses link to the syllabus ----------
create table public.lesson_outcomes (
  lesson_id  uuid not null references public.lessons (id) on delete cascade,
  outcome_id text not null references public.learning_outcomes (id) on delete cascade,
  primary key (lesson_id, outcome_id)
);

-- Courses now belong to a qualification; the old class/board columns are optional.
alter table public.courses add column qualification_id text references public.qualifications (id);
alter table public.courses alter column class_level drop not null;
alter table public.courses alter column board drop not null;
create index on public.courses (qualification_id, status);

-- Lesson videos: Cloudflare Stream video id (the plan's video service).
comment on column public.lessons.video_playback_id is 'Cloudflare Stream video id';

-- ---------- updated_at triggers ----------
create trigger t_qualifications_touch before update on public.qualifications for each row execute function public.touch_updated_at();
create trigger t_bank_questions_touch before update on public.bank_questions for each row execute function public.touch_updated_at();
create trigger t_diagrams_touch       before update on public.diagrams       for each row execute function public.touch_updated_at();

-- =====================================================================
-- Row Level Security
-- Syllabus and concepts are public (they are shown on the public site);
-- answers, markschemes and reviews are staff-only. All writes come from
-- the import script (service role) or an admin.
-- =====================================================================
alter table public.boards                       enable row level security;
alter table public.subjects                     enable row level security;
alter table public.qualifications               enable row level security;
alter table public.units                        enable row level security;
alter table public.topics                       enable row level security;
alter table public.concepts                     enable row level security;
alter table public.learning_outcomes            enable row level security;
alter table public.sources                      enable row level security;
alter table public.bank_questions               enable row level security;
alter table public.bank_question_qualifications enable row level security;
alter table public.diagrams                     enable row level security;
alter table public.diagram_qualifications       enable row level security;
alter table public.content_reviews              enable row level security;
alter table public.error_reports                enable row level security;
alter table public.lesson_outcomes              enable row level security;

-- Public catalogue
create policy "public read" on public.boards   for select using (active or public.is_admin());
create policy "public read" on public.subjects for select using (true);
create policy "public read" on public.qualifications for select
  using (status = 'approved' or public.is_staff());
create policy "public read" on public.units for select
  using (exists (select 1 from public.qualifications q where q.id = qualification_id
                 and (q.status = 'approved' or public.is_staff())));
create policy "public read" on public.topics for select
  using (exists (select 1 from public.qualifications q where q.id = qualification_id
                 and (q.status = 'approved' or public.is_staff())));
create policy "public read" on public.learning_outcomes for select
  using (exists (select 1 from public.qualifications q where q.id = qualification_id
                 and (q.status = 'approved' or public.is_staff())));
create policy "public read" on public.concepts for select using (true);
create policy "public read" on public.sources  for select using (true);
create policy "read" on public.lesson_outcomes for select using (true);

-- Admin writes (the import script uses the service role, which bypasses RLS)
create policy "admin writes" on public.boards            for all using (public.is_admin()) with check (public.is_admin());
create policy "admin writes" on public.subjects          for all using (public.is_admin()) with check (public.is_admin());
create policy "admin writes" on public.qualifications    for all using (public.is_admin()) with check (public.is_admin());
create policy "admin writes" on public.units             for all using (public.is_admin()) with check (public.is_admin());
create policy "admin writes" on public.topics            for all using (public.is_admin()) with check (public.is_admin());
create policy "admin writes" on public.concepts          for all using (public.is_admin()) with check (public.is_admin());
create policy "admin writes" on public.learning_outcomes for all using (public.is_admin()) with check (public.is_admin());
create policy "admin writes" on public.sources           for all using (public.is_admin()) with check (public.is_admin());
create policy "staff writes" on public.lesson_outcomes   for all using (public.is_staff()) with check (public.is_staff());

-- Question bank and diagrams: staff only (answers must never reach students directly)
create policy "staff reads" on public.bank_questions for select using (public.is_staff());
create policy "staff writes" on public.bank_questions for all using (public.is_staff()) with check (public.is_staff());
create policy "staff reads" on public.bank_question_qualifications for select using (public.is_staff());
create policy "staff writes" on public.bank_question_qualifications for all using (public.is_staff()) with check (public.is_staff());
create policy "staff reads" on public.diagrams for select using (public.is_staff());
create policy "staff writes" on public.diagrams for all using (public.is_staff()) with check (public.is_staff());
create policy "staff reads" on public.diagram_qualifications for select using (public.is_staff());
create policy "staff writes" on public.diagram_qualifications for all using (public.is_staff()) with check (public.is_staff());

-- Reviews: staff
create policy "staff reads" on public.content_reviews for select using (public.is_staff());
create policy "staff reviews" on public.content_reviews for insert
  with check (public.is_staff() and reviewer_id = auth.uid());

-- Error reports: anyone signed in reports; reporter and staff read; staff update status
create policy "report" on public.error_reports for insert
  with check (reporter_id = auth.uid() and status = 'open');
create policy "read own or staff" on public.error_reports for select
  using (reporter_id = auth.uid() or public.is_staff());
create policy "staff updates" on public.error_reports for update
  using (public.is_staff()) with check (public.is_staff());
