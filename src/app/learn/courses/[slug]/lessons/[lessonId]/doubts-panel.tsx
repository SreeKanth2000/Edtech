"use client";

import { useState, useTransition } from "react";
import Link from "@/components/app-link";
import { myLessonDoubts, postDoubt, type LessonDoubt } from "@/app/learn/doubts/actions";
import { When } from "@/components/when";

type Doubt = LessonDoubt;

export function DoubtsPanel({
  lessonId,
  courseId,
}: {
  lessonId: string;
  courseId: string;
  studentId: string;
}) {
  const [doubts, setDoubts] = useState<Doubt[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [question, setQuestion] = useState("");
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");

  const load = async () => {
    if (loaded) return;
    setDoubts(await myLessonDoubts(lessonId));
    setLoaded(true);
  };

  const submit = () => {
    if (!question.trim()) return;
    setError("");
    startTransition(async () => {
      const res = await postDoubt({ courseId, lessonId, question: question.trim(), uploadId: "", files: [] });
      if (!res.ok) { setError(res.error); return; }
      setQuestion("");
      setLoaded(false);
      await load();
    });
  };

  return (
    <section className="rounded-2xl border border-line bg-surface p-6 space-y-4">
      <h2 className="font-semibold text-lg">Doubts</h2>

      {/* Ask a doubt */}
      <div className="space-y-2">
        <textarea
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask your teacher a question about this lesson…"
          rows={3}
          className="w-full rounded-xl border border-line bg-bg px-4 py-3 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-brand"
        />
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button
          onClick={submit}
          disabled={isPending || !question.trim()}
          className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-40 hover:bg-brand/90 transition"
        >
          {isPending ? "Posting…" : "Post doubt"}
        </button>
      </div>

      {/* Load existing doubts */}
      {!loaded && (
        <button onClick={load} className="text-sm text-brand-strong hover:underline">
          Show my previous doubts
        </button>
      )}

      {loaded && doubts.length === 0 && (
        <p className="text-sm text-muted">No doubts posted for this lesson yet.</p>
      )}

      {doubts.map((d) => (
        <div key={d.id} className="rounded-xl border border-line p-4 space-y-2">
          <p className="text-sm font-medium">{d.question}</p>
          <p className="text-xs text-muted">
            <When date={d.created_at} /> ·{" "}
            <span className={d.status === "open" ? "font-semibold text-ink" : "text-brand-strong"}>
              {d.status === "open" ? (d.ai_state === "answered" ? "AI answered · your teacher will check it" : "Waiting for teacher") : d.status === "answered" ? "Answered" : "Closed"}
            </span>
            {" · "}
            <Link href={`/learn/doubts?course=${courseId}&lesson=${lessonId}`} className="text-brand-strong hover:underline">
              Open thread
            </Link>
          </p>
          {d.ai_answer && (
            <div className="ml-4 border-l-2 border-brand/30 pl-3">
              <p className="text-xs font-semibold text-brand-strong">AI answer{d.ai_state === "approved" ? " · checked by your teacher" : ""}</p>
              <p className="text-sm whitespace-pre-wrap">{d.ai_answer}</p>
            </div>
          )}
          {d.doubt_replies.map((r) => (
            <div key={r.id} className="ml-4 border-l-2 border-brand/30 pl-3">
              <p className="text-xs font-semibold text-brand-strong">
                {r.author || "Teacher"}
              </p>
              <p className="text-sm">{r.body}</p>
            </div>
          ))}
        </div>
      ))}
    </section>
  );
}
