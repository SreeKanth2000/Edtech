import type { ReactNode } from "react";
import Link from "@/components/app-link";
import { DoubtAttachments } from "@/components/doubt-attachments";
import { DoubtAiRetry, DoubtAiReview, RefreshWhileAiWorks } from "@/components/doubt-ai-review";
import { DOUBT_STATUS_LABEL, type DoubtAi, type DoubtStatus, type DoubtThread, type ThreadMessage } from "@/lib/data/doubts";
import type { DoubtFiles } from "@/lib/doubt-attachments";
import { When } from "@/components/when";

const STATUS_STYLE: Record<DoubtStatus, string> = {
  open: "bg-accent/25 text-ink",
  answered: "bg-success/15 text-success",
  closed: "bg-line text-muted",
};

export function DoubtStatusChip({ status, ai }: { status: DoubtStatus; ai?: DoubtAi | null }) {
  // An open doubt the AI has answered: the student has an answer, the teacher still has to check it.
  if (status === "open" && ai?.state === "answered") {
    return <span className="shrink-0 rounded-full bg-brand/10 px-2.5 py-0.5 text-xs font-semibold text-brand-strong">AI answered</span>;
  }
  return (
    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_STYLE[status]}`}>
      {status === "open" ? "Waiting for teacher" : DOUBT_STATUS_LABEL[status]}
    </span>
  );
}

/** "AI answer" beside the question: the text, its sources by name (never the files), and whether a teacher checked it. */
function AiAnswer({ d, viewer }: { d: DoubtThread; viewer: "student" | "teacher" }) {
  const ai = d.ai!;
  if (ai.state === "pending" || ai.state === "working") {
    return (
      <div className="flex min-h-20 items-center gap-2 rounded-xl border border-dashed border-brand/30 bg-brand/5 p-3 text-sm text-muted">
        <span aria-hidden className="size-3.5 animate-spin rounded-full border-2 border-brand-strong border-r-transparent" />
        The AI is reading the course resources for an answer…
        <RefreshWhileAiWorks />
      </div>
    );
  }
  if (ai.state !== "answered" && ai.state !== "approved") {
    if (viewer !== "teacher") return null;
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-dashed border-line p-3 text-sm text-muted">
        <span>
          {ai.state === "not_covered"
            ? "The AI couldn't answer this from the course resources. Reply yourself, or add material on it and ask again."
            : "The AI couldn't answer this. Reply yourself, or ask again."}
        </span>
        <DoubtAiRetry doubtId={d.id} />
      </div>
    );
  }
  return (
    <div className="space-y-2 rounded-xl border border-brand/25 bg-brand/5 p-3">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold text-muted">
        <span className="text-brand-strong">AI answer</span>
        {ai.state === "approved" ? (
          <span className="rounded-full bg-success/15 px-2 py-0.5 text-[11px] text-success">
            {ai.edited ? "Corrected" : "Checked"} by {viewer === "teacher" && ai.reviewedBy === d.teacher?.name ? "you" : (ai.reviewedBy ?? "your teacher")}
          </span>
        ) : (
          <span className="rounded-full bg-accent/30 px-2 py-0.5 text-[11px] text-ink">
            {viewer === "student" ? "Your teacher will check this" : "Check this answer"}
          </span>
        )}
      </p>
      <p className="text-sm whitespace-pre-wrap">{ai.answer}</p>
      {ai.sources.length > 0 && (
        <div className="text-xs text-muted">
          <p className="font-semibold">From the course resources</p>
          <ul className="mt-0.5 space-y-0.5">
            {ai.sources.slice(0, 6).map((s, i) => (
              <li key={i}>{[s.title, s.chapter, s.pageLabel].filter(Boolean).join(" · ")}</li>
            ))}
          </ul>
        </div>
      )}
      {viewer === "teacher" && ai.answer && <DoubtAiReview doubtId={d.id} answer={ai.answer} approved={ai.state === "approved"} />}
    </div>
  );
}


function Message({ m, files, mine }: { m: ThreadMessage; files?: DoubtFiles["byReply"][string]; mine: boolean }) {
  return (
    <div
      className={`space-y-2 rounded-xl border p-3 ${
        m.by === "teacher" ? "border-brand/25 bg-brand/5" : "border-line bg-bg"
      }`}
    >
      <p className="text-xs font-semibold text-muted">
        <span className={m.by === "teacher" ? "text-brand-strong" : "text-ink"}>
          {m.by === "teacher" ? (mine ? "Your reply" : `Teacher's reply · ${m.author}`) : mine ? "You" : m.author}
        </span>
        {" · "}
        <When date={m.created_at} />
      </p>
      <p className="text-sm whitespace-pre-wrap">{m.body}</p>
      <DoubtAttachments files={files} />
    </div>
  );
}

