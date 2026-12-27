import { PortalLink } from "./portal";
import { IslandArt } from "./world-map";

/** The dashboard's door into Brain Arena. */
export function ArenaPortalCard() {
  return (
    <PortalLink href="/arena" className="arena-door group mt-8 flex items-center gap-5 overflow-hidden rounded-3xl p-5 sm:p-6">
      <span className="relative hidden w-36 shrink-0 sm:block" aria-hidden="true">
        <span className="arena-door-isle block">
          <IslandArt kind="city" tint="#2f80ff" />
        </span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-display text-2xl text-ink sm:text-3xl">
          Brain <span className="accent-letter text-brand">A</span>rena
        </span>
        <span className="mt-1 block text-pretty text-muted">Learn Economics, Business and Accounting by playing. Earn XP, beat your best and challenge friends.</span>
      </span>
      <span className="arena-btn shrink-0 rounded-full bg-ink px-5 py-3 font-display text-white">Enter</span>
    </PortalLink>
  );
}
