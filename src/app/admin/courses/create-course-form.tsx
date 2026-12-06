"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const QUALIFICATIONS = [
  { id: "ib-dp-econ", label: "IB DP Economics" },
  { id: "cie-igcse-0455", label: "Cambridge IGCSE Economics (0455)" },
  { id: "cie-al-9708", label: "Cambridge AS & A Level Economics (9708)" },
];

export function CreateCourseForm() {
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [qualId, setQualId] = useState("");
  const [pricePaise, setPricePaise] = useState("");
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  const toSlug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

  const handleTitle = (v: string) => {
    setTitle(v);
    if (!slug || slug === toSlug(title)) setSlug(toSlug(v));
  };

  const submit = () => {
    if (!title.trim() || !slug.trim()) { setError("Title and slug are required."); return; }
    setError("");
    startTransition(async () => {
      const supabase = createClient();
      const { error: err } = await supabase.from("courses").insert({
        title: title.trim(),
        slug: slug.trim(),
        qualification_id: qualId || null,
        price_paise: pricePaise ? parseInt(pricePaise, 10) * 100 : null,
        status: "draft",
        subject: "economics",
      });
      if (err) { setError(err.message); return; }
      setTitle(""); setSlug(""); setQualId(""); setPricePaise("");
      router.refresh();
    });
  };

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-2xl">
      <div className="space-y-1">
        <label className="text-xs font-semibold">Title</label>
        <input
          value={title}
          onChange={(e) => handleTitle(e.target.value)}
          placeholder="e.g. Microeconomics Foundations"
          className="w-full rounded-xl border border-line bg-bg px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
        />
      </div>
      <div className="space-y-1">
        <label className="text-xs font-semibold">Slug</label>
        <input
          value={slug}
          onChange={(e) => setSlug(toSlug(e.target.value))}
          placeholder="microeconomics-foundations"
          className="w-full rounded-xl border border-line bg-bg px-4 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-brand"
        />
      </div>
      <div className="space-y-1">
        <label className="text-xs font-semibold">Qualification</label>
        <select
          value={qualId}
          onChange={(e) => setQualId(e.target.value)}
          className="w-full rounded-xl border border-line bg-bg px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
        >
          <option value="">None</option>
          {QUALIFICATIONS.map((q) => <option key={q.id} value={q.id}>{q.label}</option>)}
        </select>
      </div>
      <div className="space-y-1">
        <label className="text-xs font-semibold">Price (₹, leave blank for free)</label>
        <input
          type="number"
          value={pricePaise}
          onChange={(e) => setPricePaise(e.target.value)}
          placeholder="e.g. 4999"
          className="w-full rounded-xl border border-line bg-bg px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
        />
      </div>
      {error && <p className="text-sm text-red-600 col-span-full">{error}</p>}
      <button
        onClick={submit}
        disabled={isPending}
        className="col-span-full w-fit rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-40 hover:bg-brand/90 transition"
      >
        {isPending ? "Creating…" : "Create course"}
      </button>
    </div>
  );
}
