"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { makeLessonPlan, makeMaterial } from "./actions";

type Section = { id: string; title: string; lessons: { id: string; title: string }[] };
const input = "rounded-xl border border-line bg-bg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand";
const primary = "rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-40 hover:bg-brand/90 transition";

function LessonPicker({ sections, value, onChange }: { sections: Section[]; value: string[]; onChange: (ids: string[]) => void }) {
  return (
    <div className="max-h-56 space-y-3 overflow-y-auto rounded-xl border border-line p-3">
      {sections.map((s) => (
        <fieldset key={s.id} className="space-y-1">
          <legend className="text-xs font-semibold text-muted">{s.title}</legend>
          {s.lessons.map((l) => (
            <label key={l.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={value.includes(l.id)}
                onChange={() => onChange(value.includes(l.id) ? value.filter((x) => x !== l.id) : [...value, l.id])}
                className="rounded"
              />
              {l.title}
            </label>
          ))}
        </fieldset>
      ))}
      {sections.every((s) => s.lessons.length === 0) && <p className="text-sm text-muted">No lessons yet.</p>}
    </div>
  );
}

export function ToolForms({ courseId, sections, level, aiReady }: { courseId: string; sections: Section[]; level: string; aiReady: boolean }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [busy, setBusy] = useState<"" | "plan" | "material">("");
  const [error, setError] = useState<{ plan?: string; material?: string }>({});

  const [topic, setTopic] = useState("");
  const [minutes, setMinutes] = useState(45);
  const [planLessons, setPlanLessons] = useState<string[]>([]);

  const [kind, setKind] = useState<"slides" | "worksheet" | "flashcards">("slides");
  const [matLessons, setMatLessons] = useState<string[]>([]);

  const go = (which: "plan" | "material", fn: () => Promise<{ ok: true; id: string } | { ok: false; error: string }>) => {
    setError({});
    setBusy(which);
    startTransition(async () => {
      const res = await fn();
      setBusy("");
      if (!res.ok) return setError({ [which]: res.error });
      router.push(`/teach/courses/${courseId}/ai-tools?view=${res.id}`);
    });
  };

  const notReady = !aiReady && <p className="text-sm text-muted">AI generation isn&apos;t set up yet.</p>;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="rounded-2xl border border-line bg-surface p-6 space-y-4">
        <h2 className="font-semibold">Lesson plan</h2>
        <div className="space-y-1">
          <label className="text-sm font-medium">Topic</label>
          <input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. Price elasticity of demand" className={`w-full ${input}`} />
        </div>
        <div className="space-y-1">
          <label className="text-sm font-medium">Time limit (minutes)</label>
          <input type="number" min={10} max={240} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} className={`w-28 ${input}`} />
        </div>
        <div className="space-y-1">
          <label className="text-sm font-medium">Base it on these lessons (optional)</label>
          <LessonPicker sections={sections} value={planLessons} onChange={setPlanLessons} />
        </div>
        {notReady}
        {error.plan && <p className="text-sm text-red-600">{error.plan}</p>}
        <button onClick={() => go("plan", () => makeLessonPlan({ courseId, topic, minutes, level, lessonIds: planLessons }))} disabled={isPending || !aiReady} className={primary}>
          {busy === "plan" ? "Planning…" : "Generate plan"}
        </button>
      </div>

      <div className="rounded-2xl border border-line bg-surface p-6 space-y-4">
        <h2 className="font-semibold">Slides, worksheet or flashcards</h2>
        <div className="flex flex-wrap gap-4">
          {([
            ["slides", "Slide outline"],
            ["worksheet", "Worksheet"],
            ["flashcards", "Flashcards"],
          ] as const).map(([k, label]) => (
            <label key={k} className="flex items-center gap-2 text-sm">
              <input type="radio" name="material" checked={kind === k} onChange={() => setKind(k)} />
              {label}
            </label>
          ))}
        </div>
        <div className="space-y-1">
          <label className="text-sm font-medium">From the text of these lessons</label>
          <LessonPicker sections={sections} value={matLessons} onChange={setMatLessons} />
        </div>
        {notReady}
        {error.material && <p className="text-sm text-red-600">{error.material}</p>}
        <button onClick={() => go("material", () => makeMaterial({ courseId, kind, lessonIds: matLessons }))} disabled={isPending || !aiReady} className={primary}>
          {busy === "material" ? "Generating…" : "Generate"}
        </button>
      </div>
    </div>
  );
}
