-- Marking for assessment attempts.
--   1. On submission, AI reviews every answer (typed and handwritten) and
--      suggests marks and comments. Only the course's teachers see this.
--   2. The teacher confirms or changes the marks and adds comments.
--   3. Nothing reaches the student (marks, comments or answer key) until the
--      teacher publishes the result.
--
-- Additive and safe to run more than once: no table is dropped and no data is
-- deleted. Policies are re-created by name; one existing policy (when students
-- may read the answer key) is tightened to "after results are published".

-- ---------- Handwritten answers (photos / PDFs) ----------
-- Files live in the private "submissions" bucket under the student's own
-- folder ({student_id}/tests/...); its policies already let the student upload
-- there and the student, their course teachers and admins read.
create table if not exists public.assessment_attempt_files (
  id           uuid primary key default gen_random_uuid(),
  attempt_id   uuid not null references public.assessment_attempts (id) on delete cascade,
  storage_path text not null unique,
  file_name    text not null,
  content_type text not null,
  size_bytes   bigint not null check (size_bytes > 0),
  created_at   timestamptz not null default now()
);
create index if not exists assessment_attempt_files_attempt_idx on public.assessment_attempt_files (attempt_id);

-- ---------- AI review: teachers only, never students ----------
create table if not exists public.attempt_ai_reviews (
  attempt_id uuid primary key references public.assessment_attempts (id) on delete cascade,
  status     text not null default 'pending' check (status in ('pending', 'running', 'done', 'failed', 'skipped')),
  marks      jsonb not null default '{}',   -- { question_id: { "marks": n, "comment": "…" } }
  summary    text,                          -- suggested overall comment
  error      text,                          -- why the review failed or was skipped
  updated_at timestamptz not null default now()
);

-- ---------- Teacher's marks: students see them only once published ----------
create table if not exists public.attempt_grades (
  attempt_id      uuid primary key references public.assessment_attempts (id) on delete cascade,
  question_marks  jsonb not null default '{}',   -- { question_id: { "marks": n, "comment": "…" } }
  final_score     numeric(6,2) not null,
  final_max       numeric(6,2) not null,
  teacher_comment text,
  graded_by       uuid references public.profiles (id) on delete set null,
  graded_at       timestamptz not null default now(),
  published_at    timestamptz                  -- null: the student can't see it yet
);

-- Is the current student's result for this assessment published?
create or replace function public.results_published(p_assessment uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.assessment_attempts t
    join public.attempt_grades g on g.attempt_id = t.id
    where t.assessment_id = p_assessment and t.student_id = auth.uid() and g.published_at is not null
  )
$$;

-- ---------- RLS ----------
alter table public.assessment_attempt_files enable row level security;
alter table public.attempt_ai_reviews       enable row level security;
alter table public.attempt_grades           enable row level security;

drop policy if exists "read with attempt" on public.assessment_attempt_files;
create policy "read with attempt" on public.assessment_attempt_files for select
  using (exists (
    select 1 from public.assessment_attempts t
    join public.assessments a on a.id = t.assessment_id
    where t.id = attempt_id
      and (t.student_id = auth.uid() or public.teaches(a.course_id) or public.is_admin())
  ));

-- Only the student, on their own attempt before it is marked, for files in their folder.
drop policy if exists "student adds own" on public.assessment_attempt_files;
create policy "student adds own" on public.assessment_attempt_files for insert
  with check (
    split_part(storage_path, '/', 1) = auth.uid()::text
    and exists (select 1 from public.assessment_attempts t where t.id = attempt_id and t.student_id = auth.uid())
    and not exists (select 1 from public.attempt_grades g where g.attempt_id = assessment_attempt_files.attempt_id)
  );

-- AI reviews: the course's teachers and admins read; only the server writes.
drop policy if exists "staff read" on public.attempt_ai_reviews;
create policy "staff read" on public.attempt_ai_reviews for select
  using (exists (
    select 1 from public.assessment_attempts t
    join public.assessments a on a.id = t.assessment_id
    where t.id = attempt_id and (public.teaches(a.course_id) or public.is_admin())
  ));

-- Grades: staff always; the student only once published. Written by grade_attempt().
drop policy if exists "staff or published" on public.attempt_grades;
create policy "staff or published" on public.attempt_grades for select
  using (exists (
    select 1 from public.assessment_attempts t
    join public.assessments a on a.id = t.assessment_id
    where t.id = attempt_grades.attempt_id
      and (public.teaches(a.course_id) or public.is_admin()
           or (t.student_id = auth.uid() and attempt_grades.published_at is not null))
  ));

