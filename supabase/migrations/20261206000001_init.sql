-- =====================================================================
-- K-12 Academy — initial schema (MVP)
-- Roles: student, teacher, admin. No parent accounts: parental consent
-- (DPDP Act) is recorded in parental_consents without a parent login.
-- Money is stored in paise (integer) to avoid rounding errors.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Types ----------
create type public.app_role       as enum ('student', 'teacher', 'admin');
create type public.school_board   as enum ('CBSE', 'ICSE', 'STATE', 'OTHER');
create type public.consent_state  as enum ('pending', 'verified');
create type public.course_status  as enum ('draft', 'review', 'published', 'archived');
create type public.lesson_kind    as enum ('video', 'notes', 'quiz', 'assignment');
create type public.enrol_source   as enum ('purchase', 'admin', 'coupon', 'free');
create type public.doubt_status   as enum ('open', 'answered', 'closed');
create type public.order_status   as enum ('created', 'paid', 'failed', 'refunded');

-- ---------- Helpers ----------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------- People ----------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  role        public.app_role not null default 'student',
  full_name   text not null default '',
  phone       text,
  avatar_url  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.students (
  profile_id     uuid primary key references public.profiles (id) on delete cascade,
  class_level    smallint check (class_level between 1 and 12),
  board          public.school_board,
  school_name    text,
  date_of_birth  date,
  consent_status public.consent_state not null default 'pending',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- One row per consent attempt. Written only by the server (service role).
create table public.parental_consents (
  id             uuid primary key default gen_random_uuid(),
  student_id     uuid not null references public.students (profile_id) on delete cascade,
  parent_name    text not null,
  parent_phone   text not null,
  relation       text not null,
  otp_hash       text,
  otp_expires_at timestamptz,
  attempts       smallint not null default 0,
  verified_at    timestamptz,
  ip_address     text,
  user_agent     text,
  created_at     timestamptz not null default now()
);
create index on public.parental_consents (student_id, created_at desc);

create table public.teachers (
  profile_id    uuid primary key references public.profiles (id) on delete cascade,
  subjects      text[] not null default '{}',
  bio           text,
  qualification text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- ---------- Role helpers (security definer so policies can call them) ----------
create or replace function public.app_role_of_user()
returns public.app_role language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid()
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'admin' from public.profiles where id = auth.uid()), false)
$$;

