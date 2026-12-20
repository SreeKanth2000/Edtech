-- =====================================================================
-- Programmes, exam boards, subjects and offerings (the Courses menu and the
-- /courses/[programme]/[subject] pages). Generated from src/lib/programmes/seed.ts
-- by scripts/gen-programmes-sql.ts: edit that file and regenerate, or add rows
-- here directly; the site reads these tables, so a new subject needs no code.
--
-- Additive only: two new tables, new board and subject rows, and two nullable
-- columns on courses. CBSE/ICSE/State courses (courses.board) are untouched.
-- Safe to run more than once.
-- =====================================================================

create table if not exists public.programmes (
  id         text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),  -- 'igcse', 'a-level'
  name       text not null,                                             -- 'AS & A Level'
  helper     text not null default '',                                  -- menu helper line
  age_range  text,                                                      -- '16–19'
  accent     text not null default '#2f80ff',                           -- CSS colour for accents
  position   integer not null default 0,
  active     boolean not null default true
);

-- One row per programme + board + subject: what a student can actually enrol on.
create table if not exists public.offerings (
  id               text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  programme_id     text not null references public.programmes (id),
  board_id         text not null references public.boards (id),
  subject_id       text not null references public.subjects (id),
  code             text,                              -- headline code: '0455', 'YEC11'
  -- [{ key, label, code, pricePaise (SAMPLE, GST incl.), papers: [{ name, format, duration, marks, weight }] | null }]
  levels           jsonb not null default '[]',
  grading          text not null,                     -- 'A* to G', '1 to 7'
  exam_sessions    text[] not null default '{}',
  syllabus_years   text,                              -- null = still being confirmed
  notes            text,
  qualification_id text,                              -- syllabus tree (public.qualifications), when imported
  topics           jsonb,                             -- ["unit title", ...]; null = still being confirmed
  includes         text[] not null default '{}',
  add_on           jsonb,                             -- { name, pricePaise }
  position         integer not null default 0,
  active           boolean not null default true
);
create index if not exists offerings_programme_subject on public.offerings (programme_id, subject_id, position);

-- Courses link to an offering and a level (both optional, so existing courses keep working).
alter table public.courses add column if not exists offering_id text references public.offerings (id);
alter table public.courses add column if not exists level text;
create index if not exists courses_offering on public.courses (offering_id, status);

alter table public.programmes enable row level security;
alter table public.offerings  enable row level security;

drop policy if exists "public read" on public.programmes;
create policy "public read" on public.programmes for select using (active or public.is_admin());
drop policy if exists "public read" on public.offerings;
create policy "public read" on public.offerings for select using (active or public.is_admin());
drop policy if exists "admin writes" on public.programmes;
create policy "admin writes" on public.programmes for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin writes" on public.offerings;
create policy "admin writes" on public.offerings for all using (public.is_admin()) with check (public.is_admin());


-- ---------- Seed ----------

insert into public.boards (id, name, short_name, position) values ('cie', 'Cambridge International', 'Cambridge', 1)
  on conflict (id) do update set name = excluded.name, short_name = excluded.short_name;

insert into public.boards (id, name, short_name, position) values ('edexcel', 'Pearson Edexcel', 'Edexcel', 2)
  on conflict (id) do update set name = excluded.name, short_name = excluded.short_name;

insert into public.boards (id, name, short_name, position) values ('ib', 'International Baccalaureate', 'IB', 0)
  on conflict (id) do update set name = excluded.name, short_name = excluded.short_name;

insert into public.boards (id, name, short_name, position) values ('college-board', 'College Board', 'College Board', 3)
  on conflict (id) do update set name = excluded.name, short_name = excluded.short_name;

insert into public.subjects (id, name, position) values ('economics', 'Economics', 0)
  on conflict (id) do update set name = excluded.name;

insert into public.subjects (id, name, position) values ('business', 'Business', 1)
  on conflict (id) do update set name = excluded.name;

