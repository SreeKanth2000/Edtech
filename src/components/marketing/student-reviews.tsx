import { count } from "drizzle-orm";
import { getDb, t } from "@/db";
import {
  publicReviews,
  reviewSummary,
  type PublicReview,
} from "@/lib/data/reviews";
import type { MenuProgramme } from "@/lib/programmes";
import { GAMES } from "@/lib/arena/games";
import { PLAYABLE } from "@/lib/arena/playable";
import { Reveal, SplitHeading } from "./reveal";

/**
 * "What our students say": real reviews only. Students review a course from their
 * dashboard; an admin approves each one before it appears here. Until there's an
 * approved review, the section shows facts about the site instead (all from live data).
 */
export async function StudentReviews({
  programmes,
  free,
  ai,
}: {
  programmes: MenuProgramme[];
  free: boolean;
  ai: boolean;
}) {
  let reviews: PublicReview[] = [];
  let summary = { count: 0, average: 0 };
  let bankQuestions = 0;
  try {
    const db = getDb();
    [reviews, summary, bankQuestions] = await Promise.all([
      publicReviews(db, 6),
      reviewSummary(db),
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
    <section
      id="reviews"
      className="relative z-10 scroll-mt-20 overflow-hidden bg-bg"
    >
      {/* Soft colour behind the floating cards. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute -top-24 left-[8%] size-80 rounded-full bg-brand/10 blur-3xl" />
        <div className="absolute right-[6%] bottom-0 size-96 rounded-full bg-mint/12 blur-3xl" />
        <div className="absolute top-1/3 right-1/3 size-64 rounded-full bg-accent/15 blur-3xl" />
      </div>
      <div className="container-site section-pad-compact pb-24 md:pb-32">
        <SplitHeading
          text={
            reviews.length
              ? "What our students *s*ay."
              : "Why students *c*hoose us."
          }
          className="font-display text-h2 font-semibold tracking-tight text-ink"
        />
        {reviews.length > 0 ? (
          <Reviews reviews={reviews} summary={summary} />
        ) : (
          <TrustSignals
            programmes={programmes}
            free={free}
            ai={ai}
            bankQuestions={bankQuestions}
          />
        )}
      </div>
    </section>
  );
}

const GRID =
  "float-grid mt-10 grid gap-5 md:mt-12 md:grid-cols-2 md:gap-7 xl:grid-cols-3 items-start";
const CARD =
  "float-card rounded-[28px] bg-surface/90 p-6 ring-1 ring-ink/6 backdrop-blur-sm md:p-7";
const TINTS = [
  "bg-brand text-white",
  "bg-coral text-white",
  "bg-mint text-ink",
  "bg-accent text-ink",
];

/** Gold stars with half stars: 4.5 shows four full stars and a half. */
function Stars({
  rating,
  size = "text-lg",
}: {
  rating: number;
  size?: string;
}) {
  return (
    <span
      role="img"
      aria-label={`${rating} out of 5 stars`}
      className={`inline-flex gap-0.5 leading-none ${size}`}
    >
      {[0, 1, 2, 3, 4].map((i) => {
        const fill = Math.max(0, Math.min(1, rating - i));
        return (
          <span key={i} aria-hidden className="relative inline-block">
            <span className="text-ink/12">★</span>
            <span
              className="absolute inset-0 overflow-hidden text-[#f5b301]"
              style={{ width: `${fill * 100}%` }}
            >
              ★
            </span>
          </span>
        );
      })}
    </span>
  );
}

function Avatar({
  name,
  photo,
  i,
}: {
  name: string;
  photo: string | null;
  i: number;
}) {
  if (photo)
    return (
      // eslint-disable-next-line @next/next/no-img-element -- the student's own uploaded picture
      <img
        src={photo}
        alt=""
        className="size-12 rounded-full object-cover ring-2 ring-surface"
      />
    );
  return (
    <span
      aria-hidden
      className={`grid size-12 place-items-center rounded-full font-display text-lg font-semibold ring-2 ring-surface ${TINTS[i % TINTS.length]}`}
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

function Reviews({
  reviews,
  summary,
}: {
  reviews: PublicReview[];
  summary: { count: number; average: number };
}) {
  return (
    <>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="flex items-center gap-2 font-display text-lg font-semibold text-ink">
          <Stars rating={summary.average} />
          <span className="tabular-nums">{summary.average.toFixed(1)} / 5</span>
        </p>
        <p className="text-sm text-muted">
          from {summary.count} review{summary.count === 1 ? "" : "s"} by
          students on our courses, each checked by us before it appears here.
        </p>
      </div>
      <Reveal as="ul" stagger={0.08} className={GRID}>
        {reviews.map((r, i) => (
          <li key={r.id}>
            <div className="float-slot">
              <figure
                className={`${CARD} flex flex-col`}
                style={{ "--i": i } as React.CSSProperties}
              >
                <span
                  aria-hidden
                  className="absolute top-4 right-6 font-display text-6xl leading-none text-brand/15"
                >
                  “
                </span>
                <div className="flex items-center gap-3">
                  <Avatar name={r.firstName} photo={r.photoUrl} i={i} />
                  <figcaption className="min-w-0">
                    <p className="font-display font-semibold text-ink">
                      {r.firstName}
                    </p>
                    <p className="truncate text-xs text-muted">
                      {r.courseLabel}
                    </p>
                  </figcaption>
                </div>
                <Stars rating={r.rating} size="mt-4 text-base" />
                <blockquote className="mt-3 flex-1 text-body leading-relaxed text-ink/85">
                  {r.body}
                </blockquote>
                {r.badges.length > 1 && (
                  <ul
                    className="mt-5 flex flex-wrap gap-1.5"
                    aria-label="Earned in the app"
                  >
                    {r.badges.slice(1).map((b) => (
                      <li
                        key={b}
                        className="rounded-full bg-accent/25 px-2.5 py-0.5 text-xs font-semibold text-ink"
                      >
                        <span aria-hidden>★ </span>
                        {b}
                      </li>
                    ))}
                  </ul>
                )}
              </figure>
            </div>
          </li>
        ))}
      </Reveal>
    </>
  );
}

type IconName = "book" | "gift" | "chat" | "game" | "paper";
const PATHS: Record<IconName, string> = {
  book: "M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5zM4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5",
  gift: "M3 10h18v4H3zM5 14h14v7H5zM12 10v11M12 10S10.5 5 8 5a2 2 0 0 0 0 4h4m0 1s1.5-5 4-5a2 2 0 0 1 0 4h-4",
  chat: "M4 5h16v11H9l-5 4z",
  game: "M6 9h12a4 4 0 0 1 0 8c-1.6 0-2.4-1-3-2H9c-.6 1-1.4 2-3 2a4 4 0 0 1 0-8zM8 11v4M6 13h4M16 12h.01M18 14h.01",
  paper: "M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6",
};
function Icon({ name }: { name: IconName }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-6"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

/** True statements about what the site offers today, worked out from the catalogue and the app. */
function TrustSignals({
  programmes,
  free,
  ai,
  bankQuestions,
}: {
  programmes: MenuProgramme[];
  free: boolean;
  ai: boolean;
  bankQuestions: number;
}) {
  const codes = [
    ...new Set(
      programmes.flatMap((p) =>
        p.subjects.flatMap((s) =>
          s.chips.map((c) => c.code).filter((c): c is string => Boolean(c)),
        ),
      ),
    ),
  ];
  // A code is always shown with its name: "Cambridge IGCSE Economics (0455)".
  const first = programmes.flatMap((p) =>
    p.subjects.flatMap((sub) =>
      sub.chips
        .filter((c) => c.code)
        .map((c) => `${c.board} ${p.name} ${sub.name} (${c.code})`),
    ),
  )[0];
  const example = first ?? null;
  const games = [...PLAYABLE].filter((id) =>
    GAMES.some((g) => g.id === id && !g.hidden),
  ).length;
  const items: { icon: IconName; title: string; body: string }[] = [
    {
      icon: "book",
      title: `${programmes.length} programmes, ${codes.length} syllabus codes`,
      body: `${programmes.map((p) => p.name).join(", ")}. Every subject names its board and syllabus${example ? `, for example ${example}` : ""}.`,
    },
    ...(free
      ? [
          {
            icon: "gift" as const,
            title: "Free to enrol",
            body: "Every course is free to join while we launch. Enrol and you join a batch with a teacher straight away.",
          },
        ]
      : []),
    {
      icon: "chat",
      title: "Help with doubts",
      body: ai
        ? "Ask a question on any lesson. An answer in simple words from your course's own material usually appears within a minute, and your teacher checks it or replies."
        : "Ask a question on any lesson and your teacher replies in the same thread.",
    },
    {
      icon: "game",
      title: "Brain Arena",
      body: `${games} games for Economics, Business and Accounting: play alone, take on a friend live, earn XP and badges.`,
    },
    {
      icon: "paper",
      title: "Practice in the real exam format",
      body: `Quizzes and tests follow each board's paper structure, marks and command words${bankQuestions >= 100 ? `, with a bank of ${bankQuestions.toLocaleString("en-IN")} questions from past exam papers` : ""}.`,
    },
  ];
  return (
    <>
      <p className="mt-3 max-w-2xl text-body text-ink/80">
        Reviews from our students will appear here once they&apos;ve finished
        their first lessons. Meanwhile, here&apos;s what you get.
      </p>
      <Reveal as="ul" stagger={0.08} className={GRID}>
        {items.map((x, i) => (
          <li key={x.title}>
            <div className="float-slot">
              <div className={CARD} style={{ "--i": i } as React.CSSProperties}>
                <div className="flex items-center gap-3">
                  <span
                    aria-hidden
                    className={`grid size-12 shrink-0 place-items-center rounded-2xl ${TINTS[i % TINTS.length]}`}
                  >
                    <Icon name={x.icon} />
                  </span>
                  <h3 className="font-display text-lg font-semibold leading-snug text-ink">
                    {x.title}
                  </h3>
                </div>
                <p className="mt-4 text-sm leading-relaxed text-ink/80">
                  {x.body}
                </p>
              </div>
            </div>
          </li>
        ))}
      </Reveal>
    </>
  );
}
