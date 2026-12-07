import type { Flashcards, LessonPlan, Slides, Worksheet } from "@/lib/ai/generators";

export type Generation = {
  id: string;
  kind: "lesson_plan" | "slides" | "worksheet" | "flashcards";
  input: Record<string, unknown>;
  output: unknown;
  created_at: string;
};

const card = "rounded-2xl border border-line bg-surface p-6";

export function GenerationView({ generation: g }: { generation: Generation }) {
  if (g.kind === "lesson_plan") {
    const p = g.output as LessonPlan;
    const total = p.segments.reduce((n, s) => n + s.minutes, 0);
    return (
      <div className={`${card} space-y-4`}>
        <div className="flex flex-wrap justify-between gap-2">
          <h2 className="font-semibold">{p.title}</h2>
          <span className="text-sm text-muted">{total} minutes</span>
        </div>
        <div>
          <h3 className="text-sm font-semibold">Objectives</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{p.objectives.map((o, i) => <li key={i}>{o}</li>)}</ul>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-line">
              <tr>
                <th className="py-2 pr-4 text-left font-semibold">Min</th>
                <th className="py-2 pr-4 text-left font-semibold">Activity</th>
                <th className="py-2 pr-4 text-left font-semibold">Teacher</th>
                <th className="py-2 text-left font-semibold">Students</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line align-top">
              {p.segments.map((s, i) => (
                <tr key={i}>
                  <td className="py-2 pr-4 tabular-nums">{s.minutes}</td>
                  <td className="py-2 pr-4 font-medium">{s.activity}</td>
                  <td className="py-2 pr-4">{s.teacher}</td>
                  <td className="py-2">{s.students}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {p.materials.length > 0 && <p className="text-sm"><span className="font-semibold">Materials:</span> {p.materials.join(", ")}</p>}
        <p className="text-sm"><span className="font-semibold">Check for understanding:</span> {p.check_for_understanding}</p>
      </div>
    );
  }

  if (g.kind === "slides") {
    const s = g.output as Slides;
    return (
      <ol className="grid gap-4 md:grid-cols-2">
        {s.slides.map((slide, i) => (
          <li key={i} className={`${card} space-y-2`}>
            <p className="text-xs text-muted">Slide {i + 1}</p>
            <h3 className="font-semibold">{slide.title}</h3>
            <ul className="list-disc space-y-1 pl-5 text-sm">{slide.bullets.map((b, j) => <li key={j}>{b}</li>)}</ul>
            {slide.speaker_notes && <p className="text-xs text-muted">Notes: {slide.speaker_notes}</p>}
          </li>
        ))}
      </ol>
    );
  }

  if (g.kind === "worksheet") {
    const w = g.output as Worksheet;
    return (
      <div className={`${card} space-y-5`}>
        <div>
          <h2 className="font-semibold">{w.title}</h2>
          <p className="mt-1 text-sm text-muted">{w.instructions}</p>
        </div>
        {w.sections.map((sec, i) => (
          <div key={i}>
            <h3 className="text-sm font-semibold">{sec.heading}</h3>
            <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm">
              {sec.items.map((it, j) => (
                <li key={j}>
                  {it.question}
                  <details className="mt-1 text-xs text-muted">
                    <summary className="cursor-pointer">Answer</summary>
                    {it.answer}
                  </details>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    );
  }

  const f = g.output as Flashcards;
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {f.cards.map((c, i) => (
        <li key={i}>
          <details className={`${card} h-full`}>
            <summary className="cursor-pointer font-medium">{c.front}</summary>
            <p className="mt-2 text-sm text-muted">{c.back}</p>
          </details>
        </li>
      ))}
    </ul>
  );
}
