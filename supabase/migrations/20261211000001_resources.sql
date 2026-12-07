-- Resource library: textbooks, PDFs and images uploaded by admins to a private
-- Cloudflare R2 bucket, with their text extracted page by page into chunks.
--
-- Additive and safe to run more than once: it only creates what is missing
-- and never drops a table or deletes data. Policies are re-created by name.

do $$ begin
  create type public.resource_status as enum ('uploading', 'pending', 'processing', 'ready', 'no_text', 'failed');
exception when duplicate_object then null; end $$;

create table if not exists public.resources (
  id           uuid primary key default gen_random_uuid(),
  title        text not null check (char_length(title) between 1 and 200),
  subject      text not null check (char_length(subject) between 1 and 100),
  grade        text not null check (char_length(grade) between 1 and 100),
  kind         text not null check (kind in ('pdf', 'image')),
  file_name    text not null,
  content_type text not null,
  size_bytes   bigint not null check (size_bytes >= 0),
  storage_key  text not null unique,          -- object key in the private R2 bucket
  status       public.resource_status not null default 'uploading',
  pages_total  integer,                       -- PDFs: page count once known
  pages_done   integer not null default 0,    -- pages extracted so far
  chunk_count  integer not null default 0,
  error        text,                          -- why processing failed or found no text
  uploaded_by  uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  processed_at timestamptz
);
create index if not exists resources_created_idx on public.resources (created_at desc);
create index if not exists resources_subject_grade_idx on public.resources (subject, grade);

create table if not exists public.resource_chunks (
  id          uuid primary key default gen_random_uuid(),
  resource_id uuid not null references public.resources (id) on delete cascade,
  page_number integer not null check (page_number >= 1),
  chunk_index integer not null check (chunk_index >= 0),  -- order within the page
  content     text not null,
  char_count  integer not null,
  created_at  timestamptz not null default now(),
  unique (resource_id, page_number, chunk_index)
);
create index if not exists resource_chunks_page_idx on public.resource_chunks (resource_id, page_number, chunk_index);

-- ---------- RLS: admins only ----------
alter table public.resources       enable row level security;
alter table public.resource_chunks enable row level security;

drop policy if exists "admin manage" on public.resources;
create policy "admin manage" on public.resources for all
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "admin manage" on public.resource_chunks;
create policy "admin manage" on public.resource_chunks for all
  using (public.is_admin())
  with check (public.is_admin());
