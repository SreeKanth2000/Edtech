-- Doubts from the Doubts tab: a student picks a course (the lesson becomes
-- optional) and can attach images, PDFs and Word documents.
--
-- Additive and safe to run more than once: nothing is dropped and no data is
-- deleted. Policies are re-created by name.

-- A doubt may now be about a course in general, not a specific lesson.
alter table public.doubts alter column lesson_id drop not null;

-- Files attached to a doubt. They live in the private "doubts" storage bucket
-- under {student_id}/{upload_id}/{file name}; the bucket's policies already
-- limit uploads to the student's own folder and reads to the student, their
-- course teachers and admins.
create table if not exists public.doubt_attachments (
  id           uuid primary key default gen_random_uuid(),
  doubt_id     uuid not null references public.doubts (id) on delete cascade,
  storage_path text not null unique,
  file_name    text not null,
  content_type text not null,
  size_bytes   bigint not null check (size_bytes > 0),
  uploaded_by  uuid not null references public.profiles (id) on delete cascade,
  created_at   timestamptz not null default now()
);
create index if not exists doubt_attachments_doubt_idx on public.doubt_attachments (doubt_id);

alter table public.doubt_attachments enable row level security;

-- Readable by whoever can read the doubt.
drop policy if exists "read with doubt" on public.doubt_attachments;
create policy "read with doubt" on public.doubt_attachments for select
  using (exists (
    select 1 from public.doubts d
    where d.id = doubt_id
      and (d.student_id = auth.uid() or public.teaches(d.course_id) or public.is_admin())
  ));

-- Only the student who asked, for files in their own storage folder.
drop policy if exists "student attaches own" on public.doubt_attachments;
create policy "student attaches own" on public.doubt_attachments for insert
  with check (
    uploaded_by = auth.uid()
    and split_part(storage_path, '/', 1) = auth.uid()::text
    and exists (select 1 from public.doubts d where d.id = doubt_id and d.student_id = auth.uid())
  );

-- The bucket accepts only these file types, up to 10 MB each.
update storage.buckets
set file_size_limit = 10485760,
    allowed_mime_types = array[
      'image/jpeg', 'image/png', 'image/webp',
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ]
where id = 'doubts';
