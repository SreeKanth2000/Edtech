-- Parent / guardian mobile number for students, asked at sign-up and on the
-- student's Profile page.
--
-- Additive: one new nullable column. It sits in profile_details, whose
-- existing RLS already limits reading to the student, admins and teachers of
-- the courses the student is enrolled in (can_view_student). Nobody else,
-- including other students, can read it.

alter table public.profile_details
  add column if not exists parent_mobile text
  check (parent_mobile is null or parent_mobile ~ '^\+91[6-9][0-9]{9}$');

-- The sign-up trigger now also copies the parent's number. Same as before
-- otherwise: values are cleaned rather than rejected, so sign-up never fails.
create or replace function public.handle_new_user_details()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  meta     jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_mobile text  := nullif(trim(meta->>'mobile'), '');
  v_parent text  := nullif(trim(meta->>'parent_mobile'), '');
  v_syl    text  := nullif(trim(meta->>'syllabus'), '');
begin
  insert into public.profile_details (profile_id, first_name, last_name, mobile, parent_mobile, school_name, grade, syllabus, city)
  values (
    new.id,
    left(nullif(trim(meta->>'first_name'), ''), 50),
    left(nullif(trim(meta->>'last_name'), ''), 50),
    case when v_mobile ~ '^\+91[6-9][0-9]{9}$' then v_mobile end,
    case when v_parent ~ '^\+91[6-9][0-9]{9}$' then v_parent end,
    left(nullif(trim(meta->>'school_name'), ''), 120),
    left(nullif(trim(meta->>'grade'), ''), 40),
    case when v_syl in ('ibdp', 'igcse', 'a-level', 'other') then v_syl end,
    left(nullif(trim(meta->>'city'), ''), 80)
  )
  on conflict (profile_id) do nothing;
  return new;
end $$;