insert into public.subjects (id, name, position) values ('accounting', 'Accounting', 2)
  on conflict (id) do update set name = excluded.name;

insert into public.subjects (id, name, position) values ('business-management', 'Business Management', 3)
  on conflict (id) do update set name = excluded.name;

insert into public.subjects (id, name, position) values ('microeconomics', 'Microeconomics', 4)
  on conflict (id) do update set name = excluded.name;

insert into public.subjects (id, name, position) values ('macroeconomics', 'Macroeconomics', 5)
  on conflict (id) do update set name = excluded.name;

insert into public.programmes (id, name, helper, age_range, accent, position) values ('igcse', 'IGCSE', 'Ages 14–16 · Cambridge and Edexcel', '14–16', '#2f80ff', 0)
  on conflict (id) do update set name = excluded.name, helper = excluded.helper, age_range = excluded.age_range, accent = excluded.accent, position = excluded.position;

insert into public.programmes (id, name, helper, age_range, accent, position) values ('o-level', 'O Level', 'Ages 14–16 · Cambridge', '14–16', '#3dd6a3', 1)
  on conflict (id) do update set name = excluded.name, helper = excluded.helper, age_range = excluded.age_range, accent = excluded.accent, position = excluded.position;

insert into public.programmes (id, name, helper, age_range, accent, position) values ('a-level', 'AS & A Level', 'Ages 16–19 · Cambridge and Edexcel', '16–19', '#ff6b5e', 2)
  on conflict (id) do update set name = excluded.name, helper = excluded.helper, age_range = excluded.age_range, accent = excluded.accent, position = excluded.position;

insert into public.programmes (id, name, helper, age_range, accent, position) values ('ib', 'IB Diploma', 'Ages 16–19 · SL and HL', '16–19', '#ffc83d', 3)
  on conflict (id) do update set name = excluded.name, helper = excluded.helper, age_range = excluded.age_range, accent = excluded.accent, position = excluded.position;

insert into public.programmes (id, name, helper, age_range, accent, position) values ('ap', 'AP', 'College Board · Micro and Macro', null, '#8b6cff', 4)
  on conflict (id) do update set name = excluded.name, helper = excluded.helper, age_range = excluded.age_range, accent = excluded.accent, position = excluded.position;

insert into public.offerings (id, programme_id, board_id, subject_id, code, levels, grading, exam_sessions, syllabus_years, notes, qualification_id, topics, includes, add_on, position) values (
  'igcse-economics-cie', 'igcse', 'cie', 'economics', '0455',
  '[{"key":"full","label":"Full course","code":null,"pricePaise":1499900,"papers":[{"name":"Paper 1","format":"Multiple choice","duration":"45 min","marks":30,"weight":"30%"},{"name":"Paper 2","format":"Structured questions","duration":"2 h 15 min","marks":90,"weight":"70%"}]}]'::jsonb,
  'A* to G', array['March (India only)', 'May/June', 'October/November']::text[], '2027-2029', 'Cambridge also offers IGCSE (9–1) Economics, 0987, graded 9 to 1.', 'cie-igcse-0455',
  '["The basic economic problem","The allocation of resources","Microeconomic decision makers","Government and the macroeconomy","Economic development","International trade and globalisation"]'::jsonb,
  array['Video lessons', 'Notes', 'Quizzes', 'Past papers', 'Mock exams', 'Essay and data-response feedback']::text[], null, 0)
  on conflict (id) do update set programme_id = excluded.programme_id, board_id = excluded.board_id, subject_id = excluded.subject_id,
    code = excluded.code, levels = excluded.levels, grading = excluded.grading, exam_sessions = excluded.exam_sessions,
    syllabus_years = excluded.syllabus_years, notes = excluded.notes, qualification_id = excluded.qualification_id,
    topics = excluded.topics, includes = excluded.includes, add_on = excluded.add_on, position = excluded.position;