-- ---------- Catalogue ----------
create table public.courses (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title         text not null,
  summary       text not null default '',
  description   text not null default '',
  class_level   smallint not null check (class_level between 1 and 12),
  subject       text not null,
  board         public.school_board not null,
  price_paise   integer not null default 0 check (price_paise >= 0), -- GST inclusive
  access_days   integer not null default 365 check (access_days > 0),
  status        public.course_status not null default 'draft',
  thumbnail_url text,
  created_by    uuid references public.profiles (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index on public.courses (status, class_level, subject);

create table public.course_teachers (
  course_id  uuid not null references public.courses (id) on delete cascade,
  teacher_id uuid not null references public.teachers (profile_id) on delete cascade,
  primary key (course_id, teacher_id)
);

create table public.chapters (
  id         uuid primary key default gen_random_uuid(),
  course_id  uuid not null references public.courses (id) on delete cascade,
  title      text not null,
  position   integer not null default 0,
  created_at timestamptz not null default now()
);
create index on public.chapters (course_id, position);

create table public.lessons (
  id                uuid primary key default gen_random_uuid(),
  chapter_id        uuid not null references public.chapters (id) on delete cascade,
  course_id         uuid not null references public.courses (id) on delete cascade, -- denormalised for RLS
  title             text not null,
  kind              public.lesson_kind not null,
  video_playback_id text,          -- Mux playback id
  notes_path        text,          -- storage path in the "notes" bucket
  body              text,          -- rich text / markdown
  duration_sec      integer,
  is_free_preview   boolean not null default false,
  position          integer not null default 0,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index on public.lessons (chapter_id, position);
create index on public.lessons (course_id);

-- ---------- Enrolment & progress ----------
create table public.enrolments (
  id         uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (profile_id) on delete cascade,
  course_id  uuid not null references public.courses (id) on delete cascade,
  source     public.enrol_source not null,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  unique (student_id, course_id)
);

create or replace function public.is_enrolled(p_course uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.enrolments
    where student_id = auth.uid() and course_id = p_course
      and (expires_at is null or expires_at > now())
  )
$$;

create or replace function public.teaches(p_course uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.course_teachers
    where teacher_id = auth.uid() and course_id = p_course
  )
$$;

-- Can the current user see this student's work? (self, their teacher, admin)
create or replace function public.can_view_student(p_student uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_student = auth.uid()
      or public.is_admin()
      or exists (
        select 1 from public.enrolments e
        join public.course_teachers ct on ct.course_id = e.course_id
        where e.student_id = p_student and ct.teacher_id = auth.uid()
      )
$$;

create table public.lesson_progress (
  student_id        uuid not null references public.students (profile_id) on delete cascade,
  lesson_id         uuid not null references public.lessons (id) on delete cascade,
  completed         boolean not null default false,
  last_position_sec integer not null default 0,
  updated_at        timestamptz not null default now(),
  primary key (student_id, lesson_id)
);

-- ---------- Assessment ----------
create table public.quizzes (
  id           uuid primary key default gen_random_uuid(),
  lesson_id    uuid not null unique references public.lessons (id) on delete cascade,
  pass_percent smallint not null default 40 check (pass_percent between 0 and 100)
);

create table public.questions (
  id          uuid primary key default gen_random_uuid(),
  quiz_id     uuid not null references public.quizzes (id) on delete cascade,
  prompt      text not null,
  explanation text,
  marks       smallint not null default 1 check (marks > 0),
  position    integer not null default 0
);

-- is_correct must never reach a student before grading, so options are
-- staff-only; students get questions through get_quiz() below.
create table public.options (
  id          uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions (id) on delete cascade,
  label       text not null,
  is_correct  boolean not null default false,
  position    integer not null default 0
);

create table public.quiz_attempts (
  id           uuid primary key default gen_random_uuid(),
  quiz_id      uuid not null references public.quizzes (id) on delete cascade,
  student_id   uuid not null references public.students (profile_id) on delete cascade,
  answers      jsonb not null,          -- { question_id: option_id }
  score        numeric(6,2) not null,
  max_score    numeric(6,2) not null,
  submitted_at timestamptz not null default now()
);
create index on public.quiz_attempts (student_id, quiz_id);

create table public.assignments (
  id           uuid primary key default gen_random_uuid(),
  lesson_id    uuid not null unique references public.lessons (id) on delete cascade,
  instructions text not null,
  max_marks    smallint not null default 10 check (max_marks > 0),
  due_at       timestamptz
);

create table public.submissions (
  id            uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments (id) on delete cascade,
  student_id    uuid not null references public.students (profile_id) on delete cascade,
  file_path     text not null,          -- storage path in "submissions"
  marks         numeric(6,2),
  feedback      text,
  graded_by     uuid references public.profiles (id),
  graded_at     timestamptz,
  submitted_at  timestamptz not null default now(),
  unique (assignment_id, student_id)
);

-- ---------- Doubts ----------
create table public.doubts (
  id         uuid primary key default gen_random_uuid(),
  lesson_id  uuid not null references public.lessons (id) on delete cascade,
  course_id  uuid not null references public.courses (id) on delete cascade,
  student_id uuid not null references public.students (profile_id) on delete cascade,
  question   text not null,
  image_path text,
  status     public.doubt_status not null default 'open',
  created_at timestamptz not null default now()
);
create index on public.doubts (course_id, status, created_at);

create table public.doubt_replies (
  id         uuid primary key default gen_random_uuid(),
  doubt_id   uuid not null references public.doubts (id) on delete cascade,
  author_id  uuid not null references public.profiles (id) on delete cascade,
  body       text not null,
  created_at timestamptz not null default now()
);

-- ---------- Commerce ----------
create table public.coupons (
  id            uuid primary key default gen_random_uuid(),
  code          text not null unique check (code = upper(code)),
  percent_off   smallint check (percent_off between 1 and 100),
  amount_off_paise integer check (amount_off_paise > 0),
  valid_until   timestamptz,
  max_uses      integer,
  used_count    integer not null default 0,
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  check ((percent_off is null) <> (amount_off_paise is null))
);

create table public.orders (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references public.profiles (id),
  course_id         uuid not null references public.courses (id),
  amount_paise      integer not null check (amount_paise >= 0), -- GST inclusive
  gst_paise         integer not null default 0,
  coupon_id         uuid references public.coupons (id),
  status            public.order_status not null default 'created',
  razorpay_order_id text unique,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index on public.orders (user_id, created_at desc);

create sequence public.invoice_seq;

create table public.payments (
  id                  uuid primary key default gen_random_uuid(),
  order_id            uuid not null references public.orders (id),
  razorpay_payment_id text not null unique,
  razorpay_signature  text not null,
  invoice_no          text not null unique
                      default ('INV-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.invoice_seq')::text, 6, '0')),
  paid_at             timestamptz not null default now()
);

-- ---------- updated_at triggers ----------
create trigger t_profiles_touch  before update on public.profiles  for each row execute function public.touch_updated_at();
create trigger t_students_touch  before update on public.students  for each row execute function public.touch_updated_at();
create trigger t_teachers_touch  before update on public.teachers  for each row execute function public.touch_updated_at();
create trigger t_courses_touch   before update on public.courses   for each row execute function public.touch_updated_at();
create trigger t_lessons_touch   before update on public.lessons   for each row execute function public.touch_updated_at();
create trigger t_orders_touch    before update on public.orders    for each row execute function public.touch_updated_at();

-- ---------- New user -> profile + student ----------
-- Everyone who signs up is a student. Teachers and admins are promoted
-- by an admin (or seeded with the service role).
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.profiles (id, full_name, phone)
  values (new.id, coalesce(meta->>'full_name', ''), new.phone);

  insert into public.students (profile_id, class_level, board)
  values (
    new.id,
    nullif(meta->>'class_level', '')::smallint,
    nullif(meta->>'board', '')::public.school_board
  );
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Users may edit their own profile but never their own role.
create or replace function public.guard_role_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role
     and auth.uid() is not null          -- service role / SQL editor may change roles
     and not public.is_admin() then
    raise exception 'Only an admin can change roles';
  end if;
  return new;
end $$;

create trigger t_profiles_guard_role
  before update on public.profiles
  for each row execute function public.guard_role_change();

-- Students may not mark their own consent as verified.
create or replace function public.guard_consent_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.consent_status is distinct from old.consent_status
     and auth.uid() is not null
     and not public.is_admin() then
    raise exception 'Consent status is set by the server only';
  end if;
  return new;
end $$;

create trigger t_students_guard_consent
  before update on public.students
  for each row execute function public.guard_consent_change();

-- ---------- Quiz for students (no answers) ----------
create or replace function public.get_quiz(p_quiz uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_course uuid;
  v_free   boolean;
begin
  select l.course_id, l.is_free_preview into v_course, v_free
  from public.quizzes q join public.lessons l on l.id = q.lesson_id
  where q.id = p_quiz;

  if v_course is null then return null; end if;
  if not (v_free or public.is_enrolled(v_course) or public.teaches(v_course) or public.is_admin()) then
    raise exception 'Not enrolled';
  end if;

  return (
    select jsonb_agg(jsonb_build_object(
      'id', qu.id, 'prompt', qu.prompt, 'marks', qu.marks,
      'options', (
        select jsonb_agg(jsonb_build_object('id', o.id, 'label', o.label) order by o.position)
        from public.options o where o.question_id = qu.id
      )
    ) order by qu.position)
    from public.questions qu where qu.quiz_id = p_quiz
  );
end $$;

-- ---------- Public syllabus (titles only, no lesson content) ----------
create or replace function public.course_syllabus(p_course uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', ch.id, 'title', ch.title,
    'lessons', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', l.id, 'title', l.title, 'kind', l.kind,
        'duration_sec', l.duration_sec, 'is_free_preview', l.is_free_preview
      ) order by l.position)
      from public.lessons l where l.chapter_id = ch.id), '[]'::jsonb)
  ) order by ch.position), '[]'::jsonb)
  from public.chapters ch
  join public.courses c on c.id = ch.course_id
  where ch.course_id = p_course
    and (c.status = 'published' or public.teaches(c.id) or public.is_admin())
