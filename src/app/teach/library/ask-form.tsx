"use client";

import { useState, useTransition } from "react";
import { askLibrary, openSource, type AskResult, type Reference } from "./actions";

const input = "rounded-xl border border-line bg-bg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand";

type Answer = Extract<AskResult, { ok: true }>;

export function AskForm({
  subjects,
  grades,
  aiReady,
  hasResources,
  remaining: initialRemaining,
  limit,
}: {
  subjects: string[];
  grades: string[];
  aiReady: boolean;
  hasResources: boolean;
  remaining: number;
  limit: number;
}) {
  const [question, setQuestion] = useState("");
  const [subject, setSubject] = useState("");
  const [grade, setGrade] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [asked, setAsked] = useState("");
  const [error, setError] = useState("");
  const [remaining, setRemaining] = useState(initialRemaining);
  const [isPending, startTransition] = useTransition();

  const ask = () => {
    setError("");
    if (question.trim().length < 3) return setError("Type a question.");
    startTransition(async () => {
      try {
        const res = await askLibrary({ question, subject, grade });
        if (!res.ok) return setError(res.error);
        setAnswer(res);
        setAsked(question.trim());
        if (res.remaining !== null) setRemaining(res.remaining);
      } catch {
        setError("Something went wrong. Please try again.");
      }
    });
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-line bg-surface p-6 space-y-4">
        <div className="space-y-1">
          <label className="text-sm font-medium">Your question</label>
          <textarea
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && (e.metaKey || e.ctrlKey) && ask()}
            rows={3}
            maxLength={1000}
            placeholder="e.g. What determines the price elasticity of demand?"
            className={`w-full resize-none ${input}`}
          />
        </div>
        <div className="flex flex-wrap gap-3">
          <select value={subject} onChange={(e) => setSubject(e.target.value)} className={input} aria-label="Subject">
            <option value="">All subjects</option>
            {subjects.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <select value={grade} onChange={(e) => setGrade(e.target.value)} className={input} aria-label="Grade">
            <option value="">All grades</option>
            {grades.map((g) => (
              <option key={g} value={g}>{g}</option>
            ))}
          </select>
        </div>

        {!aiReady && <p className="text-sm text-muted">AI generation isn&apos;t set up yet.</p>}
        {aiReady && !hasResources && (
          <p className="text-sm text-muted">The library is empty. An admin needs to upload resources first.</p>
        )}
        {error && <p className="text-sm text-red-600">{error}</p>}

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={ask}
            disabled={isPending || !aiReady || remaining <= 0}
            className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-40 hover:bg-brand/90 transition"
          >
            {isPending ? "Searching the library…" : "Ask"}
          </button>
          {aiReady && (
            <span className="text-xs text-muted">
              {remaining} of {limit} questions left today
            </span>
          )}
        </div>
      </div>

      {answer && <AnswerView question={asked} answer={answer} />}
    </div>
  );
}

function AnswerView({ question, answer }: { question: string; answer: Answer }) {
  const byRef = new Map(answer.references.map((r) => [r.ref, r]));
  return (
    <div className="rounded-2xl border border-line bg-surface p-6 space-y-4">
      <p className="text-sm text-muted">{question}</p>

      {answer.claims.length > 0 && (
        <ul className="space-y-3">
          {answer.claims.map((c, i) => (
            <li key={i} className="text-sm leading-relaxed">
              {c.text}{" "}
              {c.refs.map((ref) => {
                const r = byRef.get(ref);
                return r ? <SourceLink key={ref} reference={r} /> : null;
              })}
            </li>
          ))}
        </ul>
      )}

      {!answer.covered && (
        <p className="rounded-xl bg-line/30 px-3 py-2 text-sm">
          {answer.claims.length > 0 ? "The library only partly covers this question. " : "The library doesn't cover this question. "}
          {answer.reason}
        </p>
      )}

      {answer.references.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold">Sources</h3>
          <ul className="mt-1 space-y-1">
            {answer.references.map((r) => (
              <li key={r.ref} className="text-sm">
                <SourceLink reference={r} long />
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-xs text-muted">Answered by AI from the library passages above only. Check important points in the source.</p>
    </div>
  );
}

/** Opens the source file at the cited page through a short-lived signed link. */
function SourceLink({ reference: r, long = false }: { reference: Reference; long?: boolean }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const open = async () => {
    setError("");
    setBusy(true);
    // Open the tab now (inside the click) so pop-up blockers allow it, then point it at the file.
    const tab = window.open("", "_blank");
    try {
      const res = await openSource(r.resourceId, r.page);
      if (!res.ok) {
        tab?.close();
        return setError(res.error);
      }
      if (tab) {
        tab.opener = null;
        tab.location.href = res.url;
      } else {
        window.location.href = res.url;
      }
    } catch {
      tab?.close();
      setError("Couldn't open the file.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="inline-flex flex-col">
      <button
        onClick={open}
        disabled={busy}
        className="text-xs font-semibold text-brand-strong hover:underline disabled:opacity-40"
      >
        [{r.title}, p. {r.page}]{long ? " ↗" : ""}
      </button>
      {error && <span className="text-xs text-red-600">{error}</span>}
    </span>
  );
}