insert into public.offerings (id, programme_id, board_id, subject_id, code, levels, grading, exam_sessions, syllabus_years, notes, qualification_id, topics, includes, add_on, position) values (
  'igcse-economics-edexcel', 'igcse', 'edexcel', 'economics', '4EC1',
  '[{"key":"full","label":"Full course","code":null,"pricePaise":1499900,"papers":null}]'::jsonb,
  '9 to 1', array['May/June']::text[], null, null, null,
  null,
  array['Video lessons', 'Notes', 'Quizzes', 'Past papers', 'Mock exams', 'Essay and data-response feedback']::text[], null, 1)
  on conflict (id) do update set programme_id = excluded.programme_id, board_id = excluded.board_id, subject_id = excluded.subject_id,
    code = excluded.code, levels = excluded.levels, grading = excluded.grading, exam_sessions = excluded.exam_sessions,
    syllabus_years = excluded.syllabus_years, notes = excluded.notes, qualification_id = excluded.qualification_id,
    topics = excluded.topics, includes = excluded.includes, add_on = excluded.add_on, position = excluded.position;

insert into public.offerings (id, programme_id, board_id, subject_id, code, levels, grading, exam_sessions, syllabus_years, notes, qualification_id, topics, includes, add_on, position) values (
  'igcse-business-cie', 'igcse', 'cie', 'business', '0264',
  '[{"key":"full","label":"Full course","code":null,"pricePaise":1499900,"papers":null}]'::jsonb,
  'A* to G', array['March (India only)', 'May/June', 'October/November']::text[], null, 'Formerly 0450. Cambridge also offers IGCSE (9–1) Business, 0774, graded 9 to 1.', null,
  null,
  array['Video lessons', 'Notes', 'Quizzes', 'Past papers', 'Mock exams', 'Essay and data-response feedback']::text[], null, 2)
  on conflict (id) do update set programme_id = excluded.programme_id, board_id = excluded.board_id, subject_id = excluded.subject_id,
    code = excluded.code, levels = excluded.levels, grading = excluded.grading, exam_sessions = excluded.exam_sessions,
    syllabus_years = excluded.syllabus_years, notes = excluded.notes, qualification_id = excluded.qualification_id,
    topics = excluded.topics, includes = excluded.includes, add_on = excluded.add_on, position = excluded.position;

insert into public.offerings (id, programme_id, board_id, subject_id, code, levels, grading, exam_sessions, syllabus_years, notes, qualification_id, topics, includes, add_on, position) values (
  'igcse-business-edexcel', 'igcse', 'edexcel', 'business', '4BS1',
  '[{"key":"full","label":"Full course","code":null,"pricePaise":1499900,"papers":null}]'::jsonb,
  '9 to 1', array['May/June']::text[], null, null, null,
  null,
  array['Video lessons', 'Notes', 'Quizzes', 'Past papers', 'Mock exams', 'Essay and data-response feedback']::text[], null, 3)
  on conflict (id) do update set programme_id = excluded.programme_id, board_id = excluded.board_id, subject_id = excluded.subject_id,
    code = excluded.code, levels = excluded.levels, grading = excluded.grading, exam_sessions = excluded.exam_sessions,
    syllabus_years = excluded.syllabus_years, notes = excluded.notes, qualification_id = excluded.qualification_id,
    topics = excluded.topics, includes = excluded.includes, add_on = excluded.add_on, position = excluded.position;

insert into public.offerings (id, programme_id, board_id, subject_id, code, levels, grading, exam_sessions, syllabus_years, notes, qualification_id, topics, includes, add_on, position) values (
  'igcse-accounting-cie', 'igcse', 'cie', 'accounting', '0452',
  '[{"key":"full","label":"Full course","code":null,"pricePaise":1499900,"papers":null}]'::jsonb,
  'A* to G', array['March (India only)', 'May/June', 'October/November']::text[], null, 'Cambridge also offers IGCSE (9–1) Accounting, 0985, graded 9 to 1.', null,
  null,
  array['Video lessons', 'Notes', 'Quizzes', 'Past papers', 'Mock exams', 'Worked-answer feedback']::text[], null, 4)
  on conflict (id) do update set programme_id = excluded.programme_id, board_id = excluded.board_id, subject_id = excluded.subject_id,
    code = excluded.code, levels = excluded.levels, grading = excluded.grading, exam_sessions = excluded.exam_sessions,
    syllabus_years = excluded.syllabus_years, notes = excluded.notes, qualification_id = excluded.qualification_id,
    topics = excluded.topics, includes = excluded.includes, add_on = excluded.add_on, position = excluded.position;

