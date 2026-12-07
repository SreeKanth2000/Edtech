-- Assessments, batches, lesson notes and teacher materials (lesson plans,
-- slides, worksheets, flashcards). Separate from the old lesson quizzes.
--
-- Additive and safe to run more than once: it only creates what is missing
-- and never drops a table or deletes data. Policies are re-created by name.

-- ---------- Batches: groups of enrolled students within a course ----------
create table if not exists public.batches (
  id         uuid primary key default gen_random_uuid(),
  course_id  uuid not null references public.courses (id) on delete cascade,
  name       text not null,
  created_at timestamptz not null default now(),
  unique (course_id, name)
);

create table if not exists public.batch_members (
  batch_id   uuid not null references public.batches (id) on delete cascade,
  student_id uuid not null references public.students (profile_id) on delete cascade,
  primary key (batch_id, student_id)
);

create or replace function public.in_batch(p_batch uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.batch_members where batch_id = p_batch and student_id = auth.uid())
$$;

-- ---------- Assessments ----------
do $$ begin
  create type public.assessment_kind as enum ('quiz', 'test');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.assessment_status as enum ('draft', 'published');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.assessment_question_type as enum ('mcq', 'true_false', 'short_answer');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.question_level as enum ('easy', 'medium', 'hard');
exception when duplicate_object then null; end $$;

create table if not exists public.assessments (
  id           uuid primary key default gen_random_uuid(),
  course_id    uuid not null references public.courses (id) on delete cascade,
  chapter_id   uuid not null references public.chapters (id) on delete cascade,
  batch_id     uuid references public.batches (id) on delete set null,  -- null: every enrolled student
  kind         public.assessment_kind not null,
  title        text not null,
  status       public.assessment_status not null default 'draft',
  lesson_ids   uuid[] not null default '{}',   -- the lessons the questions are drawn from
  settings     jsonb not null default '{}',    -- count, types and difficulty mix asked for
  created_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  published_at timestamptz
);
create index if not exists assessments_course_chapter_idx on public.assessments (course_id, chapter_id);

create table if not exists public.assessment_questions (
  id               uuid primary key default gen_random_uuid(),
  assessment_id    uuid not null references public.assessments (id) on delete cascade,
  position         integer not null default 0,
  type             public.assessment_question_type not null,
  difficulty       public.question_level not null default 'medium',
  prompt           text not null,
  options          jsonb not null default '[]',  -- [{ "id": "a", "label": "…" }]; empty for short answer
  answer           text not null,                -- option id for mcq / true_false; model answer for short answer
  explanation      text,                         -- the answer key's explanation
  source_lesson_id uuid references public.lessons (id) on delete set null,
  marks            smallint not null default 1 check (marks > 0)
);
create index if not exists assessment_questions_order_idx on public.assessment_questions (assessment_id, position);

create table if not exists public.assessment_attempts (
  id            uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments (id) on delete cascade,
  student_id    uuid not null references public.students (profile_id) on delete cascade,
  answers       jsonb not null,           -- { question_id: option id or text }
  score         numeric(6,2) not null,    -- auto-marked questions only
  max_score     numeric(6,2) not null,
  submitted_at  timestamptz not null default now(),
  unique (assessment_id, student_id)
);

-- Can the current student take this assessment? Drafts never qualify.
create or replace function public.can_take_assessment(p_assessment uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.assessments a
    where a.id = p_assessment and a.status = 'published'
      and public.is_enrolled(a.course_id)
      and (a.batch_id is null or public.in_batch(a.batch_id))
  )
$$;

create or replace function public.has_attempted(p_assessment uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.assessment_attempts where assessment_id = p_assessment and student_id = auth.uid())
$$;

-- Questions without answers, for a student about to take the assessment.
create or replace function public.assessment_paper(p_assessment uuid)
returns table (id uuid, "position" integer, type public.assessment_question_type, prompt text, options jsonb, marks smallint)
language sql stable security definer set search_path = public as $$
  select q.id, q.position, q.type, q.prompt, q.options, q.marks
  from public.assessment_questions q
  where q.assessment_id = p_assessment and public.can_take_assessment(p_assessment)
  order by q.position
$$;

