"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Confetti, SubmitButton } from "@/components/form-controls";
import { enrolSelf } from "./actions";

/** Enrols the signed-in student, celebrates briefly, then shows the course in My courses. */
export function EnrolButton({ courseId }: { courseId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        setError("");
        start(async () => {
          const res = await enrolSelf(courseId);
          if (!res.ok) return setError(res.error);
          setDone(true);
          // Let the tick and confetti land before moving on.
          await new Promise((r) => setTimeout(r, 900));
          router.push(`/learn/courses?enrolled=${encodeURIComponent(res.slug)}`);
        });
      }}
    >
      <Confetti fire={done} />
      <SubmitButton pending={pending && !done} done={done} pendingLabel="Enrolling">
        Enrol for free
      </SubmitButton>
      {error && (
        <p role="alert" className="pop-in text-sm text-danger">
          {error}
        </p>
      )}
    </form>
  );
}
