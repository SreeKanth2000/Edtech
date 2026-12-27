import { Glyph } from "@/components/arena/icons";

/** Missions Board: games teachers set. Filled in by the missions step. */
export default function MissionsPage() {
  return (
    <section className="arena-panel mx-auto max-w-xl p-8 text-center">
      <Glyph name="scroll" size={40} className="mx-auto text-accent" />
      <h1 className="mt-3 font-display text-3xl text-ink">Missions Board</h1>
      <p className="mt-2 text-muted">When your teacher posts a game for your batch, it appears here and in Assignments.</p>
    </section>
  );
}