-- Grades and saves a student's one attempt. Short answers are shown with the
-- model answer but not auto-marked, so they are left out of the score.
create or replace function public.submit_assessment(p_assessment uuid, p_answers jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_score numeric := 0;
  v_max   numeric := 0;
  v_id    uuid;
begin
  if not public.can_take_assessment(p_assessment) then
    raise exception 'This assessment is not available to you';
  end if;
  if public.has_attempted(p_assessment) then
    raise exception 'You have already submitted this assessment';
  end if;
  select coalesce(sum(q.marks) filter (where q.type <> 'short_answer'), 0),
         coalesce(sum(q.marks) filter (where q.type <> 'short_answer' and p_answers ->> q.id::text = q.answer), 0)
    into v_max, v_score
  from public.assessment_questions q
  where q.assessment_id = p_assessment;

  insert into public.assessment_attempts (assessment_id, student_id, answers, score, max_score)
  values (p_assessment, auth.uid(), p_answers, v_score, v_max)
  returning id into v_id;
  return v_id;
end $$;

-- ---------- Lesson notes (AI summaries, cached; rebuilt when the lesson text changes) ----------
create table if not exists public.lesson_summaries (
  lesson_id    uuid primary key references public.lessons (id) on delete cascade,
  summary      text not null,
  source_hash  text not null,
  generated_at timestamptz not null default now()
);

-- ---------- Teacher materials ----------
do $$ begin
  create type public.generation_kind as enum ('lesson_plan', 'slides', 'worksheet', 'flashcards');
exception when duplicate_object then null; end $$;

create table if not exists public.teacher_generations (
  id         uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  course_id  uuid not null references public.courses (id) on delete cascade,
  lesson_id  uuid references public.lessons (id) on delete set null,
  kind       public.generation_kind not null,
  input      jsonb not null default '{}',
  output     jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists teacher_generations_teacher_idx on public.teacher_generations (teacher_id, created_at desc);

-- ---------- RLS ----------
alter table public.batches              enable row level security;
alter table public.batch_members        enable row level security;
alter table public.assessments          enable row level security;
alter table public.assessment_questions enable row level security;
alter table public.assessment_attempts  enable row level security;
alter table public.lesson_summaries     enable row level security;
alter table public.teacher_generations  enable row level security;

drop policy if exists "staff manage" on public.batches;
create policy "staff manage" on public.batches for all
  using (public.teaches(course_id) or public.is_admin())
  with check (public.teaches(course_id) or public.is_admin());
drop policy if exists "members read" on public.batches;
create policy "members read" on public.batches for select using (public.in_batch(id));

drop policy if exists "staff manage" on public.batch_members;
create policy "staff manage" on public.batch_members for all
  using (exists (select 1 from public.batches b where b.id = batch_id and (public.teaches(b.course_id) or public.is_admin())))
  with check (exists (select 1 from public.batches b where b.id = batch_id and (public.teaches(b.course_id) or public.is_admin())));
drop policy if exists "own membership" on public.batch_members;
create policy "own membership" on public.batch_members for select using (student_id = auth.uid());

-- Staff see and edit everything, drafts included. Students see an assessment
-- only once it is published for them (or after they have taken it).
drop policy if exists "staff manage" on public.assessments;
create policy "staff manage" on public.assessments for all
  using (public.teaches(course_id) or public.is_admin())
  with check (public.teaches(course_id) or public.is_admin());
drop policy if exists "students read available" on public.assessments;
create policy "students read available" on public.assessments for select
  using (public.can_take_assessment(id) or public.has_attempted(id));

-- Students read questions (with answers and explanations) only after submitting;
-- before that they get the paper without answers from assessment_paper().
drop policy if exists "staff manage" on public.assessment_questions;
create policy "staff manage" on public.assessment_questions for all
  using (exists (select 1 from public.assessments a where a.id = assessment_id and (public.teaches(a.course_id) or public.is_admin())))
  with check (exists (select 1 from public.assessments a where a.id = assessment_id and (public.teaches(a.course_id) or public.is_admin())));
drop policy if exists "answer key after attempt" on public.assessment_questions;
create policy "answer key after attempt" on public.assessment_questions for select
  using (public.has_attempted(assessment_id));

-- Attempts are written only by submit_assessment().
drop policy if exists "read" on public.assessment_attempts;
create policy "read" on public.assessment_attempts for select
  using (public.can_view_student(student_id)
         or exists (select 1 from public.assessments a where a.id = assessment_id and public.teaches(a.course_id)));

-- Notes: readable with the lesson; written only by the server (service role).
drop policy if exists "read with lesson" on public.lesson_summaries;
create policy "read with lesson" on public.lesson_summaries for select
  using (exists (select 1 from public.lessons l where l.id = lesson_id));

drop policy if exists "own" on public.teacher_generations;
create policy "own" on public.teacher_generations for all
  using (teacher_id = auth.uid() and public.teaches(course_id))
  with check (teacher_id = auth.uid() and public.teaches(course_id));

revoke all on function public.assessment_paper(uuid)           from public, anon;
revoke all on function public.submit_assessment(uuid, jsonb)   from public, anon;
grant execute on function public.assessment_paper(uuid)         to authenticated;
grant execute on function public.submit_assessment(uuid, jsonb) to authenticated;
