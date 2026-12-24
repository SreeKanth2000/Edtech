import type { ReactNode } from "react";
import Link from "@/components/app-link";
import { DoubtAttachments } from "@/components/doubt-attachments";
import { DOUBT_STATUS_LABEL, type DoubtStatus, type DoubtThread, type ThreadMessage } from "@/lib/data/doubts";
import type { DoubtFiles } from "@/lib/doubt-attachments";

const STATUS_STYLE: Record<DoubtStatus, string> = {
  open: "bg-accent/25 text-ink",
  answered: "bg-success/15 text-success",
  closed: "bg-line text-muted",
};

export function DoubtStatusChip({ status }: { status: DoubtStatus }) {
  return (
    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_STYLE[status]}`}>
      {DOUBT_STATUS_LABEL[status]}
    </span>
  );
}

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

function Message({ m, files, mine }: { m: ThreadMessage; files?: DoubtFiles["byReply"][string]; mine: boolean }) {
  return (
    <div
      className={`space-y-2 rounded-xl border p-3 ${
        m.by === "teacher" ? "border-brand/25 bg-brand/5" : "border-line bg-bg"
      }`}
    >
      <p className="text-xs font-semibold text-muted">
        <span className={m.by === "teacher" ? "text-brand-strong" : "text-ink"}>{mine ? "You" : m.author}</span>
        {" · "}
        {when(m.created_at)}
      </p>
      <p className="text-sm whitespace-pre-wrap">{m.body}</p>
      <DoubtAttachments files={files} />
    </div>
  );
}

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
        <DoubtStatusChip status={d.status} />
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="space-y-3">
          <div className="space-y-2 rounded-xl border border-line bg-bg p-3">
            <p className="text-xs font-semibold text-muted">
              <span className="text-ink">{viewer === "student" ? "You" : d.student.name}</span> asked · {when(d.created_at)}
            </p>
            <p className="font-medium whitespace-pre-wrap">{d.question}</p>
            <DoubtAttachments files={files.byDoubt[d.id]} />
          </div>
          {beforeAnswer.map((m) => (
            <Message key={m.id} m={m} files={files.byReply[m.id]} mine={mine(m)} />
          ))}
        </div>

        <div>
          {answer ? (
            <Message m={answer} files={files.byReply[answer.id]} mine={mine(answer)} />
          ) : (
            <div className="flex h-full min-h-20 items-center rounded-xl border border-dashed border-line p-3 text-sm text-muted">
              {d.status === "closed"
                ? "Closed without a written answer."
                : d.teacher
                  ? viewer === "student"
                    ? `Waiting for ${d.teacher.name} to answer.`
                    : "Not answered yet."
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
