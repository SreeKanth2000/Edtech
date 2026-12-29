# High Achivers: working rules

The brand is spelled **High Achivers** on purpose. Never "correct" it.

## Clarity rule (applies to every change, without being asked)

Every name, label and number a student, teacher or admin sees must explain itself.

- **Never show vague or generic labels.** No "Batch A", "Item 1", "Resource 3", raw ids, slugs or codes on their own, and no numbers without a label. Build a meaningful name from the data the item is connected to: course, programme, board, level, chapter, teacher, date.
  - Batches are named from their course: `<Programme> [<Board>] <Subject> [<Level>] – Batch <n>`, for example "IB Economics HL – Batch 1" (see `src/lib/batch-names.ts`). Never ask for a free-text batch name.
  - A code is always shown with its name: "Cambridge IGCSE Economics (0455)", not "0455" or "ib-dp-econ".
- **Show context at a glance.** Wherever an item appears, show enough to place it:
  - a resource: its course and chapter;
  - a doubt: its course, lesson and batch;
  - a quiz or test: its course and type (Quiz / Test / Assessment);
  - a student: their batch.
- **One term per thing, everywhere.** Use the same word in every page, button and message: "batch" (not group or class), "course" (not subject page), "Quiz / Test / Assessment" (types) in the "Tests/Assessments" section (never "Quizzes"), "resource", "doubt", "Library" and "My resources".
- **Pre-select the obvious choice** in forms: the current course, batch, chapter or lesson the user is working in.
- **Link related items** to each other: a doubt links to its lesson, a quiz to its course, a student row to their submissions.

## Engineering notes

- Next.js 16 App Router on Cloudflare Workers (OpenNext), D1 with Drizzle, R2 for files. Read `node_modules/next/dist/docs/` before using a Next.js API (see AGENTS.md).
- D1 migrations live in `drizzle/migrations`. Rewrite any generated table rebuild as `ALTER TABLE … ADD` (a rebuild cascades deletes on D1). Never edit an applied migration.
- Every access rule lives in `src/lib/permissions.ts` and has a test. Run `npm run lint`, `npm test` and `npm run build` before committing.
- Never commit `.env*` files or secrets; runtime secrets go in with `wrangler secret put`.
