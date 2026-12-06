-- Emails live in auth.users only. Teacher profiles are publicly readable, so
-- emails are not copied into profiles; staff read them through user_emails().

-- Emails for the given users, limited to those the caller may see:
-- themselves, everyone (admin), or students in the caller's courses (teacher).
create or replace function public.user_emails(ids uuid[])
returns table (id uuid, email text)
language sql stable security definer set search_path = public, auth as $$
  select u.id, u.email::text
  from auth.users u
  where u.id = any(ids) and public.can_view_student(u.id)
$$;

-- Admin only: make the user with this email a teacher. Returns their name.
create or replace function public.promote_to_teacher(p_email text)
returns text
language plpgsql security definer set search_path = public, auth as $$
declare
  uid uuid;
  name text;
begin
  if not public.is_admin() then
    raise exception 'Only an admin can promote users';
  end if;
  select u.id into uid from auth.users u where lower(u.email) = lower(trim(p_email));
  if uid is null then
    raise exception 'No user with that email';
  end if;
  update public.profiles set role = 'teacher' where id = uid returning full_name into name;
  return name;
end $$;

-- Every teacher needs a teachers row before course_teachers can reference them.
create or replace function public.ensure_teacher_row()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.role = 'teacher' then
    insert into public.teachers (profile_id) values (new.id) on conflict do nothing;
  end if;
  return new;
end $$;

create trigger t_profiles_ensure_teacher
  after insert or update of role on public.profiles
  for each row execute function public.ensure_teacher_row();

insert into public.teachers (profile_id)
select id from public.profiles where role = 'teacher'
on conflict do nothing;

revoke all on function public.user_emails(uuid[]) from public, anon;
revoke all on function public.promote_to_teacher(text) from public, anon;
grant execute on function public.user_emails(uuid[]) to authenticated;
grant execute on function public.promote_to_teacher(text) to authenticated;
