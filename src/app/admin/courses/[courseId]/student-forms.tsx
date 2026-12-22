"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, FormMessage, Input, Select } from "@/components/ui";
import { addBatch, enrolStudent, moveStudentToBatch, renameCourseBatch, setCourseBatchTeacher } from "../../actions";

/** Enrols an existing student account (by email); they join a batch of the course automatically. */
export function EnrolStudentForm({ courseId }: { courseId: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [state, setState] = useState<{ error?: string; message?: string } | null>(null);
  const [pending, start] = useTransition();

  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await enrolStudent(courseId, email);
          if (!res.ok) return setState({ error: res.error });
          setEmail("");
          setState({
            message: res.waiting
              ? "Enrolled. The course has no teacher yet, so they're waiting for one."
              : "Enrolled and placed in a batch.",
          });
          router.refresh();
        });
      }}
    >
      <label htmlFor="enrol-email" className="text-sm font-medium">
        Enrol a student
      </label>
      <div className="flex flex-wrap gap-2">
        <Input
          id="enrol-email"
          type="email"
          required
          placeholder="student@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={pending}
          className="min-w-0 flex-1"
        />
        <Button type="submit" disabled={pending || !email.trim()}>
          {pending ? "Enrolling…" : "Enrol"}
        </Button>
      </div>
      <FormMessage state={state} />
    </form>
  );
}

type Option = { id: string; name: string };

/** Runs a server action, refreshing on success and reporting its error. */
function useAction() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const run = (action: () => Promise<{ ok: true } | { ok: false; error: string }>, onFail?: () => void) => {
    setError("");
    start(async () => {
      const res = await action();
      if (!res.ok) {
        onFail?.();
        return setError(res.error);
      }
      router.refresh();
    });
  };
  return { error, pending, run };
}

/** Moves one student to another batch of the course; their unclosed doubts follow to its teacher. */
export function BatchSelect({ courseId, studentId, current, batches }: { courseId: string; studentId: string; current: string | null; batches: Option[] }) {
  const [value, setValue] = useState(current ?? "");
  const { error, pending, run } = useAction();

  if (batches.length === 0) return <span className="text-xs font-semibold text-danger">No batch yet</span>;

  return (
    <div className="space-y-1">
      <Select
        aria-label="Batch"
        value={value}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value;
          if (!next || next === value) return;
          const previous = value;
          setValue(next);
          run(() => moveStudentToBatch(courseId, studentId, next), () => setValue(previous));
        }}
      >
        {!current && <option value="">No batch: choose one</option>}
        {batches.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
      </Select>
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}

/** Creates a batch in the course, taught by one of its teachers. */
export function AddBatchForm({ courseId, teachers }: { courseId: string; teachers: Option[] }) {
  const [name, setName] = useState("");
  const [teacherId, setTeacherId] = useState(teachers[0]?.id ?? "");
  const { error, pending, run } = useAction();

  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          const res = await addBatch(courseId, name.trim(), teacherId);
          if (res.ok) setName("");
          return res;
        });
      }}
    >
      <p className="text-sm font-medium">New batch</p>
      <div className="flex flex-wrap gap-2">
        <Input
          aria-label="Batch name"
          required
          maxLength={60}
          placeholder="e.g. Saturday morning"
          value={name}
          onChange={(e) => setName(e.target.value)}
          disabled={pending}
          className="min-w-0 flex-1"
        />
        <Select aria-label="Batch teacher" value={teacherId} onChange={(e) => setTeacherId(e.target.value)} disabled={pending} className="w-auto">
          {teachers.length === 0 && <option value="">No teacher yet</option>}
          {teachers.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </Select>
        <Button type="submit" disabled={pending || !name.trim()}>
          {pending ? "Adding…" : "Add batch"}
        </Button>
      </div>
      {error && <p className="text-xs text-danger">{error}</p>}
    </form>
  );
}

/** One batch: rename it in place and choose its teacher. */
export function BatchRow({
  courseId,
  batch,
  teachers,
}: {
  courseId: string;
  batch: { id: string; name: string; teacherId: string | null; students: number };
  teachers: Option[];
}) {
  const [name, setName] = useState(batch.name);
  const [teacherId, setTeacherId] = useState(batch.teacherId ?? "");
  const { error, pending, run } = useAction();
  const renamed = name.trim() && name.trim() !== batch.name;

  return (
    <li className="space-y-1 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <form
          className="flex min-w-0 flex-1 gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (renamed) run(() => renameCourseBatch(courseId, batch.id, name.trim()), () => setName(batch.name));
          }}
        >
          <Input aria-label={`Name of ${batch.name}`} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} disabled={pending} className="min-w-0 flex-1" />
          {renamed && (
            <Button type="submit" variant="secondary" disabled={pending}>
              Rename
            </Button>
          )}
        </form>
        <Select
          aria-label={`Teacher of ${batch.name}`}
          value={teacherId}
          disabled={pending || teachers.length === 0}
          className="w-auto"
          onChange={(e) => {
            const next = e.target.value;
            if (!next || next === teacherId) return;
            const previous = teacherId;
            setTeacherId(next);
            run(() => setCourseBatchTeacher(courseId, batch.id, next), () => setTeacherId(previous));
          }}
        >
          {!batch.teacherId && <option value="">No teacher: choose one</option>}
          {teachers.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </Select>
        <span className="w-20 text-right text-xs text-muted tabular-nums">
          {batch.students} student{batch.students === 1 ? "" : "s"}
        </span>
      </div>
      {error && <p className="text-xs text-danger">{error}</p>}
    </li>
  );
}