$$;

-- =====================================================================
-- Row Level Security
-- =====================================================================
alter table public.profiles          enable row level security;
alter table public.students          enable row level security;
alter table public.parental_consents enable row level security;
alter table public.teachers          enable row level security;
alter table public.courses           enable row level security;
alter table public.course_teachers   enable row level security;
alter table public.chapters          enable row level security;
alter table public.lessons           enable row level security;
alter table public.enrolments        enable row level security;
alter table public.lesson_progress   enable row level security;
alter table public.quizzes           enable row level security;
alter table public.questions         enable row level security;
alter table public.options           enable row level security;
alter table public.quiz_attempts     enable row level security;
alter table public.assignments       enable row level security;
alter table public.submissions       enable row level security;
alter table public.doubts            enable row level security;
alter table public.doubt_replies     enable row level security;
alter table public.coupons           enable row level security;
alter table public.orders            enable row level security;
alter table public.payments          enable row level security;

-- Profiles
create policy "read own or as staff" on public.profiles for select
  using (id = auth.uid() or public.is_admin() or public.can_view_student(id)
         or role = 'teacher');                       -- teacher names show on course pages
create policy "update own" on public.profiles for update
  using (id = auth.uid() or public.is_admin());

-- Students
create policy "read own or as staff" on public.students for select
  using (public.can_view_student(profile_id));
