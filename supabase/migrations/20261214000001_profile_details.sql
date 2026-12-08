-- Personal details for students and teachers: first and last name, mobile,
-- school, class/grade, syllabus and city. Asked at sign-up and editable on the
-- Profile page.
--
-- Kept in their own table, not in profiles: profiles rows of teachers are
-- readable by everyone (their names show on course pages), but these details
-- are private to the person, admins, and a student's own course teachers.
--
-- Additive and safe to run more than once: nothing is dropped and no data is
-- deleted. Policies are re-created by name.

create table if not exists public.profile_details (
  profile_id  uuid primary key references public.profiles (id) on delete cascade,
  first_name  text check (char_length(first_name) <= 50),
  last_name   text check (char_length(last_name) <= 50),
  mobile      text check (mobile is null or mobile ~ '^\+91[6-9][0-9]{9}$'),
  school_name text check (char_length(school_name) <= 120),
  grade       text check (char_length(grade) <= 40),
  syllabus    text check (syllabus is null or syllabus in ('ibdp', 'igcse', 'a-level', 'other')),
  city        text check (char_length(city) <= 80),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create or replace trigger t_profile_details_touch
  before update on public.profile_details
  for each row execute function public.touch_updated_at();

alter table public.profile_details enable row level security;

drop policy if exists "read own or as staff" on public.profile_details;
create policy "read own or as staff" on public.profile_details for select
  using (profile_id = auth.uid() or public.is_admin() or public.can_view_student(profile_id));

drop policy if exists "insert own" on public.profile_details;
create policy "insert own" on public.profile_details for insert
  with check (profile_id = auth.uid());

drop policy if exists "update own" on public.profile_details;
create policy "update own" on public.profile_details for update
  using (profile_id = auth.uid() or public.is_admin())
  with check (profile_id = auth.uid() or public.is_admin());

-- Copies the sign-up form's details into profile_details. Runs after
-- on_auth_user_created (triggers fire in name order), so the profile exists.
-- Values are cleaned rather than rejected: a bad value must never block sign-up.
create or replace function public.handle_new_user_details()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  meta     jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_mobile text  := nullif(trim(meta->>'mobile'), '');
  v_syl    text  := nullif(trim(meta->>'syllabus'), '');
begin
  insert into public.profile_details (profile_id, first_name, last_name, mobile, school_name, grade, syllabus, city)
  values (
    new.id,
    left(nullif(trim(meta->>'first_name'), ''), 50),
    left(nullif(trim(meta->>'last_name'), ''), 50),
    case when v_mobile ~ '^\+91[6-9][0-9]{9}$' then v_mobile end,
    left(nullif(trim(meta->>'school_name'), ''), 120),
    left(nullif(trim(meta->>'grade'), ''), 40),
    case when v_syl in ('ibdp', 'igcse', 'a-level', 'other') then v_syl end,
    left(nullif(trim(meta->>'city'), ''), 80)
  )
  on conflict (profile_id) do nothing;
  return new;
end $$;

create or replace trigger on_auth_user_details
  after insert on auth.users
  for each row execute function public.handle_new_user_details();

-- Existing accounts: a details row with the name split from full_name, so the
-- Profile page opens pre-filled. Everything else is filled in by the person.
insert into public.profile_details (profile_id, first_name, last_name)
select
  p.id,
  left(nullif(split_part(trim(p.full_name), ' ', 1), ''), 50),
  left(nullif(trim(substr(trim(p.full_name), char_length(split_part(trim(p.full_name), ' ', 1)) + 1)), ''), 50)
from public.profiles p
on conflict (profile_id) do nothing;
