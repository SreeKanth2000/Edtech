"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, inputClass } from "@/components/ui";
import { ASSESSMENT_KINDS, ASSESSMENT_KIND_LABEL, defaultAssessmentTitle, type AssessmentKind } from "@/lib/assessment-kinds";
import { createAssessment } from "../actions";

/** A new, empty quiz, test or assessment the teacher writes by hand in the builder. */
export function NewQuizForm({
  courseId,
  sections,
  batches,
  initialChapterId,
  initialKind,
  initialBatchId,
}: {
  courseId: string;
  sections: { id: string; title: string }[];
  batches: { id: string; name: string }[];
  initialChapterId: string;
  initialKind: AssessmentKind;
  initialBatchId: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [kind, setKind] = useState<AssessmentKind>(initialKind);
  const [title, setTitle] = useState("");
  const [chapterId, setChapterId] = useState(initialChapterId);
  const [batchId, setBatchId] = useState(initialBatchId);

  if (sections.length === 0) {
    return <p className="text-sm text-muted">Add a section to this course first: every quiz belongs to one.</p>;
  }

  return (
    <form
      className="max-w-xl space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        setError("");
        start(async () => {
          const res = await createAssessment({ courseId, chapterId, lessonIds: [], batchId: batchId || null, kind, title });
          if (!res.ok) return setError(res.error);
          router.push(`/teach/courses/${courseId}/quizzes/${res.id}`);
        });
      }}
    >
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Type</legend>
        <div className="flex flex-wrap gap-2">
          {ASSESSMENT_KINDS.map((k) => (
            <label
              key={k}
              className={`cursor-pointer rounded-full border px-4 py-1.5 text-sm font-semibold transition-colors duration-[var(--dur-ui)] ${
                kind === k ? "border-brand-strong bg-brand-strong text-brand-ink" : "border-line bg-surface text-muted hover:text-ink"
              }`}
            >
              <input type="radio" name="kind" className="sr-only" checked={kind === k} onChange={() => setKind(k)} />
              {ASSESSMENT_KIND_LABEL[k]}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="Title">
        <input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder={defaultAssessmentTitle(kind)} />
      </Field>
      <Field label="Section">
        <select className={inputClass} value={chapterId} onChange={(e) => setChapterId(e.target.value)}>
          {sections.map((s) => (
            <option key={s.id} value={s.id}>
              {s.title}
            </option>
          ))}
        </select>
      </Field>
      <Field label="For">
        <select className={inputClass} value={batchId} onChange={(e) => setBatchId(e.target.value)}>
          <option value="">All batches of this course</option>
          {batches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Creating…" : `Create ${ASSESSMENT_KIND_LABEL[kind].toLowerCase()}`}
        </Button>
        <span className="text-xs text-muted">It stays a draft until you publish it.</span>
      </div>
      {error && (
        <p role="alert" className="pop-in rounded-xl bg-danger/10 px-3.5 py-2.5 text-sm text-danger">
          {error}
        </p>
      )}
    </form>
  );
}