create policy "update own" on public.students for update
  using (profile_id = auth.uid() or public.is_admin());

-- Parental consents: no client policies -> server (service role) only.

-- Teachers (public bios)
create policy "anyone reads teachers" on public.teachers for select using (true);
create policy "teacher edits own" on public.teachers for update
  using (profile_id = auth.uid() or public.is_admin());
create policy "admin inserts teachers" on public.teachers for insert
  with check (public.is_admin());

-- Courses: published are public; drafts visible to assigned teachers and admin
create policy "read published or own" on public.courses for select
  using (status = 'published' or public.teaches(id) or public.is_admin());
create policy "admin creates" on public.courses for insert with check (public.is_admin());
create policy "teacher or admin edits" on public.courses for update
  using (public.teaches(id) or public.is_admin());
create policy "admin deletes" on public.courses for delete using (public.is_admin());

create policy "read assignments" on public.course_teachers for select using (true);
create policy "admin manages" on public.course_teachers for all
  using (public.is_admin()) with check (public.is_admin());

-- Chapters (syllabus is public for published courses)
create policy "read with course" on public.chapters for select
  using (exists (select 1 from public.courses c where c.id = course_id
                 and (c.status = 'published' or public.teaches(c.id) or public.is_admin())));
create policy "staff writes" on public.chapters for all
  using (public.teaches(course_id) or public.is_admin())
  with check (public.teaches(course_id) or public.is_admin());

-- Lessons: full rows only for entitled users (enrolled, free preview of a
-- published course, assigned teacher, admin). The public syllabus (titles
-- only) comes from course_syllabus() below.
create policy "read if entitled" on public.lessons for select
  using (public.is_enrolled(course_id) or public.teaches(course_id) or public.is_admin()
         or (is_free_preview and exists (select 1 from public.courses c
                                         where c.id = course_id and c.status = 'published')));
create policy "staff writes" on public.lessons for all
  using (public.teaches(course_id) or public.is_admin())
  with check (public.teaches(course_id) or public.is_admin());

-- Enrolments: read own / staff; writes only by the server (payments)
create policy "read" on public.enrolments for select
  using (student_id = auth.uid() or public.teaches(course_id) or public.is_admin());

-- Progress
create policy "read" on public.lesson_progress for select
  using (public.can_view_student(student_id));
create policy "student writes own" on public.lesson_progress for insert
  with check (student_id = auth.uid());
create policy "student updates own" on public.lesson_progress for update
  using (student_id = auth.uid());

-- Quizzes / questions: staff manage; students use get_quiz()
create policy "staff reads quizzes" on public.quizzes for select
  using (exists (select 1 from public.lessons l where l.id = lesson_id
                 and (public.teaches(l.course_id) or public.is_admin() or public.is_enrolled(l.course_id))));
create policy "staff writes quizzes" on public.quizzes for all
  using (exists (select 1 from public.lessons l where l.id = lesson_id and (public.teaches(l.course_id) or public.is_admin())))
  with check (exists (select 1 from public.lessons l where l.id = lesson_id and (public.teaches(l.course_id) or public.is_admin())));

create policy "staff manages questions" on public.questions for all
  using (exists (select 1 from public.quizzes q join public.lessons l on l.id = q.lesson_id
                 where q.id = quiz_id and (public.teaches(l.course_id) or public.is_admin())))
  with check (exists (select 1 from public.quizzes q join public.lessons l on l.id = q.lesson_id
                 where q.id = quiz_id and (public.teaches(l.course_id) or public.is_admin())));

