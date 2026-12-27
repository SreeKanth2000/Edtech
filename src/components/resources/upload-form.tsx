"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, inputClass } from "@/components/ui";
import { CATEGORY, CATEGORY_ORDER, type ResourceCategory } from "@/lib/resources/categories";
import { ACCEPT, titleFromFile, uploadCourseFile, type Progress } from "./upload";

export function CourseUploadForm({
  courseId,
  chapters,
  lessons = [],
  levels = [],
  courses = [],
  storageReady,
}: {
  courseId: string;
  /** The uploader's other courses, to switch where the file goes (each opens its own Resources page). */
  courses?: { id: string; title: string; href: string }[];
  chapters: { id: string; title: string }[];
  /** The course's lessons, so a file can sit under one lesson of its chapter. */
  lessons?: { id: string; title: string; chapterId: string }[];
  /** The course's levels (key + label, e.g. sl / SL), when it has more than one. */
  levels?: { key: string; label: string }[];
  storageReady: boolean;
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [chapterId, setChapterId] = useState("");
  const [lessonId, setLessonId] = useState("");
  const chapterLessons = lessons.filter((l) => l.chapterId === chapterId);
  const [category, setCategory] = useState<ResourceCategory>("textbook");
  const [level, setLevel] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState("");
  const [drag, setDrag] = useState(false);

  const pick = (f: File | null) => {
    setError("");
    setFile(f);
    if (f) setTitle((t) => t || titleFromFile(f.name));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return setError("Choose a file.");
    if (!title.trim()) return setError("Give it a title.");
    setBusy(true);
    setError("");
    try {
      const res = await uploadCourseFile({ courseId, chapterId: chapterId || null, lessonId: lessonId || null, title, file, category, level: level || null }, setProgress, () => {
        setFile(null);
        setTitle("");
        if (fileRef.current) fileRef.current.value = "";
        router.refresh();
      });
      if (!res.ok) setError(res.error);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
      setProgress(null);
      router.refresh();
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-4 md:grid-cols-[1.2fr_1fr]">
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          pick(e.dataTransfer.files?.[0] ?? null);
        }}
        className={`group relative flex min-h-36 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-6 text-center transition-[border-color,background-color,scale] duration-[var(--dur-ui)] ease-out md:row-span-4 ${
          drag ? "scale-[1.01] border-brand bg-brand/5" : "border-line hover:border-brand-strong/50"
        } ${busy ? "pointer-events-none opacity-60" : ""}`}
      >
        <input
          ref={fileRef}
          type="file"
          name="file"
          accept={ACCEPT}
          className="sr-only"
          disabled={busy || !storageReady}
          onChange={(e) => pick(e.target.files?.[0] ?? null)}
        />
        <svg aria-hidden viewBox="0 0 24 24" className="mb-2 size-8 text-brand-strong transition-transform duration-[var(--dur-ui)] ease-pop group-hover:-translate-y-0.5">
          <path fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" d="M12 16V4m0 0-4 4m4-4 4 4M5 15v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3" />
        </svg>
        {file ? (
          <span key={file.name} className="pop-in text-sm font-medium">{file.name}</span>
        ) : (
          <span className="text-sm font-medium">Drop a file here, or click to choose</span>
        )}
        <span className="mt-1 text-xs text-muted">PDF, Word (.docx), PowerPoint (.pptx) or text, up to 50 MB</span>
      </label>

      {courses.length > 1 && (
        <Field label="Course" hint="Students in batches of this course see it once you share it.">
          <select
            className={inputClass}
            name="course"
            value={courseId}
            onChange={(e) => {
              const to = courses.find((c) => c.id === e.target.value);
              if (to) router.push(to.href);
            }}
            disabled={busy}
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field label="Title">
        <input className={inputClass} name="title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} disabled={busy} />
      </Field>
      <Field label="Chapter" hint="Students find it under this chapter in Lessons, and the assistant can work from one chapter's material.">
        <select
          className={inputClass}
          name="chapter"
          value={chapterId}
          onChange={(e) => {
            setChapterId(e.target.value);
            setLessonId("");
          }}
          disabled={busy}
        >
          <option value="">Whole course</option>
          {chapters.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </select>
      </Field>
      {chapterLessons.length > 0 && (
        <Field label="Lesson" hint="Students see it inside this lesson's folder in Lessons.">
          <select className={inputClass} name="lesson" value={lessonId} onChange={(e) => setLessonId(e.target.value)} disabled={busy}>
            <option value="">Whole chapter</option>
            {chapterLessons.map((l) => (
              <option key={l.id} value={l.id}>
                {l.title}
              </option>
            ))}
          </select>
        </Field>
      )}
      <div className={`grid gap-4 ${levels.length > 1 ? "sm:grid-cols-2" : ""}`}>
        <Field label="Type">
          <select className={inputClass} name="category" value={category} onChange={(e) => setCategory(e.target.value as ResourceCategory)} disabled={busy}>
            {CATEGORY_ORDER.map((c) => (
              <option key={c} value={c}>
                {CATEGORY[c].label}
              </option>
            ))}
          </select>
        </Field>
        {levels.length > 1 && (
          <Field label="Level">
            <select className={inputClass} name="level" value={level} onChange={(e) => setLevel(e.target.value)} disabled={busy}>
              <option value="">All levels</option>
              {levels.map((l) => (
                <option key={l.key} value={l.key}>
                  {l.label}
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3 md:col-span-2">
        <Button type="submit" disabled={busy || !storageReady || !file}>
          {busy ? "Working…" : "Upload"}
        </Button>
        {progress && (
          <div className="min-w-40 flex-1" role="status" aria-live="polite">
            <div className="h-1.5 overflow-hidden rounded-full bg-line">
              <div
                className="h-full origin-left rounded-full bg-brand transition-transform duration-[var(--dur-ui)] ease-out"
                style={{ transform: `scaleX(${Math.max(progress.pct, 4) / 100})` }}
              />
            </div>
            <p className="mt-1 text-xs text-muted">{progress.label}</p>
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="pop-in rounded-xl bg-danger/10 px-3.5 py-2.5 text-sm text-danger md:col-span-2">
          {error}
        </p>
      )}
      {!storageReady && (
        <p className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800 md:col-span-2">File storage (R2) isn&apos;t set up, so uploads are off.</p>
      )}
    </form>
  );
}
