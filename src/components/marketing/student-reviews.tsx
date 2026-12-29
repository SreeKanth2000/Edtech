import { count } from "drizzle-orm";
import { getDb, t } from "@/db";
import { publicReviews, type PublicReview } from "@/lib/data/reviews";
import type { MenuProgramme } from "@/lib/programmes";
import { GAMES } from "@/lib/arena/games";
import { PLAYABLE } from "@/lib/arena/playable";
import { Reveal, SplitHeading } from "./reveal";

/**
 * "What our students say": real reviews only. Students review a course from their
 * dashboard; an admin approves each one before it appears here. Until there's an
 * approved review, the section shows facts about the site instead (all from live data).
 */
export async function StudentReviews({ programmes, free, ai }: { programmes: MenuProgramme[]; free: boolean; ai: boolean }) {
  let reviews: PublicReview[] = [];
  let bankQuestions = 0;
  try {
    const db = getDb();
    [reviews, bankQuestions] = await Promise.all([
      publicReviews(db, 6),
      db
        .select({ n: count() })
        .from(t.paperQuestions)
        .get()
        .then((r) => r?.n ?? 0),
    ]);
  } catch {
    // No database (static build): show the facts that need none.
  }

  return (
    <section id="reviews" className="relative z-10 scroll-mt-20 bg-bg">
      <div className="container-site section-pad-compact">
        <SplitHeading
          text={reviews.length ? "What our students *s*ay." : "Why students *c*hoose us."}
          className="font-display text-h2 font-semibold tracking-tight text-ink"
        />
        {reviews.length > 0 ? <Reviews reviews={reviews} /> : <TrustSignals programmes={programmes} free={free} ai={ai} bankQuestions={bankQuestions} />}
      </div>
    </section>
  );
}

function Stars({ rating }: { rating: number }) {
  return (
    <p className="text-lg leading-none" aria-label={`${rating} out of 5 stars`}>
      <span className="text-accent">{"★".repeat(rating)}</span>
      <span className="text-ink/15">{"★".repeat(5 - rating)}</span>
    </p>
  );
}

function Reviews({ reviews }: { reviews: PublicReview[] }) {
  return (
    <>
      <p className="mt-3 max-w-2xl text-body text-ink/80">Written by students on our courses, and checked by us before they appear here.</p>
      <Reveal as="ul" stagger={0.08} className="mt-8 grid gap-4 md:mt-10 md:grid-cols-2 md:gap-6 xl:grid-cols-3">
        {reviews.map((r) => (
          <li key={r.id} className="lift flex flex-col rounded-[28px] bg-surface p-6 ring-1 ring-ink/6">
            <Stars rating={r.rating} />
            <blockquote className="mt-4 flex-1 text-body text-ink/85">“{r.body}”</blockquote>
            <div className="mt-5 flex items-center gap-3">
              {r.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- the student's own uploaded picture
                <img src={r.photoUrl} alt="" className="size-10 rounded-full object-cover" />
              ) : (
                <span aria-hidden className="grid size-10 place-items-center rounded-full bg-brand/15 font-display font-semibold text-brand-strong">
                  {r.firstName.slice(0, 1)}
                </span>
              )}
              <div className="min-w-0">
                <p className="font-display font-semibold text-ink">{r.firstName}</p>
                <p className="text-xs text-muted">{r.courseLabel}</p>
              </div>
            </div>
            <ul className="mt-4 flex flex-wrap gap-1.5" aria-label="Earned in the app">
              {r.badges.map((b, i) => (
                <li key={b} className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${i === 0 ? "bg-brand/12 text-brand-strong" : "bg-accent/30 text-ink"}`}>
                  {i > 0 && <span aria-hidden>★ </span>}
                  {b}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </Reveal>
    </>
  );
}

/** True statements about what the site offers today, worked out from the catalogue and the app. */
function TrustSignals({ programmes, free, ai, bankQuestions }: { programmes: MenuProgramme[]; free: boolean; ai: boolean; bankQuestions: number }) {
  const codes = [...new Set(programmes.flatMap((p) => p.subjects.flatMap((s) => s.chips.map((c) => c.code).filter((c): c is string => Boolean(c)))))];
  // A code is always shown with its name: "Cambridge IGCSE Economics (0455)".
  const first = programmes.flatMap((p) => p.subjects.flatMap((sub) => sub.chips.filter((c) => c.code).map((c) => `${c.board} ${p.name} ${sub.name} (${c.code})`)))[0];
  const example = first ?? null;
  const games = [...PLAYABLE].filter((id) => GAMES.some((g) => g.id === id && !g.hidden)).length;
  const items = [
    {
      title: `${programmes.length} programmes, ${codes.length} syllabus codes`,
      body: `${programmes.map((p) => p.name).join(", ")}. Every subject names its board and syllabus${example ? `, for example ${example}` : ""}.`,
    },
    ...(free ? [{ title: "Free to enrol", body: "Every course is free to join while we launch. Enrol and you join a batch with a teacher straight away." }] : []),
    {
      title: "Help with doubts",
      body: ai
        ? "Ask a question on any lesson. An answer in simple words from your course's own material usually appears within a minute, and your teacher checks it or replies."
        : "Ask a question on any lesson and your teacher replies in the same thread.",
    },
    { title: "Brain Arena", body: `${games} games for Economics, Business and Accounting: play alone, take on a friend live, earn XP and badges.` },
    {
      title: "Practice in the real exam format",
      body: `Quizzes and tests follow each board's paper structure, marks and command words${bankQuestions >= 100 ? `, with a bank of ${bankQuestions.toLocaleString("en-IN")} questions from past exam papers` : ""}.`,
    },
  ];
  return (
    <>
      <p className="mt-3 max-w-2xl text-body text-ink/80">Reviews from our students will appear here once they&apos;ve finished their first lessons. Meanwhile, here&apos;s what you get.</p>
      <Reveal as="ul" stagger={0.08} className="mt-8 grid gap-4 md:mt-10 md:grid-cols-2 md:gap-6 xl:grid-cols-3">
        {items.map((x) => (
          <li key={x.title} className="lift rounded-[28px] bg-surface p-6 ring-1 ring-ink/6">
            <span aria-hidden className="block h-1.5 w-12 rounded-full bg-brand" />
            <h3 className="mt-4 font-display text-xl font-semibold text-ink">{x.title}</h3>
            <p className="mt-2 text-sm text-ink/80">{x.body}</p>
          </li>
        ))}
      </Reveal>
    </>
  );
}
