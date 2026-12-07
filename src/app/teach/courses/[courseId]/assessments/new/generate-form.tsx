"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createAssessment, generateAssessment } from "../actions";

type Section = { id: string; title: string; lessons: { id: string; title: string; kind: string; hasText: boolean }[] };
type QType = "mcq" | "true_false" | "short_answer";

const TYPE_LABELS: Record<QType, string> = { mcq: "Multiple choice", true_false: "True / false", short_answer: "Short answer" };
const input = "rounded-xl border border-line bg-bg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand";

export function GenerateForm({
  courseId,
  sections,
  batches,
  aiReady,
  initialChapterId,
}: {
  courseId: string;
  sections: Section[];
  batches: { id: string; name: string }[];
  aiReady: boolean;
  initialChapterId: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"" | "generate" | "create">("");

  const [chapterId, setChapterId] = useState(initialChapterId);
  const section = sections.find((s) => s.id === chapterId);
  const [lessonIds, setLessonIds] = useState<string[]>(() => (section?.lessons ?? []).filter((l) => l.hasText).map((l) => l.id));
  const [kind, setKind] = useState<"quiz" | "test">("quiz");
  const [title, setTitle] = useState("");
  const [count, setCount] = useState(10);
  const [types, setTypes] = useState<QType[]>(["mcq"]);
  const [mix, setMix] = useState({ easy: 40, medium: 40, hard: 20 });
  const [batchId, setBatchId] = useState("");

  const mixTotal = mix.easy + mix.medium + mix.hard;

  const pickSection = (id: string) => {
    setChapterId(id);
    setLessonIds((sections.find((s) => s.id === id)?.lessons ?? []).filter((l) => l.hasText).map((l) => l.id));
  };
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const submit = () => {
    setError("");
    if (lessonIds.length === 0) return setError("Choose at least one lesson.");
    if (types.length === 0) return setError("Choose at least one question type.");
    if (mixTotal !== 100) return setError("The difficulty mix must add up to 100%.");
    setBusy("generate");
    startTransition(async () => {
      const res = await generateAssessment({ courseId, chapterId, lessonIds, batchId: batchId || null, kind, title, count, types, mix });
      setBusy("");
      if (!res.ok) return setError(res.error);
      router.push(`/teach/courses/${courseId}/assessments/${res.id}`);
    });
  };

  // No AI: an empty draft the teacher fills in by hand on the next page.
  const createEmpty = () => {
    setError("");
    setBusy("create");
    startTransition(async () => {
      const res = await createAssessment({ courseId, chapterId, lessonIds, batchId: batchId || null, kind, title });
      setBusy("");
      if (!res.ok) return setError(res.error);
      router.push(`/teach/courses/${courseId}/assessments/${res.id}`);
    });
  };

  if (sections.length === 0) {
    return <p className="text-sm text-muted">Add a section with lessons to this course first.</p>;
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="rounded-2xl border border-line bg-surface p-6 space-y-4">
        <h2 className="font-semibold">Source lessons</h2>
        <div className="space-y-1">
          <label className="text-sm font-medium">Section</label>
          <select value={chapterId} onChange={(e) => pickSection(e.target.value)} className={`w-full ${input}`}>
            {sections.map((s) => (
              <option key={s.id} value={s.id}>{s.title}</option>
            ))}
          </select>
        </div>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Lessons</legend>
          {(section?.lessons ?? []).length === 0 && <p className="text-sm text-muted">This section has no lessons yet.</p>}
          {(section?.lessons ?? []).map((l) => (
            <label key={l.id} className={`flex items-center gap-2 text-sm ${l.hasText ? "" : "text-muted"}`}>
              <input type="checkbox" checked={lessonIds.includes(l.id)} onChange={() => setLessonIds(toggle(lessonIds, l.id))} className="rounded" />
              {l.title}
              {!l.hasText && <span className="text-xs">(no text to draw from)</span>}
            </label>
          ))}
        </fieldset>
        <div className="space-y-1">
          <label className="text-sm font-medium">Class / batch</label>
          <select value={batchId} onChange={(e) => setBatchId(e.target.value)} className={`w-full ${input}`}>
            <option value="">All enrolled students</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
          <p className="text-xs text-muted">
            Manage batches on the{" "}
            <a href={`/teach/courses/${courseId}/batches`} className="text-brand-strong hover:underline">batches page</a>.
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-line bg-surface p-6 space-y-4">
        <h2 className="font-semibold">Questions</h2>
        <div className="flex gap-4">
          {(["quiz", "test"] as const).map((k) => (
            <label key={k} className="flex items-center gap-2 text-sm">
              <input type="radio" name="kind" checked={kind === k} onChange={() => setKind(k)} />
              {k === "quiz" ? "Quiz" : "Test"}
            </label>
          ))}
        </div>
        <div className="space-y-1">
          <label className="text-sm font-medium">Title (optional)</label>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={kind === "test" ? "Section test" : "Practice quiz"} className={`w-full ${input}`} />
        </div>
        <div className="space-y-1">
          <label className="text-sm font-medium">Number of questions</label>
          <input type="number" min={1} max={30} value={count} onChange={(e) => setCount(Number(e.target.value))} className={`w-28 ${input}`} />
        </div>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Question types</legend>
          {(Object.keys(TYPE_LABELS) as QType[]).map((t) => (
            <label key={t} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={types.includes(t)} onChange={() => setTypes(toggle(types, t))} className="rounded" />
              {TYPE_LABELS[t]}
            </label>
          ))}
        </fieldset>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Difficulty mix (%)</legend>
          <div className="flex flex-wrap gap-3">
            {(["easy", "medium", "hard"] as const).map((d) => (
              <label key={d} className="flex items-center gap-2 text-sm capitalize">
                {d}
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={mix[d]}
                  onChange={(e) => setMix({ ...mix, [d]: Math.max(0, Number(e.target.value)) })}
                  className={`w-20 ${input}`}
                />
              </label>
            ))}
          </div>
          <p className={`text-xs ${mixTotal === 100 ? "text-muted" : "text-red-600"}`}>Total: {mixTotal}%</p>
        </fieldset>

        {!aiReady && <p className="text-sm text-muted">AI generation isn&apos;t set up yet. Create an empty draft and add the questions yourself.</p>}
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex flex-wrap gap-3">
          <button
            onClick={submit}
            disabled={isPending || !aiReady}
            className="rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-40 hover:bg-brand/90 transition"
          >
            {busy === "generate" ? "Generating… this can take a minute" : "Generate draft"}
          </button>
          <button
            onClick={createEmpty}
            disabled={isPending}
            className="rounded-xl border border-line bg-surface px-5 py-2.5 text-sm font-semibold hover:bg-line/30 transition disabled:opacity-40"
          >
            {busy === "create" ? "Creating…" : "Create empty draft"}
          </button>
        </div>
      </div>
    </div>
  );
}
