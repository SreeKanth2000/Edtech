-- Sample catalogue for local development only. Do not run in production.
insert into public.courses (slug, title, summary, class_level, subject, board, price_paise, status)
values
  ('maths-class-9-cbse', 'Mathematics — Class 9 (CBSE)', 'Sample course: number systems to statistics.', 9, 'Mathematics', 'CBSE', 149900, 'published'),
  ('science-class-9-cbse', 'Science — Class 9 (CBSE)', 'Sample course: matter, life, motion and sound.', 9, 'Science', 'CBSE', 149900, 'published'),
  ('maths-class-10-cbse', 'Mathematics — Class 10 (CBSE)', 'Sample course: real numbers to probability.', 10, 'Mathematics', 'CBSE', 179900, 'draft')
on conflict (slug) do nothing;

insert into public.chapters (course_id, title, position)
select c.id, ch.title, ch.position
from public.courses c
cross join (values ('Number systems', 1), ('Polynomials', 2), ('Coordinate geometry', 3)) as ch(title, position)
where c.slug = 'maths-class-9-cbse'
  and not exists (select 1 from public.chapters x where x.course_id = c.id);