insert into public.offerings (id, programme_id, board_id, subject_id, code, levels, grading, exam_sessions, syllabus_years, notes, qualification_id, topics, includes, add_on, position) values (
  'igcse-accounting-edexcel', 'igcse', 'edexcel', 'accounting', '4AC1',
  '[{"key":"full","label":"Full course","code":null,"pricePaise":1499900,"papers":null}]'::jsonb,
  '9 to 1', array['May/June']::text[], null, null, null,
  null,
  array['Video lessons', 'Notes', 'Quizzes', 'Past papers', 'Mock exams', 'Worked-answer feedback']::text[], null, 5)
  on conflict (id) do update set programme_id = excluded.programme_id, board_id = excluded.board_id, subject_id = excluded.subject_id,
    code = excluded.code, levels = excluded.levels, grading = excluded.grading, exam_sessions = excluded.exam_sessions,
    syllabus_years = excluded.syllabus_years, notes = excluded.notes, qualification_id = excluded.qualification_id,
    topics = excluded.topics, includes = excluded.includes, add_on = excluded.add_on, position = excluded.position;

insert into public.offerings (id, programme_id, board_id, subject_id, code, levels, grading, exam_sessions, syllabus_years, notes, qualification_id, topics, includes, add_on, position) values (
  'o-level-economics-cie', 'o-level', 'cie', 'economics', '2281',
  '[{"key":"full","label":"Full course","code":null,"pricePaise":1299900,"papers":null}]'::jsonb,
  'A* to E', array['May/June', 'October/November']::text[], null, null, null,
  null,
  array['Video lessons', 'Notes', 'Quizzes', 'Past papers', 'Mock exams', 'Essay and data-response feedback']::text[], null, 0)
  on conflict (id) do update set programme_id = excluded.programme_id, board_id = excluded.board_id, subject_id = excluded.subject_id,
    code = excluded.code, levels = excluded.levels, grading = excluded.grading, exam_sessions = excluded.exam_sessions,
    syllabus_years = excluded.syllabus_years, notes = excluded.notes, qualification_id = excluded.qualification_id,
    topics = excluded.topics, includes = excluded.includes, add_on = excluded.add_on, position = excluded.position;

insert into public.offerings (id, programme_id, board_id, subject_id, code, levels, grading, exam_sessions, syllabus_years, notes, qualification_id, topics, includes, add_on, position) values (
  'o-level-business-cie', 'o-level', 'cie', 'business', '7081',
  '[{"key":"full","label":"Full course","code":null,"pricePaise":1299900,"papers":null}]'::jsonb,
  'A* to E', array['May/June', 'October/November']::text[], null, null, null,
  null,
  array['Video lessons', 'Notes', 'Quizzes', 'Past papers', 'Mock exams', 'Essay and data-response feedback']::text[], null, 1)
  on conflict (id) do update set programme_id = excluded.programme_id, board_id = excluded.board_id, subject_id = excluded.subject_id,
    code = excluded.code, levels = excluded.levels, grading = excluded.grading, exam_sessions = excluded.exam_sessions,
    syllabus_years = excluded.syllabus_years, notes = excluded.notes, qualification_id = excluded.qualification_id,
    topics = excluded.topics, includes = excluded.includes, add_on = excluded.add_on, position = excluded.position;

