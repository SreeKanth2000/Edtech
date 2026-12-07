-- AI teaching tools: generated assessments, batches, lesson summaries,
-- teacher generators (lesson plans, slides, worksheets, flashcards) and an
-- AI usage log for the monthly spend cap. Separate from the lesson quizzes.

-- An earlier run of this file could stop after creating the batch objects;
-- clear those leftovers (new and empty) so the file can be run again.
drop function if exists public.in_batch(uuid);
drop table if exists public.batch_members;
drop table if exists public.batches;

-- ---------- Batches: groups of enrolled students within a course ----------
create table public.batches (
  id         uuid primary key default gen_random_uuid(),
  course_id  uuid not null references public.courses (id) on delete cascade,
  name       text not null,
  created_at timestamptz not null default now(),
  unique (course_id, name)
);

create table public.batch_members (
  batch_id   uuid not null references public.batches (id) on delete cascade,
  student_id uuid not null references public.students (profile_id) on delete cascade,
  primary key (batch_id, student_id)
);

create or replace function public.in_batch(p_batch uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.batch_members where batch_id = p_batch and student_id = auth.uid())
$$;

-- ---------- Assessments ----------
create type public.assessment_kind   as enum ('quiz', 'test');
create type public.assessment_status as enum ('draft', 'published');
create type public.assessment_question_type     as enum ('mcq', 'true_false', 'short_answer');
create type public.question_level    as enum ('easy', 'medium', 'hard');

create table public.assessments (
  id           uuid primary key default gen_random_uuid(),
  course_id    uuid not null references public.courses (id) on delete cascade,
  chapter_id   uuid not null references public.chapters (id) on delete cascade,
  batch_id     uuid references public.batches (id) on delete set null,  -- null: every enrolled student
  kind         public.assessment_kind not null,
  title        text not null,
  status       public.assessment_status not null default 'draft',
  lesson_ids   uuid[] not null default '{}',   -- the lessons questions were drawn from
  settings     jsonb not null default '{}',    -- count, types and difficulty mix asked for
  created_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  published_at timestamptz
);
create index on public.assessments (course_id, chapter_id);

create table public.assessment_questions (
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
create index on public.assessment_questions (assessment_id, position);

create table public.assessment_attempts (
  id            uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments (id) on delete cascade,
  student_id    uuid not null references public.students (profile_id) on delete cascade,
  answers       jsonb not null,           -- { question_id: option id or text }
  score         numeric(6,2) not null,    -- auto-marked questions only
  max_score     numeric(6,2) not null,
  submitted_at  timestamptz not null default now(),
  unique (assessment_id, student_id)
);

-- Can the current student take this assessment?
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

-- ---------- Lesson summaries (cached; regenerated when the lesson text changes) ----------
create table public.lesson_summaries (
  lesson_id    uuid primary key references public.lessons (id) on delete cascade,
  summary      text not null,
  source_hash  text not null,
  generated_at timestamptz not null default now()
);

-- ---------- Teacher generators ----------
create type public.generation_kind as enum ('lesson_plan', 'slides', 'worksheet', 'flashcards');

create table public.teacher_generations (
  id         uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  course_id  uuid not null references public.courses (id) on delete cascade,
  lesson_id  uuid references public.lessons (id) on delete set null,
  kind       public.generation_kind not null,
  input      jsonb not null default '{}',
  output     jsonb not null,
  created_at timestamptz not null default now()
);
create index on public.teacher_generations (teacher_id, created_at desc);

-- ---------- AI usage (for the monthly spend cap) ----------
create table public.ai_usage (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid references public.profiles (id) on delete set null,
  feature       text not null,
  input_tokens  integer not null,
  output_tokens integer not null,
  cost_inr      numeric(10,4) not null,
  created_at    timestamptz not null default now()
);
create index on public.ai_usage (created_at);

-- Rupees spent on AI this calendar month (all users). Any signed-in user may
-- ask, so the server can enforce the cap before each call.
create or replace function public.ai_spend_this_month()
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(sum(cost_inr), 0) from public.ai_usage where created_at >= date_trunc('month', now())
$$;

-- ---------- RLS ----------
alter table public.batches              enable row level security;
alter table public.batch_members        enable row level security;
alter table public.assessments          enable row level security;
alter table public.assessment_questions enable row level security;
alter table public.assessment_attempts  enable row level security;
alter table public.lesson_summaries     enable row level security;
alter table public.teacher_generations  enable row level security;
alter table public.ai_usage             enable row level security;

create policy "staff manage" on public.batches for all
  using (public.teaches(course_id) or public.is_admin())
  with check (public.teaches(course_id) or public.is_admin());
create policy "members read" on public.batches for select using (public.in_batch(id));

create policy "staff manage" on public.batch_members for all
  using (exists (select 1 from public.batches b where b.id = batch_id and (public.teaches(b.course_id) or public.is_admin())))
  with check (exists (select 1 from public.batches b where b.id = batch_id and (public.teaches(b.course_id) or public.is_admin())));
create policy "own membership" on public.batch_members for select using (student_id = auth.uid());

create policy "staff manage" on public.assessments for all
  using (public.teaches(course_id) or public.is_admin())
  with check (public.teaches(course_id) or public.is_admin());
create policy "students read available" on public.assessments for select
  using (public.can_take_assessment(id) or public.has_attempted(id));

-- Students read questions (with answers and explanations) only after submitting.
create policy "staff manage" on public.assessment_questions for all
  using (exists (select 1 from public.assessments a where a.id = assessment_id and (public.teaches(a.course_id) or public.is_admin())))
  with check (exists (select 1 from public.assessments a where a.id = assessment_id and (public.teaches(a.course_id) or public.is_admin())));
create policy "answer key after attempt" on public.assessment_questions for select
  using (public.has_attempted(assessment_id));

-- Attempts are written only by submit_assessment().
create policy "read" on public.assessment_attempts for select
  using (public.can_view_student(student_id)
         or exists (select 1 from public.assessments a where a.id = assessment_id and public.teaches(a.course_id)));

-- Summaries: readable with the lesson; written only by the server (service role).
create policy "read with lesson" on public.lesson_summaries for select
  using (exists (select 1 from public.lessons l where l.id = lesson_id));

create policy "own" on public.teacher_generations for all
  using (teacher_id = auth.uid() and public.teaches(course_id))
  with check (teacher_id = auth.uid() and public.teaches(course_id));

-- Usage rows are written only by the server (service role).
create policy "admin reads" on public.ai_usage for select using (public.is_admin());

revoke all on function public.assessment_paper(uuid)           from public, anon;
revoke all on function public.submit_assessment(uuid, jsonb)   from public, anon;
revoke all on function public.ai_spend_this_month()            from public, anon;
grant execute on function public.assessment_paper(uuid)         to authenticated;
grant execute on function public.submit_assessment(uuid, jsonb) to authenticated;
grant execute on function public.ai_spend_this_month()          to authenticated;