/** Whether the AI's answer (or its "working" note) fills the answer column. */
const aiShown = (d: DoubtThread) => Boolean(d.ai && ["pending", "working", "answered", "approved"].includes(d.ai.state));

/**
 * One doubt as a conversation. The question sits on the left with the
 * teacher's answer beside it (stacked on phones); later follow-ups and
 * replies continue underneath, oldest first.
 */
export function DoubtThreadCard({
  d,
  files,
  viewer,
  footer,
}: {
  d: DoubtThread;
  files: DoubtFiles;
  viewer: "student" | "teacher";
  footer?: ReactNode;
}) {
  const firstAnswer = d.messages.findIndex((m) => m.by === "teacher");
  const beforeAnswer = firstAnswer === -1 ? d.messages : d.messages.slice(0, firstAnswer);
  const answer = firstAnswer === -1 ? null : d.messages[firstAnswer];
  const after = firstAnswer === -1 ? [] : d.messages.slice(firstAnswer + 1);
  const mine = (m: ThreadMessage) => (viewer === "student" ? m.by === "student" : m.by === "teacher");

  const where = (
    <>
      {d.course.title}
      {d.lesson ? ` › ${d.lesson.title}` : ""}
    </>
  );

  return (
    <li className="rounded-2xl border border-line bg-surface p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 text-xs text-muted">
          {viewer === "teacher" ? (
            <>
              <span className="font-semibold text-ink">{d.student.name}</span> ·{" "}
              <Link
                href={d.lesson ? `/teach/courses/${d.course.id}/lessons/${d.lesson.id}` : `/teach/courses/${d.course.id}`}
                className="hover:text-ink hover:underline"
              >
                {where}
              </Link>
              {d.batch && <> · {d.batch}</>}
            </>
          ) : (
            <Link
              href={d.lesson ? `/learn/courses/${d.course.slug}/lessons/${d.lesson.id}` : `/learn/courses/${d.course.slug}`}
              className="text-brand-strong hover:underline"
            >
              {where}
            </Link>
          )}
          {viewer === "student" && d.batch && <> · {d.batch}</>}
        </p>
        <DoubtStatusChip status={d.status} ai={d.ai} />
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="space-y-3">
          <div className="space-y-2 rounded-xl border border-line bg-bg p-3">
            <p className="text-xs font-semibold text-muted">
              <span className="text-ink">{viewer === "student" ? "You" : d.student.name}</span> asked · <When date={d.created_at} />
            </p>
            <p className="font-medium whitespace-pre-wrap">{d.question}</p>
            <DoubtAttachments files={files.byDoubt[d.id]} />
          </div>
          {beforeAnswer.map((m) => (
            <Message key={m.id} m={m} files={files.byReply[m.id]} mine={mine(m)} />
          ))}
        </div>

        <div className="space-y-3">
          {d.ai && <AiAnswer d={d} viewer={viewer} />}
          {answer ? (
            <Message m={answer} files={files.byReply[answer.id]} mine={mine(answer)} />
          ) : aiShown(d) ? null : (
            <div className="flex min-h-20 items-center rounded-xl border border-dashed border-line p-3 text-sm text-muted">
              {d.status === "closed"
                ? "Closed without a written answer."
                : d.teacher
                  ? viewer === "student"
                    ? `Waiting for teacher (${d.teacher.name}).`
                    : d.ai?.state === "not_covered"
                      ? "Waiting for you: the course resources don't cover this, so the AI didn't answer."
                      : d.ai?.state === "unavailable"
                        ? "Waiting for you: AI wasn't available for this doubt."
                        : "Waiting for you."
                  : "Awaiting a teacher. We'll route this as soon as one is assigned."}
            </div>
          )}
        </div>
      </div>

      {after.length > 0 && (
        <div className="space-y-3 border-t border-line pt-4">
          {after.map((m) => (
            <div key={m.id} className={m.by === "teacher" ? "md:ml-[calc(50%+0.375rem)]" : "md:mr-[calc(50%+0.375rem)]"}>
              <Message m={m} files={files.byReply[m.id]} mine={mine(m)} />
            </div>
          ))}
        </div>
      )}

      {footer}
    </li>
  );
}