insert into public.offerings (id, programme_id, board_id, subject_id, code, levels, grading, exam_sessions, syllabus_years, notes, qualification_id, topics, includes, add_on, position) values (
  'o-level-accounting-cie', 'o-level', 'cie', 'accounting', '7707',
  '[{"key":"full","label":"Full course","code":null,"pricePaise":1299900,"papers":null}]'::jsonb,
  'A* to E', array['May/June', 'October/November']::text[], null, null, null,
  null,
  array['Video lessons', 'Notes', 'Quizzes', 'Past papers', 'Mock exams', 'Worked-answer feedback']::text[], null, 2)
  on conflict (id) do update set programme_id = excluded.programme_id, board_id = excluded.board_id, subject_id = excluded.subject_id,
    code = excluded.code, levels = excluded.levels, grading = excluded.grading, exam_sessions = excluded.exam_sessions,
    syllabus_years = excluded.syllabus_years, notes = excluded.notes, qualification_id = excluded.qualification_id,
    topics = excluded.topics, includes = excluded.includes, add_on = excluded.add_on, position = excluded.position;

insert into public.offerings (id, programme_id, board_id, subject_id, code, levels, grading, exam_sessions, syllabus_years, notes, qualification_id, topics, includes, add_on, position) values (
  'a-level-economics-cie', 'a-level', 'cie', 'economics', '9708',
  '[{"key":"as","label":"AS Level","code":"9708","pricePaise":1799900,"papers":[{"name":"Paper 1","format":"AS multiple choice","duration":"1 h","marks":30,"weight":"33%"},{"name":"Paper 2","format":"AS data response and essays","duration":"1 h 45 min","marks":60,"weight":"67%"}]},{"key":"full","label":"Full A Level","code":"9708","pricePaise":2999900,"papers":[{"name":"Paper 1","format":"AS multiple choice","duration":"1 h","marks":30,"weight":"17%"},{"name":"Paper 2","format":"AS data response and essays","duration":"1 h 45 min","marks":60,"weight":"33%"},{"name":"Paper 3","format":"A Level multiple choice","duration":"1 h 15 min","marks":30,"weight":"17%"},{"name":"Paper 4","format":"A Level data response and essays","duration":"2 h","marks":60,"weight":"33%"}]}]'::jsonb,
  'A* to E (AS: a to e)', array['March (India only)', 'May/June', 'October/November']::text[], null, null, 'cie-al-9708',
  '["Basic economic ideas and resource allocation","The price system and the microeconomy","Government microeconomic intervention","The macroeconomy","Government macroeconomic intervention","International economic issues"]'::jsonb,
  array['Video lessons', 'Notes', 'Quizzes', 'Past papers', 'Mock exams', 'Essay and data-response feedback']::text[], null, 0)
  on conflict (id) do update set programme_id = excluded.programme_id, board_id = excluded.board_id, subject_id = excluded.subject_id,
    code = excluded.code, levels = excluded.levels, grading = excluded.grading, exam_sessions = excluded.exam_sessions,
    syllabus_years = excluded.syllabus_years, notes = excluded.notes, qualification_id = excluded.qualification_id,
    topics = excluded.topics, includes = excluded.includes, add_on = excluded.add_on, position = excluded.position;

insert into public.offerings (id, programme_id, board_id, subject_id, code, levels, grading, exam_sessions, syllabus_years, notes, qualification_id, topics, includes, add_on, position) values (
  'a-level-economics-edexcel', 'a-level', 'edexcel', 'economics', 'YEC11',
  '[{"key":"ias","label":"IAS","code":"XEC11","pricePaise":1799900,"papers":null},{"key":"full","label":"Full IAL","code":"YEC11","pricePaise":2999900,"papers":null}]'::jsonb,
  'A* to E (IAS: A to E)', array['January', 'May/June', 'October']::text[], null, null, null,
  null,
  array['Video lessons', 'Notes', 'Quizzes', 'Past papers', 'Mock exams', 'Essay and data-response feedback']::text[], null, 1)
  on conflict (id) do update set programme_id = excluded.programme_id, board_id = excluded.board_id, subject_id = excluded.subject_id,
    code = excluded.code, levels = excluded.levels, grading = excluded.grading, exam_sessions = excluded.exam_sessions,
    syllabus_years = excluded.syllabus_years, notes = excluded.notes, qualification_id = excluded.qualification_id,
    topics = excluded.topics, includes = excluded.includes, add_on = excluded.add_on, position = excluded.position;

