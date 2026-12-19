"use client";

import { useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";

type Reply = { id: string; body: string; created_at: string; profiles: { full_name: string }[] | { full_name: string } | null };
type Doubt = { id: string; question: string; status: string; created_at: string; doubt_replies: Reply[] };

export function DoubtsPanel({
  lessonId,
  courseId,
  studentId,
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
    const supabase = createClient();
    const { data } = await supabase
      .from("doubts")
      .select("id, question, status, created_at, doubt_replies(id, body, created_at, profiles(full_name))")
      .eq("lesson_id", lessonId)
      .eq("student_id", studentId)
      .order("created_at", { ascending: false });
    setDoubts((data as unknown as Doubt[]) ?? []);
    setLoaded(true);
  };

  const submit = () => {
    if (!question.trim()) return;
    setError("");
    startTransition(async () => {
      const supabase = createClient();
      const { error: err } = await supabase.from("doubts").insert({
        lesson_id: lessonId,
        course_id: courseId,
        student_id: studentId,
        question: question.trim(),
      });
      if (err) { setError(err.message); return; }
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
            {new Date(d.created_at).toLocaleDateString()} ·{" "}
            <span className={d.status === "open" ? "text-amber-600" : "text-brand-strong"}>{d.status}</span>
          </p>
          {d.doubt_replies.map((r) => (
            <div key={r.id} className="ml-4 border-l-2 border-brand/30 pl-3">
              <p className="text-xs font-semibold text-brand-strong">
                {(Array.isArray(r.profiles) ? r.profiles[0]?.full_name : r.profiles?.full_name) ?? "Teacher"}
              </p>
              <p className="text-sm">{r.body}</p>
            </div>
          ))}
        </div>
      ))}
    </section>
  );
}
