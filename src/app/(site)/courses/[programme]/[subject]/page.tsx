import type { Metadata } from "next";
import Link from "@/components/app-link";
import { notFound } from "next/navigation";
import { Suspense, ViewTransition } from "react";
import { Accent } from "@/components/marketing/accent";
import { SubjectArt } from "@/components/marketing/subject-art";
import { allSubjectPaths, getSubjectPage } from "@/lib/programmes";
import { isFreeEnrolment } from "@/lib/enrolment-mode";
import { SubjectDetail } from "./subject-detail";

type Params = { programme: string; subject: string };

// Pages are built for every programme/subject in the catalogue and refreshed hourly;
// a subject added later in the database renders on first visit (dynamicParams).
export const revalidate = 3600;

export async function generateStaticParams() {
  return allSubjectPaths();
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { programme, subject } = await params;
  const page = await getSubjectPage(programme, subject);
  if (!page) return {};
  const boards = page.boards.map((b) => b.shortName).join(" and ");
  return {
    title: `${page.programme.name} ${page.subject.name}`,
    description: `${page.programme.name} ${page.subject.name} online (${boards}): video lessons, notes, quizzes, past papers and mock exams.`,
  };
}

export default async function SubjectPage({ params }: { params: Promise<Params> }) {
  const { programme: programmeId, subject: subjectId } = await params;
  const page = await getSubjectPage(programmeId, subjectId);
  if (!page) notFound();
  const { programme, subject, offerings, boards, related } = page;
  const signupHref = `/signup?next=${encodeURIComponent(`/courses/${programmeId}/${subjectId}`)}`;
  const title = `*${subject.name[0]}*${subject.name.slice(1)}`;

  return (
    <div style={{ "--accent": programme.accent } as React.CSSProperties}>
      {/* Hero */}
      <section className="relative overflow-hidden pt-[clamp(112px,14vw,160px)] pb-12">
        <div aria-hidden className="pointer-events-none absolute -top-40 -right-40 size-[36rem] rounded-full bg-[color-mix(in_oklab,var(--accent)_22%,transparent)] blur-3xl" />
        <div className="container-site relative grid items-center gap-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
          <div>
            <nav aria-label="Breadcrumb" className="rise-in text-sm text-muted">
              <Link href="/courses" className="link-draw font-semibold">
                Courses
              </Link>
              <span aria-hidden className="mx-2">
                /
              </span>
              <span>{programme.name}</span>
            </nav>
            <p className="rise-in mt-6 inline-flex items-center gap-2 rounded-full bg-surface/80 px-4 py-2 font-display text-sm font-semibold ring-1 ring-ink/8 [--i:1]">
              <span className="size-2.5 rounded-full bg-[var(--accent)]" />
              {programme.name}
              {programme.ageRange && <span className="font-medium text-muted">· Ages {programme.ageRange}</span>}
            </p>
            <h1 className="mt-5 font-display text-display font-semibold tracking-tight">
              <ViewTransition name={`subject-${programmeId}-${subjectId}`} share="morph">
                <span className="inline-block">
                  <Accent text={title} />
                </span>
              </ViewTransition>
            </h1>
            <p className="rise-in mt-5 max-w-xl text-body text-muted [--i:2]">
              {programme.name} {subject.name} with {boards.map((b) => b.name).join(" or ")}: short video lessons, notes, quizzes,
              past papers and mock exams, mapped to the syllabus.
            </p>
          </div>
          <SubjectArt subjectId={subjectId} accent={programme.accent} className="mx-auto w-full max-w-[420px] lg:mr-0" />
        </div>
      </section>

      {/* Board, level and the details that follow them */}
      <section className="container-site pb-20">
        <Suspense>
          <SubjectDetail offerings={offerings} boards={boards} accent={programme.accent} signupHref={signupHref} free={isFreeEnrolment()} />
        </Suspense>
      </section>

      {/* Related */}
      {related.length > 0 && (
        <section className="container-site pb-28" aria-labelledby="related-h">
          <h2 id="related-h" className="font-display text-h3 font-semibold">
            Related courses
          </h2>
          <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {related.map((r) => {
              const [, , rp, rs] = r.href.split("/");
              return (
                <li key={r.href}>
                  <Link
                    href={r.href}
                    style={{ "--accent": r.accent } as React.CSSProperties}
                    className="lift group flex h-full flex-col rounded-2xl bg-surface p-5 ring-1 ring-ink/8 transition-colors hover:ring-[var(--accent)]"
                  >
                    <span className="flex items-center gap-2 text-sm font-semibold text-muted">
                      <span className="size-2.5 rounded-full bg-[var(--accent)]" />
                      {r.programme}
                    </span>
                    <ViewTransition name={`subject-${rp}-${rs}`} share="morph">
                      <span className="mt-2 inline-block font-display text-xl font-semibold">{r.subject}</span>
                    </ViewTransition>
                    <span aria-hidden className="mt-auto pt-4 text-brand-strong transition-transform duration-[var(--dur-ui)] group-hover:translate-x-1">
                      →
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
