"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requireRole } from "@/lib/auth";
import { ArenaError, buyAvatarItem, saveSession, setBlockInvites, updateAvatar, type SaveInput } from "@/lib/arena/data";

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