create policy "staff manages options" on public.options for all
  using (exists (select 1 from public.questions qu join public.quizzes q on q.id = qu.quiz_id
                 join public.lessons l on l.id = q.lesson_id
                 where qu.id = question_id and (public.teaches(l.course_id) or public.is_admin())))
  with check (exists (select 1 from public.questions qu join public.quizzes q on q.id = qu.quiz_id
                 join public.lessons l on l.id = q.lesson_id
                 where qu.id = question_id and (public.teaches(l.course_id) or public.is_admin())));

-- Attempts are graded and written by the server; readable by owner and staff
create policy "read" on public.quiz_attempts for select
  using (public.can_view_student(student_id));

-- Assignments
create policy "read" on public.assignments for select
  using (exists (select 1 from public.lessons l where l.id = lesson_id
                 and (public.is_enrolled(l.course_id) or public.teaches(l.course_id) or public.is_admin())));
create policy "staff writes" on public.assignments for all
  using (exists (select 1 from public.lessons l where l.id = lesson_id and (public.teaches(l.course_id) or public.is_admin())))
  with check (exists (select 1 from public.lessons l where l.id = lesson_id and (public.teaches(l.course_id) or public.is_admin())));

-- Submissions: student submits own; teacher grades (marks/feedback)
create policy "read" on public.submissions for select
  using (public.can_view_student(student_id));
create policy "student submits" on public.submissions for insert
  with check (student_id = auth.uid() and marks is null and graded_by is null);
create policy "teacher grades" on public.submissions for update
  using (exists (select 1 from public.assignments a join public.lessons l on l.id = a.lesson_id
                 where a.id = assignment_id and (public.teaches(l.course_id) or public.is_admin())));

-- Doubts
create policy "read" on public.doubts for select
  using (student_id = auth.uid() or public.teaches(course_id) or public.is_admin());
create policy "enrolled student asks" on public.doubts for insert
  with check (student_id = auth.uid() and public.is_enrolled(course_id));
create policy "staff updates status" on public.doubts for update
  using (public.teaches(course_id) or public.is_admin());

create policy "read" on public.doubt_replies for select
  using (exists (select 1 from public.doubts d where d.id = doubt_id
                 and (d.student_id = auth.uid() or public.teaches(d.course_id) or public.is_admin())));
create policy "participants reply" on public.doubt_replies for insert
  with check (author_id = auth.uid() and exists (
    select 1 from public.doubts d where d.id = doubt_id
    and (d.student_id = auth.uid() or public.teaches(d.course_id) or public.is_admin())));

-- Commerce: coupons validated server-side; orders/payments written by server
create policy "admin manages coupons" on public.coupons for all
  using (public.is_admin()) with check (public.is_admin());
create policy "read own orders" on public.orders for select
  using (user_id = auth.uid() or public.is_admin());
create policy "read own payments" on public.payments for select
  using (exists (select 1 from public.orders o where o.id = order_id
                 and (o.user_id = auth.uid() or public.is_admin())));

-- =====================================================================
-- Storage buckets (private) and policies
-- Paths: notes/{course_id}/...      submissions/{student_id}/...
--        doubts/{student_id}/...    avatars/{user_id}/... (public)
-- =====================================================================
insert into storage.buckets (id, name, public) values
  ('notes', 'notes', false),
  ('submissions', 'submissions', false),
  ('doubts', 'doubts', false),
  ('avatars', 'avatars', true)
on conflict (id) do nothing;

create policy "notes: entitled read" on storage.objects for select
  using (bucket_id = 'notes' and (
    public.is_enrolled(((storage.foldername(name))[1])::uuid)
    or public.teaches(((storage.foldername(name))[1])::uuid)
    or public.is_admin()));
create policy "notes: staff write" on storage.objects for insert
  with check (bucket_id = 'notes' and (
    public.teaches(((storage.foldername(name))[1])::uuid) or public.is_admin()));

create policy "submissions: own upload" on storage.objects for insert
  with check (bucket_id = 'submissions' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "submissions: owner or staff read" on storage.objects for select
  using (bucket_id = 'submissions'
         and public.can_view_student(((storage.foldername(name))[1])::uuid));

create policy "doubts: own upload" on storage.objects for insert
  with check (bucket_id = 'doubts' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "doubts: owner or staff read" on storage.objects for select
  using (bucket_id = 'doubts'
         and public.can_view_student(((storage.foldername(name))[1])::uuid));

create policy "avatars: own write" on storage.objects for insert
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars: public read" on storage.objects for select
  using (bucket_id = 'avatars');