insert into public.offerings (id, programme_id, board_id, subject_id, code, levels, grading, exam_sessions, syllabus_years, notes, qualification_id, topics, includes, add_on, position) values (
  'a-level-business-cie', 'a-level', 'cie', 'business', '9609',
  '[{"key":"as","label":"AS Level","code":"9609","pricePaise":1799900,"papers":null},{"key":"full","label":"Full A Level","code":"9609","pricePaise":2999900,"papers":null}]'::jsonb,
  'A* to E (AS: a to e)', array['March (India only)', 'May/June', 'October/November']::text[], null, null, null,
  null,
  array['Video lessons', 'Notes', 'Quizzes', 'Past papers', 'Mock exams', 'Essay and data-response feedback']::text[], null, 2)
  on conflict (id) do update set programme_id = excluded.programme_id, board_id = excluded.board_id, subject_id = excluded.subject_id,
    code = excluded.code, levels = excluded.levels, grading = excluded.grading, exam_sessions = excluded.exam_sessions,
    syllabus_years = excluded.syllabus_years, notes = excluded.notes, qualification_id = excluded.qualification_id,
    topics = excluded.topics, includes = excluded.includes, add_on = excluded.add_on, position = excluded.position;

insert into public.offerings (id, programme_id, board_id, subject_id, code, levels, grading, exam_sessions, syllabus_years, notes, qualification_id, topics, includes, add_on, position) values (
  'a-level-business-edexcel', 'a-level', 'edexcel', 'business', 'YBS11',
  '[{"key":"ias","label":"IAS","code":"XBS11","pricePaise":1799900,"papers":null},{"key":"full","label":"Full IAL","code":"YBS11","pricePaise":2999900,"papers":null}]'::jsonb,
  'A* to E (IAS: A to E)', array['January', 'May/June', 'October']::text[], null, null, null,
  null,
  array['Video lessons', 'Notes', 'Quizzes', 'Past papers', 'Mock exams', 'Essay and data-response feedback']::text[], null, 3)
  on conflict (id) do update set programme_id = excluded.programme_id, board_id = excluded.board_id, subject_id = excluded.subject_id,
    code = excluded.code, levels = excluded.levels, grading = excluded.grading, exam_sessions = excluded.exam_sessions,
    syllabus_years = excluded.syllabus_years, notes = excluded.notes, qualification_id = excluded.qualification_id,
    topics = excluded.topics, includes = excluded.includes, add_on = excluded.add_on, position = excluded.position;

insert into public.offerings (id, programme_id, board_id, subject_id, code, levels, grading, exam_sessions, syllabus_years, notes, qualification_id, topics, includes, add_on, position) values (
  'a-level-accounting-cie', 'a-level', 'cie', 'accounting', '9706',
  '[{"key":"as","label":"AS Level","code":"9706","pricePaise":1799900,"papers":null},{"key":"full","label":"Full A Level","code":"9706","pricePaise":2999900,"papers":null}]'::jsonb,
  'A* to E (AS: a to e)', array['March (India only)', 'May/June', 'October/November']::text[], null, null, null,
  null,
  array['Video lessons', 'Notes', 'Quizzes', 'Past papers', 'Mock exams', 'Worked-answer feedback']::text[], null, 4)
  on conflict (id) do update set programme_id = excluded.programme_id, board_id = excluded.board_id, subject_id = excluded.subject_id,
    code = excluded.code, levels = excluded.levels, grading = excluded.grading, exam_sessions = excluded.exam_sessions,
    syllabus_years = excluded.syllabus_years, notes = excluded.notes, qualification_id = excluded.qualification_id,
    topics = excluded.topics, includes = excluded.includes, add_on = excluded.add_on, position = excluded.position;

