"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  DOUBT_FILE_ACCEPT,
  DOUBT_FILE_MAX_BYTES,
  DOUBT_FILE_MAX_COUNT,
  DOUBT_FILE_TYPES,
  doubtFileType,
} from "@/lib/doubt-files";
import { uploadFiles, type UploadedFiles } from "@/lib/upload-client";
import { postDoubt } from "./actions";

type Course = { id: string; title: string; teacher: string | null; lessons: { id: string; title: string; chapter: string }[] };

const input = "rounded-xl border border-line bg-bg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand";

/** Pre-selects the course and lesson the student came from (?course=…&lesson=…), else their newest course. */
export function AskDoubtForm({ courses, initialCourseId, initialLessonId }: { courses: Course[]; initialCourseId?: string; initialLessonId?: string }) {
  const start = courses.find((c) => c.id === initialCourseId) ?? courses[0];
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [courseId, setCourseId] = useState(start?.id ?? "");
  const [lessonId, setLessonId] = useState(start?.lessons.some((l) => l.id === initialLessonId) ? initialLessonId! : "");
  const [question, setQuestion] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [posted, setPosted] = useState(false);

  const course = courses.find((c) => c.id === courseId);

  const pickFiles = (list: FileList | null) => {
    setError("");
    const picked = Array.from(list ?? []);
    if (picked.length > DOUBT_FILE_MAX_COUNT) {
      setError(`Attach up to ${DOUBT_FILE_MAX_COUNT} files.`);
      if (fileRef.current) fileRef.current.value = "";
      return setFiles([]);
    }
    const bad = picked.find((f) => !DOUBT_FILE_TYPES[doubtFileType(f)]);
    if (bad) {
      setError(`"${bad.name}" isn't an image (JPEG, PNG, WebP), PDF or Word (.docx) file.`);
      if (fileRef.current) fileRef.current.value = "";
      return setFiles([]);
    }
    const big = picked.find((f) => f.size > DOUBT_FILE_MAX_BYTES);
    if (big) {
      setError(`"${big.name}" is larger than 10 MB.`);
      if (fileRef.current) fileRef.current.value = "";
      return setFiles([]);
    }
    setFiles(picked);
  };

  const submit = async () => {
    setError("");
    setPosted(false);
    if (!courseId) return setError("Choose a course.");
    if (question.trim().length < 3) return setError("Write your question.");

    setBusy(true);
    try {
      // Files go straight to the student's own folder in the private R2 bucket.
      let uploaded: UploadedFiles = { uploadId: "", files: [] };
      if (files.length > 0) {
        try {
          uploaded = await uploadFiles("doubts", files, doubtFileType, setStatus);
        } catch (e) {
          return setError(e instanceof Error ? e.message : "Upload failed. Please try again.");
        }
      }

      setStatus("Posting…");
      const res = await postDoubt({ courseId, lessonId: lessonId || null, question, uploadId: uploaded.uploadId, files: uploaded.files });
      if (!res.ok) {
        router.refresh();
        return setError(res.error);
      }
      setQuestion("");
      setLessonId("");
      setFiles([]);
      if (fileRef.current) fileRef.current.value = "";
      setPosted(true);
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
      setStatus("");
    }
  };

  if (courses.length === 0) return null;

  return (
    <div className="mb-8 rounded-2xl border border-line bg-surface p-6 space-y-4">
      <div>
        <h2 className="font-semibold">Ask a doubt</h2>
        <p className="mt-1 text-sm text-muted">
          {course?.teacher
            ? `Goes to ${course.teacher}, your teacher for this course.`
            : "This course has no teacher yet. Your doubt will wait and go to them once one is assigned."}
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        <select
          value={courseId}
          onChange={(e) => {
            setCourseId(e.target.value);
            setLessonId("");
          }}
          className={input}
          aria-label="Course"
          disabled={busy}
        >
          {courses.map((c) => (
            <option key={c.id} value={c.id}>{c.title}</option>
          ))}
        </select>
        <select value={lessonId} onChange={(e) => setLessonId(e.target.value)} className={input} aria-label="Lesson" disabled={busy}>
          <option value="">Whole course (no specific lesson)</option>
          {chaptersOf(course?.lessons ?? []).map(([chapter, list]) => (
            <optgroup key={chapter} label={chapter}>
              {list.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.title}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>
      <textarea
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
        rows={3}
        maxLength={2000}
        placeholder="What would you like to ask your teacher?"
        disabled={busy}
        className={`w-full resize-none ${input}`}
      />
      <div className="space-y-1">
        <label className="text-sm font-medium">Attach files (optional)</label>
        <input
          ref={fileRef}
          type="file"
          multiple
          accept={DOUBT_FILE_ACCEPT}
          onChange={(e) => pickFiles(e.target.files)}
          disabled={busy}
          className={`w-full ${input}`}
        />
        <p className="text-xs text-muted">Images, PDF or Word (.docx). Up to {DOUBT_FILE_MAX_COUNT} files, 10 MB each.</p>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {posted && <p className="text-sm text-brand-strong">Your doubt was posted. Your teacher will reply here.</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={submit}
          disabled={busy || !question.trim()}
          className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-40 hover:bg-brand/90 transition"
        >
          {busy ? "Posting…" : "Post doubt"}
        </button>
        {status && <p className="text-sm text-muted">{status}</p>}
      </div>
    </div>
  );
}

/** The course's lessons grouped under their chapters, in course order. */
function chaptersOf(lessons: Course["lessons"]) {
  const groups = new Map<string, Course["lessons"]>();
  for (const l of lessons) groups.set(l.chapter, [...(groups.get(l.chapter) ?? []), l]);
  return [...groups.entries()];
}
