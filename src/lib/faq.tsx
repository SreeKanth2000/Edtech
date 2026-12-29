import Link from "@/components/app-link";
import type { ReactNode } from "react";
import type { MenuProgramme } from "@/lib/programmes";

/*
 * The FAQ, written from how the site works today. One source for the FAQ page
 * and the homepage (which shows the questions marked `home`). Anything not
 * decided yet (prices, refunds, certificates) links to its policy page.
 */

export type FaqItem = { q: string; a: ReactNode; home?: boolean };
export type FaqSection = { id: string; title: string; items: FaqItem[] };

const link = "link-draw font-semibold text-brand-strong";
const A = ({ href, children }: { href: string; children: ReactNode }) => (
  <Link href={href} className={link}>
    {children}
  </Link>
);

/** "Economics (Cambridge 0455, Edexcel 4EC1)". */
function subjectLine(s: MenuProgramme["subjects"][number]) {
  const chips = s.chips.map((c) => [c.board, c.code].filter(Boolean).join(" ")).filter(Boolean);
  return chips.length ? `${s.name} (${chips.join(", ")})` : s.name;
}

export function faqSections({ programmes, free, ai }: { programmes: MenuProgramme[]; free: boolean; ai: boolean }): FaqSection[] {
  return [
    {
      id: "courses",
      title: "Programmes and subjects",
      items: [
        {
          q: "Which programmes and subjects do you teach?",
          home: true,
          a: (
            <>
              Economics, Business and Accounting for {programmes.length} programmes:
              <span className="mt-2 block space-y-1">
                {programmes.map((p) => (
                  <span key={p.id} className="block">
                    <strong className="text-ink">{p.name}</strong>: {p.subjects.map(subjectLine).join("; ")}.
                  </span>
                ))}
              </span>
              <span className="mt-2 block">
                Each subject has its own page with the syllabus, papers and levels. See <A href="/courses">all courses</A>.
              </span>
            </>
          ),
        },
        {
          q: "Which syllabus version and level does a course follow?",
          a: "Every subject page names its exam board, syllabus code, the syllabus years it covers and its levels (for example SL or HL, AS Level or the full A Level). Pick the board and level there before you enrol.",
        },
      ],
    },
    {
      id: "joining",
      title: "Signing up and enrolling",
      items: [
        {
          q: "How do I sign up?",
          home: true,
          a: (
            <>
              <A href="/signup">Create an account</A> with your email address and a password, or continue with Google. We ask for your name, mobile number, school, grade, syllabus and city so your teacher knows who you are.
            </>
          ),
        },
        {
          q: "How do I enrol in a course?",
          home: true,
          a: "Open Courses, choose your programme and subject, then press Enrol. You land on your dashboard with the course added, already placed in a batch with a teacher.",
        },
        free
          ? {
              q: "Do I have to pay?",
              home: true,
              a: (
                <>
                  Not for now: every course is free to join while we launch. When prices are set they will be on our <A href="/pricing">pricing page</A> first.
                </>
              ),
            }
          : {
              q: "How much does a course cost?",
              home: true,
              a: (
                <>
                  Each subject page shows its price. See our <A href="/pricing">pricing page</A> for the details.
                </>
              ),
            },
        {
          q: "What about refunds and certificates?",
          a: (
            <>
              These aren&apos;t decided yet. Our <A href="/refunds">refund policy</A> and <A href="/terms">terms of use</A> will set them out; nothing is charged while enrolment is free.
            </>
          ),
        },
      ],
    },
    {
      id: "batches",
      title: "Batches and teachers",
      items: [
        {
          q: "What is a batch?",
          home: true,
          a: "The group of students you study a course with, named after the course, for example “IB Economics HL – Batch 1”. Each batch has a teacher, who shares resources, posts assignments, marks your work and answers your doubts. Your teacher or an admin can move you to another batch of the same course.",
        },
        {
          q: "Can my teacher see my details?",
          a: "Your teachers see what they need to teach you: your name, school, grade, contact details and your work in their courses. Other students never see them.",
        },
      ],
    },
    {
      id: "lessons",
      title: "Lessons and resources",
      items: [
        {
          q: "Where are my lessons and notes?",
          a: "Open a course from your dashboard. Lessons are listed by chapter. Notes, worksheets and other resources your teacher shares appear inside the lesson they belong to, ready to view or download. Your dashboard shows how many new resources each course has.",
        },
        {
          q: "Can I study at my own pace?",
          a: "Yes. Lessons and resources are there whenever you are. Assignments are the exception: each one has the open and close times your teacher sets.",
        },
      ],
    },
    {
      id: "assignments",
      title: "Assignments and results",
      items: [
        {
          q: "How do quizzes, tests and assessments work?",
          home: true,
          a: "Your teacher posts them to your batch with an opening and closing time, and sometimes a time limit. You'll find them under Assignments. You answer one question at a time and submit once. Questions and options come in a different order for each student.",
        },
        {
          q: "When do I see my marks and the corrected sheet?",
          home: true,
          a: "Your overall mark appears as soon as you submit. The corrected sheet, with each answer marked, the right answers, marks per question and feedback, opens when your teacher releases it for your batch, or when the assignment closes for everyone, whichever comes first. Your teacher checks every mark and may change it; the final mark stays in Assignments.",
        },
        {
          q: "Who marks written answers?",
          a: ai
            ? "The AI marks written answers against the mark scheme straight away, and your teacher can review and change any mark. You can also upload photos of handwritten answers."
            : "Your teacher marks written answers against the mark scheme. You can also upload photos of handwritten answers.",
        },
      ],
    },
    {
      id: "doubts",
      title: "Doubts",
      items: [
        {
          q: "How do I ask a doubt?",
          home: true,
          a: ai
            ? "Go to Doubts, pick the course (and lesson if you like), write your question and add a photo if it helps. An AI answer, written in simple words from your course's own material, usually appears within a minute, marked as checked or still to be checked by your teacher. If the course material doesn't cover it, the AI doesn't guess: your doubt waits for your teacher, who replies in the same thread."
            : "Go to Doubts, pick the course (and lesson if you like), write your question and add a photo if it helps. Your teacher replies in the same thread.",
        },
        {
          q: "Can I ask a follow-up?",
          a: "Yes. Reply in the same doubt and it goes back to your teacher as waiting.",
        },
      ],
    },
    {
      id: "arena",
      title: "Brain Arena",
      items: [
        {
          q: "What is Brain Arena?",
          home: true,
          a: "Games for Economics, Business and Accounting inside your dashboard. Every game earns XP and coins towards your level, streaks and badges, and the weekly leaderboard shows your gamer tag, not your name. Games your teacher posts as missions also count as assignment marks; games you choose yourself never do.",
        },
        {
          q: "How do I play with a friend?",
          a: "Choose “Play with a friend” on a game to get an invite link. Your friend signs in (or creates a free account) and joins you live. Only preset reactions can be sent, no chat. You can turn off invites in your gamer profile.",
        },
      ],
    },
    {
      id: "help",
      title: "Account, devices and privacy",
      items: [
        {
          q: "Which devices can I use?",
          a: "Any phone, tablet or computer with an up-to-date browser. There's nothing to install. Sound in Brain Arena is off until you turn it on.",
        },
        {
          q: "I forgot my password.",
          a: (
            <>
              Press “Forgot password?” on the <A href="/login">sign-in page</A> and we&apos;ll email you a link to set a new one. If you signed up with Google, continue with Google instead. You can update your details on your Profile page.
            </>
          ),
        },
        {
          q: "How do you use my personal details?",
          a: (
            <>
              Only you, your teachers and our admins can see them. Reviews show just your first name and course. Read our <A href="/privacy">privacy policy</A>.
            </>
          ),
        },
        {
          q: "How do I contact you?",
          home: true,
          a: (
            <>
              Use our <A href="/contact">contact page</A>. Questions about a course are best asked as a doubt, so your teacher sees them.
            </>
          ),
        },
      ],
    },
  ];
}
