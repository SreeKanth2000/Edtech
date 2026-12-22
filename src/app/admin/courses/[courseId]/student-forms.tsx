"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, FormMessage, Input, Select } from "@/components/ui";
import { enrolStudent, reassignStudent } from "../../actions";

/** Enrols an existing student account (by email) and assigns them a teacher of the course. */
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
              : "Enrolled and assigned to a teacher.",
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

/** Moves one student to another teacher of the course; their unclosed doubts follow. */
export function TeacherSelect({
  courseId,
  studentId,
  current,
  teachers,
}: {
  courseId: string;
  studentId: string;
  current: string | null;
  teachers: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [value, setValue] = useState(current ?? "");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  if (teachers.length === 0) return <span className="text-xs font-semibold text-danger">Awaiting teacher</span>;

  return (
    <div className="space-y-1">
      <Select
        aria-label="Assigned teacher"
        value={value}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value;
          if (!next || next === value) return;
          const previous = value;
          setValue(next);
          setError("");
          start(async () => {
            const res = await reassignStudent(courseId, studentId, next);
            if (!res.ok) {
              setValue(previous);
              return setError(res.error);
            }
            router.refresh();
          });
        }}
      >
        {!current && <option value="">Awaiting teacher: choose one</option>}
        {teachers.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </Select>
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}