insert into public.offerings (id, programme_id, board_id, subject_id, code, levels, grading, exam_sessions, syllabus_years, notes, qualification_id, topics, includes, add_on, position) values (
  'a-level-accounting-edexcel', 'a-level', 'edexcel', 'accounting', 'YAC11',
  '[{"key":"full","label":"Full IAL","code":"YAC11","pricePaise":2999900,"papers":null}]'::jsonb,
  'A* to E', array['January', 'May/June', 'October']::text[], null, null, null,
  null,
  array['Video lessons', 'Notes', 'Quizzes', 'Past papers', 'Mock exams', 'Worked-answer feedback']::text[], null, 5)
  on conflict (id) do update set programme_id = excluded.programme_id, board_id = excluded.board_id, subject_id = excluded.subject_id,
    code = excluded.code, levels = excluded.levels, grading = excluded.grading, exam_sessions = excluded.exam_sessions,
    syllabus_years = excluded.syllabus_years, notes = excluded.notes, qualification_id = excluded.qualification_id,
    topics = excluded.topics, includes = excluded.includes, add_on = excluded.add_on, position = excluded.position;

insert into public.offerings (id, programme_id, board_id, subject_id, code, levels, grading, exam_sessions, syllabus_years, notes, qualification_id, topics, includes, add_on, position) values (
  'ib-economics', 'ib', 'ib', 'economics', null,
  '[{"key":"sl","label":"SL","code":null,"pricePaise":1999900,"papers":[{"name":"Paper 1","format":"Extended response","duration":"1 h 15 min","marks":25,"weight":"30%"},{"name":"Paper 2","format":"Data response","duration":"1 h 45 min","marks":40,"weight":"40%"},{"name":"Internal assessment","format":"Portfolio of three commentaries","duration":"Coursework","marks":45,"weight":"30%"}]},{"key":"hl","label":"HL","code":null,"pricePaise":2499900,"papers":[{"name":"Paper 1","format":"Extended response","duration":"1 h 15 min","marks":25,"weight":"20%"},{"name":"Paper 2","format":"Data response","duration":"1 h 45 min","marks":40,"weight":"30%"},{"name":"Paper 3","format":"Policy paper","duration":"1 h 45 min","marks":60,"weight":"30%"},{"name":"Internal assessment","format":"Portfolio of three commentaries","duration":"Coursework","marks":45,"weight":"20%"}]}]'::jsonb,
  '1 to 7', array['May', 'November']::text[], 'Guide for first assessment 2022', null, 'ib-dp-econ',
  '["Introduction to economics","Microeconomics","Macroeconomics","The global economy"]'::jsonb,
  array['Video lessons', 'Notes', 'Quizzes', 'Past papers', 'Mock exams', 'Essay and data-response feedback', 'IA guidance']::text[], '{"name":"IA support add-on","pricePaise":699900}'::jsonb, 0)
  on conflict (id) do update set programme_id = excluded.programme_id, board_id = excluded.board_id, subject_id = excluded.subject_id,
    code = excluded.code, levels = excluded.levels, grading = excluded.grading, exam_sessions = excluded.exam_sessions,
    syllabus_years = excluded.syllabus_years, notes = excluded.notes, qualification_id = excluded.qualification_id,
    topics = excluded.topics, includes = excluded.includes, add_on = excluded.add_on, position = excluded.position;

