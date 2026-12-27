import { Glyph } from "@/components/arena/icons";

export default function MultiplayerPage() {
  return (
    <section className="arena-panel mx-auto max-w-xl p-8 text-center">
      <Glyph name="users" size={40} className="mx-auto text-coral" />
      <h1 className="mt-3 font-display text-3xl text-ink">Multiplayer Arena</h1>
      <p className="mt-2 text-muted">Invite a friend to a live game.</p>
    </section>
  );
}