-- The answer key (answers and explanations) reaches a student only once their
-- result is published (previously: as soon as they had submitted).
drop policy if exists "answer key after attempt" on public.assessment_questions;
create policy "answer key after attempt" on public.assessment_questions for select
  using (public.results_published(assessment_id));

-- ---------- Teacher marking ----------
-- Saves marks for one attempt, and publishes them when p_publish is true.
-- Only the course's teachers (or an admin); each question's marks must be
-- between 0 and its maximum. Can be run again to change marks.
create or replace function public.grade_attempt(p_attempt uuid, p_marks jsonb, p_comment text, p_publish boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_course     uuid;
  v_assessment uuid;
  v_total      numeric := 0;
  v_max        numeric := 0;
  v_clean      jsonb := '{}'::jsonb;
  v_m          numeric;
  v_c          text;
  q            record;
begin
  select a.course_id, t.assessment_id into v_course, v_assessment
  from public.assessment_attempts t
  join public.assessments a on a.id = t.assessment_id
  where t.id = p_attempt;
  if v_course is null then
    raise exception 'Attempt not found';
  end if;
  if not (public.teaches(v_course) or public.is_admin()) then
    raise exception 'Only this course''s teachers can mark this attempt';
  end if;

  for q in select id, marks from public.assessment_questions where assessment_id = v_assessment loop
    v_m := coalesce((p_marks -> q.id::text ->> 'marks')::numeric, 0);
    if v_m < 0 or v_m > q.marks then
      raise exception 'Marks for each question must be between 0 and its maximum (%)', q.marks;
    end if;
    v_c := left(nullif(trim(p_marks -> q.id::text ->> 'comment'), ''), 1000);
    v_clean := v_clean || jsonb_build_object(q.id::text, jsonb_build_object('marks', v_m, 'comment', v_c));
    v_total := v_total + v_m;
    v_max   := v_max + q.marks;
  end loop;

  insert into public.attempt_grades as g (attempt_id, question_marks, final_score, final_max, teacher_comment, graded_by, graded_at, published_at)
  values (p_attempt, v_clean, v_total, v_max, left(nullif(trim(p_comment), ''), 2000), auth.uid(), now(),
          case when p_publish then now() end)
  on conflict (attempt_id) do update
  set question_marks  = excluded.question_marks,
      final_score     = excluded.final_score,
      final_max       = excluded.final_max,
      teacher_comment = excluded.teacher_comment,
      graded_by       = excluded.graded_by,
      graded_at       = excluded.graded_at,
      published_at    = case when p_publish then coalesce(g.published_at, now()) else g.published_at end;
end $$;

-- Publishes every marked (but unpublished) attempt of an assessment.
-- Returns how many results were published.
create or replace function public.publish_assessment_results(p_assessment uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_course uuid;
  v_count  integer;
begin
  select course_id into v_course from public.assessments where id = p_assessment;
  if v_course is null or not (public.teaches(v_course) or public.is_admin()) then
    raise exception 'Only this course''s teachers can publish results';
  end if;
  update public.attempt_grades g
  set published_at = now()
  from public.assessment_attempts t
  where t.id = g.attempt_id and t.assessment_id = p_assessment and g.published_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- Claims an attempt for AI review so two requests don't review it at once.
-- True when the caller should run the review now. Server only.
create or replace function public.claim_ai_review(p_attempt uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_claimed uuid;
begin
  insert into public.attempt_ai_reviews (attempt_id) values (p_attempt) on conflict (attempt_id) do nothing;
  update public.attempt_ai_reviews
  set status = 'running', error = null, updated_at = now()
  where attempt_id = p_attempt
    and (status in ('pending', 'failed', 'skipped')
         or (status = 'running' and updated_at < now() - interval '3 minutes'))
  returning attempt_id into v_claimed;
  return v_claimed is not null;
end $$;

revoke all on function public.grade_attempt(uuid, jsonb, text, boolean)    from public, anon;
revoke all on function public.publish_assessment_results(uuid)              from public, anon;
revoke all on function public.results_published(uuid)                       from public, anon;
revoke all on function public.claim_ai_review(uuid)                         from public, anon, authenticated;
grant execute on function public.grade_attempt(uuid, jsonb, text, boolean)  to authenticated;
grant execute on function public.publish_assessment_results(uuid)           to authenticated;
grant execute on function public.results_published(uuid)                    to authenticated;
grant execute on function public.claim_ai_review(uuid)                      to service_role;
