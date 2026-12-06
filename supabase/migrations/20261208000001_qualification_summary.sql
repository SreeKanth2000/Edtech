-- Public-site blurb for each qualification (content/syllabus/*.json "summary").
alter table public.qualifications add column if not exists summary text not null default '';
