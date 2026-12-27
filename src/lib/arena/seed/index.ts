import type { Item } from "../content";
import { ACCOUNTING } from "./accounting";
import { BUSINESS } from "./business";
import { buildPack } from "./dsl";
import { ECONOMICS } from "./economics";

/** Every seeded Brain Arena item, validated. Bump SEED_VERSION whenever the content changes. */
export const SEED_VERSION = 1;

let cache: Item[] | null = null;
export function seedItems(): Item[] {
  cache ??= [...ECONOMICS, ...BUSINESS, ...ACCOUNTING].flatMap(buildPack);
  return cache;
}
