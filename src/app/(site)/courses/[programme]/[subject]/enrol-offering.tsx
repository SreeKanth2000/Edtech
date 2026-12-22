"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Confetti } from "@/components/form-controls";
import { MarketingActionButton } from "@/components/marketing/button";
import { enrolInOffering } from "@/app/learn/enrol/actions";

/**
 * Enrol on a subject page: one click for a signed-in student (enrolled, placed
 * in a batch, then shown in My courses). Visitors who aren't signed in go to
 * sign-up first and come back to finish.
 */
export function EnrolOffering({ offeringId, level }: { offeringId: string; level: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  return (
    <div className="grid gap-2">
      <Confetti fire={done} />
      <MarketingActionButton
        size="lg"
        className="w-full"
        wrapperClassName="w-full"
        disabled={pending || done}
        aria-live="polite"
        onClick={() => {
          setError("");
          start(async () => {
            const res = await enrolInOffering(offeringId, level);
            if (!res.ok) {
              if (res.goTo) return router.push(res.goTo);
              return setError(res.error);
            }
            setDone(true);
            await new Promise((r) => setTimeout(r, 900));
            router.push(`/learn/courses?enrolled=${encodeURIComponent(res.slug)}`);
          });
        }}
      >
        {done ? (
          <>
            <svg aria-hidden viewBox="0 0 20 20" className="pop-in size-5" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 10.5l3.2 3.2L15 7" />
            </svg>
            Enrolled
          </>
        ) : pending ? (
          <>
            <span aria-hidden className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
            Enrolling…
          </>
        ) : (
          "Enrol for free"
        )}
      </MarketingActionButton>
      {error && (
        <p role="alert" className="pop-in text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
