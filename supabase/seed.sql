-- Sample catalogue for local development only. Do not run in production.
-- Run after the migrations and after loading the syllabus from content/
-- (npm run content:import -- --drafts), because courses belong to a qualification.
insert into public.courses (slug, title, summary, subject, qualification_id, price_paise, status)
values
  ('igcse-economics-0455', 'Cambridge IGCSE Economics (0455)', 'Sample course: the basic economic problem to international trade.', 'Economics', 'cie-igcse-0455', 149900, 'published'),
  ('as-a-level-economics-9708', 'Cambridge AS & A Level Economics (9708)', 'Sample course: AS and A Level units, from basic economic ideas to international issues.', 'Economics', 'cie-al-9708', 179900, 'published'),
  ('ibdp-economics', 'IB Diploma Economics (SL and HL)', 'Sample course: introduction to economics, microeconomics, macroeconomics and the global economy.', 'Economics', 'ib-dp-econ', 179900, 'draft')
on conflict (slug) do nothing;

-- Chapters follow the qualification's units, so the course map matches the syllabus.
insert into public.chapters (course_id, title, position)
select c.id, u.title, u.position
from public.courses c
join public.units u on u.qualification_id = c.qualification_id
where c.slug in ('igcse-economics-0455', 'as-a-level-economics-9708', 'ibdp-economics')
  and not exists (select 1 from public.chapters x where x.course_id = c.id);
