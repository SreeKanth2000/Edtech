-- "Ask the library": full-text search over resource_chunks for teachers, and
-- a log of questions that enforces a per-teacher daily limit.
--
-- Additive and safe to run more than once: it only creates what is missing
-- and never drops a table or deletes data. Policies are re-created by name.

-- ---------- Full-text search ----------
alter table public.resource_chunks
  add column if not exists fts tsvector generated always as (to_tsvector('english', content)) stored;
create index if not exists resource_chunks_fts_idx on public.resource_chunks using gin (fts);

-- Best-matching chunks from ready resources, optionally filtered by subject
-- and grade. Words are OR-ed so a long question still finds passages that
-- match only some of its words; chunks matching more words rank higher.
-- Teachers (and admins) only: everyone else gets an error.
create or replace function public.search_library(
  p_query   text,
  p_subject text default null,
  p_grade   text default null,
  p_limit   integer default 8
)
returns table (
  chunk_id    uuid,
  resource_id uuid,
  title       text,
  subject     text,
  grade       text,
  kind        text,
  page_number integer,
  content     text,
  rank        real
)
language plpgsql stable security definer set search_path = public as $$
declare
  q tsquery;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('teacher', 'admin')) then
    raise exception 'Only teachers can search the library';
  end if;

  q := plainto_tsquery('english', coalesce(p_query, ''));
  if q is null or numnode(q) = 0 then
    return;
  end if;
  q := replace(q::text, ' & ', ' | ')::tsquery;

  return query
    select c.id, r.id, r.title, r.subject, r.grade, r.kind, c.page_number, c.content, ts_rank_cd(c.fts, q)
    from public.resource_chunks c
    join public.resources r on r.id = c.resource_id
    where r.status = 'ready'
      and c.fts @@ q
      and (p_subject is null or r.subject = p_subject)
      and (p_grade is null or r.grade = p_grade)
    order by 9 desc, r.title, c.page_number, c.chunk_index
    limit least(greatest(coalesce(p_limit, 8), 1), 20);
end $$;

revoke all on function public.search_library(text, text, text, integer) from public, anon;
grant execute on function public.search_library(text, text, text, integer) to authenticated;

-- ---------- Questions asked (and the daily limit) ----------
create table if not exists public.library_questions (
  id         uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  question   text not null,
  subject    text,
  grade      text,
  answer     jsonb,              -- the answer and its references, once generated
  created_at timestamptz not null default now()
);
create index if not exists library_questions_teacher_idx on public.library_questions (teacher_id, created_at desc);

alter table public.library_questions enable row level security;

-- Teachers read their own questions; admins read all. Rows are written only
-- by the server (service role) through claim_library_question().
drop policy if exists "own read" on public.library_questions;
create policy "own read" on public.library_questions for select using (teacher_id = auth.uid());
drop policy if exists "admin read" on public.library_questions;
create policy "admin read" on public.library_questions for select using (public.is_admin());

-- Records a question if the teacher is under today's limit (India time) and
-- returns its id, or a null id when the limit is reached. A per-teacher lock
-- stops parallel requests from slipping past the limit. Server only.
create or replace function public.claim_library_question(
  p_teacher  uuid,
  p_question text,
  p_subject  text,
  p_grade    text,
  p_limit    integer
)
returns table (question_id uuid, used_today integer)
language plpgsql security definer set search_path = public as $$
declare
  v_used integer;
  v_id   uuid;
begin
  perform pg_advisory_xact_lock(hashtext('library_questions:' || p_teacher::text));
  select count(*) into v_used
  from public.library_questions lq
  where lq.teacher_id = p_teacher
    and lq.created_at >= (date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata');

  if v_used >= p_limit then
    return query select null::uuid, v_used;
    return;
  end if;

  insert into public.library_questions (teacher_id, question, subject, grade)
  values (p_teacher, p_question, p_subject, p_grade)
  returning library_questions.id into v_id;
  return query select v_id, v_used + 1;
end $$;

revoke all on function public.claim_library_question(uuid, text, text, text, integer) from public, anon, authenticated;
grant execute on function public.claim_library_question(uuid, text, text, text, integer) to service_role;
