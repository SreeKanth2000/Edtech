"use server";

import { AI_NOT_SET_UP_MESSAGE, answerFromLibrary, isAiConfigured, type LibraryPassage } from "@/lib/ai";
import { requireRole } from "@/lib/auth";
import { presignDownload, R2NotConfiguredError } from "@/lib/r2";
import { errorMessage, UserError } from "@/lib/teaching/access";
import { libraryDailyLimit } from "@/lib/teaching/library-limit";
import { createAdminClient, createClient } from "@/lib/supabase/server";

/** How many passages are sent to the AI. */
const TOP_CHUNKS = 8;

export type Reference = { ref: number; resourceId: string; title: string; page: number };

export type AskResult =
  | {
      ok: true;
      covered: boolean;
      reason: string;
      claims: { text: string; refs: number[] }[];
      references: Reference[];
      /** Questions left today, or null when none was used (nothing matched). */
      remaining: number | null;
    }
  | { ok: false; error: string };

type Hit = {
  chunk_id: string;
  resource_id: string;
  title: string;
  subject: string;
  grade: string;
  kind: string;
  page_number: number;
  content: string;
  rank: number;
};

export async function askLibrary(input: { question: string; subject: string; grade: string }): Promise<AskResult> {
  try {
    const user = await requireRole("teacher");
    const question = input.question.trim();
    if (question.length < 3) return { ok: false, error: "Type a question." };
    if (question.length > 1000) return { ok: false, error: "Keep the question under 1,000 characters." };
    if (!isAiConfigured()) return { ok: false, error: AI_NOT_SET_UP_MESSAGE };

    // 1. Full-text search (the function itself refuses non-teachers).
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("search_library", {
      p_query: question,
      p_subject: input.subject || null,
      p_grade: input.grade || null,
      p_limit: TOP_CHUNKS,
    });
    if (error) throw error;
    const hits = (data ?? []) as Hit[];
    if (hits.length === 0) {
      return {
        ok: true,
        covered: false,
        reason: "No passages in the library match this question. Try other words, or remove the filters.",
        claims: [],
        references: [],
        remaining: null,
      };
    }

    // 2. Daily limit: record the question atomically, or stop if the limit is reached.
    const limit = libraryDailyLimit();
    const admin = createAdminClient();
    const { data: claimRows, error: claimErr } = await admin.rpc("claim_library_question", {
      p_teacher: user.id,
      p_question: question,
      p_subject: input.subject || null,
      p_grade: input.grade || null,
      p_limit: limit,
    });
    if (claimErr) throw claimErr;
    const claim = (claimRows as { question_id: string | null; used_today: number }[] | null)?.[0];
    if (!claim?.question_id) {
      throw new UserError(`You've asked ${limit} questions today, the daily limit. It resets at midnight (India time).`);
    }

    // 3. Answer from the passages only. A failed call doesn't count against the limit.
    const passages: LibraryPassage[] = hits.map((h, i) => ({ ref: i + 1, title: h.title, page: h.page_number, content: h.content }));
    let answer;
    try {
      answer = await answerFromLibrary({ userId: user.id, question, passages });
    } catch (err) {
      await admin.from("library_questions").delete().eq("id", claim.question_id);
      throw err;
    }

    // Passages from the same page of the same file share one reference.
    const canonical = new Map<number, number>();
    const firstForPage = new Map<string, number>();
    hits.forEach((h, i) => {
      const key = `${h.resource_id}:${h.page_number}`;
      if (!firstForPage.has(key)) firstForPage.set(key, i + 1);
      canonical.set(i + 1, firstForPage.get(key)!);
    });
    const claims = answer.claims.map((c) => ({ ...c, refs: [...new Set(c.refs.map((r) => canonical.get(r) ?? r))] }));
    const cited = new Set(claims.flatMap((c) => c.refs));
    const references: Reference[] = hits
      .map((h, i) => ({ ref: i + 1, resourceId: h.resource_id, title: h.title, page: h.page_number }))
      .filter((r) => cited.has(r.ref));

    const result = { covered: answer.covered, reason: answer.reason, claims, references };
    await admin.from("library_questions").update({ answer: result }).eq("id", claim.question_id);

    return { ok: true, ...result, remaining: Math.max(0, limit - claim.used_today) };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/** A short-lived link to view a library file, opened at the cited page for PDFs. */
export async function openSource(resourceId: string, page: number): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  try {
    await requireRole("teacher");
    const admin = createAdminClient();
    const { data: r } = await admin
      .from("resources")
      .select("storage_key, content_type, file_name, kind, status")
      .eq("id", resourceId)
      .maybeSingle();
    if (!r || r.status !== "ready") throw new UserError("That file is no longer in the library.");
    const url = await presignDownload(r.storage_key as string, r.content_type as string, r.file_name as string, 300);
    const p = Math.max(1, Math.floor(page) || 1);
    return { ok: true, url: r.kind === "pdf" ? `${url}#page=${p}` : url };
  } catch (err) {
    if (err instanceof R2NotConfiguredError) return { ok: false, error: err.message };
    return { ok: false, error: errorMessage(err) };
  }
}