insert into public.offerings (id, programme_id, board_id, subject_id, code, levels, grading, exam_sessions, syllabus_years, notes, qualification_id, topics, includes, add_on, position) values (
  'ib-business-management', 'ib', 'ib', 'business-management', null,
  '[{"key":"sl","label":"SL","code":null,"pricePaise":1999900,"papers":null},{"key":"hl","label":"HL","code":null,"pricePaise":2499900,"papers":null}]'::jsonb,
  '1 to 7', array['May', 'November']::text[], null, null, null,
  null,
  array['Video lessons', 'Notes', 'Quizzes', 'Past papers', 'Mock exams', 'Essay and data-response feedback', 'IA guidance']::text[], '{"name":"IA support add-on","pricePaise":699900}'::jsonb, 1)
  on conflict (id) do update set programme_id = excluded.programme_id, board_id = excluded.board_id, subject_id = excluded.subject_id,
    code = excluded.code, levels = excluded.levels, grading = excluded.grading, exam_sessions = excluded.exam_sessions,
    syllabus_years = excluded.syllabus_years, notes = excluded.notes, qualification_id = excluded.qualification_id,
    topics = excluded.topics, includes = excluded.includes, add_on = excluded.add_on, position = excluded.position;

insert into public.offerings (id, programme_id, board_id, subject_id, code, levels, grading, exam_sessions, syllabus_years, notes, qualification_id, topics, includes, add_on, position) values (
  'ap-microeconomics', 'ap', 'college-board', 'microeconomics', null,
  '[{"key":"full","label":"Full course","code":null,"pricePaise":1299900,"papers":[{"name":"Section I","format":"60 multiple-choice questions","duration":"1 h 10 min","marks":null,"weight":"66.7%"},{"name":"Section II","format":"3 free-response questions","duration":"1 h (plus 10 min planning)","marks":null,"weight":"33.3%"}]}]'::jsonb,
  '1 to 5', array['May']::text[], null, null, null,
  '["Basic economic concepts","Supply and demand","Production, cost and the perfect competition model","Imperfect competition","Factor markets","Market failure and the role of government"]'::jsonb,
  array['Video lessons', 'Notes', 'Quizzes', 'Past free-response questions', 'Mock exams', 'Free-response feedback']::text[], null, 0)
  on conflict (id) do update set programme_id = excluded.programme_id, board_id = excluded.board_id, subject_id = excluded.subject_id,
    code = excluded.code, levels = excluded.levels, grading = excluded.grading, exam_sessions = excluded.exam_sessions,
    syllabus_years = excluded.syllabus_years, notes = excluded.notes, qualification_id = excluded.qualification_id,
    topics = excluded.topics, includes = excluded.includes, add_on = excluded.add_on, position = excluded.position;

insert into public.offerings (id, programme_id, board_id, subject_id, code, levels, grading, exam_sessions, syllabus_years, notes, qualification_id, topics, includes, add_on, position) values (
  'ap-macroeconomics', 'ap', 'college-board', 'macroeconomics', null,
  '[{"key":"full","label":"Full course","code":null,"pricePaise":1299900,"papers":[{"name":"Section I","format":"60 multiple-choice questions","duration":"1 h 10 min","marks":null,"weight":"66.7%"},{"name":"Section II","format":"3 free-response questions","duration":"1 h (plus 10 min planning)","marks":null,"weight":"33.3%"}]}]'::jsonb,
  '1 to 5', array['May']::text[], null, null, null,
  '["Basic economic concepts","Economic indicators and the business cycle","National income and price determination","Financial sector","Long-run consequences of stabilisation policies","Open economy: international trade and finance"]'::jsonb,
  array['Video lessons', 'Notes', 'Quizzes', 'Past free-response questions', 'Mock exams', 'Free-response feedback']::text[], null, 1)
  on conflict (id) do update set programme_id = excluded.programme_id, board_id = excluded.board_id, subject_id = excluded.subject_id,
    code = excluded.code, levels = excluded.levels, grading = excluded.grading, exam_sessions = excluded.exam_sessions,
    syllabus_years = excluded.syllabus_years, notes = excluded.notes, qualification_id = excluded.qualification_id,
    topics = excluded.topics, includes = excluded.includes, add_on = excluded.add_on, position = excluded.position;
