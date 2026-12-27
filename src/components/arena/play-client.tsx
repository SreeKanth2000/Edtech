"use client";

import { GameHost, type HostProps } from "./engine/game-host";
import { GAME_COMPONENTS } from "./games/registry";

/** Picks the game's component on the client (games are code-split) and hands it to the host. */
export function PlayClient(p: Omit<HostProps, "Component">) {
  const Component = GAME_COMPONENTS[p.game.id];
  if (!Component) return <p className="arena-panel p-6 text-center text-muted">This game isn&apos;t open yet.</p>;
  return <GameHost {...p} Component={Component} />;
}
