import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";

/**
 * The link a student shares to invite a friend. Signed-in friends go straight to the game;
 * anyone else signs up (or logs in) first and lands in the game afterwards.
 */
export default async function PlayWithPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const room = `/arena/room/${encodeURIComponent(code.toUpperCase())}`;
  const user = await getCurrentUser();
  if (!user) redirect(`/signup?next=${encodeURIComponent(room)}`);
  redirect(room);
}
