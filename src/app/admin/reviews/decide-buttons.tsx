"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { decideReview } from "./actions";

export function DecideButtons({
  id,
  status,
}: {
  id: string;
  status: "pending" | "approved" | "rejected";
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const run = (approve: boolean) =>
    start(async () => {
      setError("");
      const res = await decideReview(id, approve);
      if (!res.ok) return setError(res.error);
      router.refresh();
    });
  const btn =
    "rounded-lg px-3 py-1.5 text-sm font-semibold transition-[background-color,opacity] duration-[var(--dur-ui)] disabled:opacity-40";
  return (
    <div className="flex flex-wrap items-center gap-2">
      {status !== "approved" && (
        <button
          type="button"
          disabled={pending}
          onClick={() => run(true)}
          className={`${btn} bg-brand-strong text-brand-ink hover:bg-brand`}
        >
          {status === "rejected" ? "Publish after all" : "Approve and publish"}
        </button>
      )}
      {status !== "rejected" && (
        <button
          type="button"
          disabled={pending}
          onClick={() => run(false)}
          className={`${btn} text-muted hover:bg-line hover:text-ink`}
        >
          {status === "approved" ? "Take off the website" : "Reject"}
        </button>
      )}
      {error && (
        <p role="alert" className="pop-in text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
