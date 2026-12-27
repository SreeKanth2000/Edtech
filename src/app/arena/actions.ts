"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requireRole } from "@/lib/auth";
import { ArenaError, buyAvatarItem, saveSession, setBlockInvites, updateAvatar, type SaveInput } from "@/lib/arena/data";
import { checkMissionAnswer, finishMission, startMission } from "@/lib/arena/missions";

type Fail = { ok: false; error: string };
const fail = (e: unknown): Fail => ({ ok: false, error: e instanceof ArenaError ? e.message : "Something went wrong. Try again." });

async function actor() {
  const user = await requireRole("student");
  return { id: user.id, role: user.role };
}

/** Saves a free-play round to the gamer profile and returns what it earned. */
export async function saveRound(input: SaveInput) {
  try {
    const result = await saveSession(getDb(), await actor(), input);
    return { ok: true as const, result };
  } catch (e) {
    if (!(e instanceof ArenaError)) console.error("arena save failed", e);
    return fail(e);
  }
}

export async function saveAvatar(avatar: { body: string; face: string; hat: string; trail: string }) {
  try {
    await updateAvatar(getDb(), await actor(), avatar);
    revalidatePath("/arena", "layout");
    return { ok: true as const };
  } catch (e) {
    return fail(e);
  }
}

export async function buyItem(slot: string, id: string) {
  try {
    await buyAvatarItem(getDb(), await actor(), slot, id);
    revalidatePath("/arena", "layout");
    return { ok: true as const };
  } catch (e) {
    return fail(e);
  }
}

export async function blockInvites(block: boolean) {
  try {
    await setBlockInvites(getDb(), await actor(), block);
    revalidatePath("/arena/profile");
    return { ok: true as const };
  } catch (e) {
    return fail(e);
  }
}

/** Starts a round of a teacher's mission (from the browser, so a page refresh never starts one). */
export async function missionStart(assessmentId: string, gameId: string) {
  try {
    return { ok: true as const, run: await startMission(getDb(), await actor(), String(assessmentId), String(gameId)) };
  } catch (e) {
    if (!(e instanceof ArenaError)) console.error("mission start failed", e);
    return fail(e);
  }
}

/** A teacher's mission: each answer is checked on the server; only right or wrong comes back. */
export async function missionCheck(runId: string, playKey: string, given: string) {
  try {
    return { ok: true as const, verdict: await checkMissionAnswer(getDb(), await actor(), String(runId), String(playKey), String(given)) };
  } catch (e) {
    return fail(e);
  }
}

/** Ends a mission round: the grade goes to Assignments and the teacher's Grading queue, the XP to the profile. */
export async function missionFinish(runId: string, input: { score: number; durationMs: number; won?: boolean; tzOffset?: number }) {
  try {
    const result = await finishMission(getDb(), await actor(), String(runId), input);
    // Not the arena itself: that would re-render the results screen away. The HUD updates live.
    revalidatePath("/learn/assignments");
    return { ok: true as const, result };
  } catch (e) {
    if (!(e instanceof ArenaError)) console.error("mission save failed", e);
    return fail(e);
  }
}
