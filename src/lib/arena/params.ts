import { isLevel, isSubject, type Difficulty, type Level, type Subject } from "./content";
import { topicById } from "./topics";

export type PlayParams = { subject: Subject; level: Level; topic: string | null; difficulty: Difficulty | null };

type Raw = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Reads subject, level, topic and difficulty from a URL, falling back to the player's own course. */
export function readPlayParams(sp: Raw, fallback: { subject: Subject; level: Level }): PlayParams {
  const subject = isSubject(one(sp.subject)) ? (one(sp.subject) as Subject) : fallback.subject;
  const level = isLevel(one(sp.level)) ? (one(sp.level) as Level) : fallback.level;
  const tp = one(sp.topic);
  const topic = tp && topicById.get(tp)?.subject === subject ? tp : null;
  const d = Number(one(sp.difficulty));
  return { subject, level, topic, difficulty: d === 1 || d === 2 || d === 3 ? d : null };
}

export function playHref(gameId: string, p: Partial<PlayParams> & { mode?: string; seed?: string }) {
  const q = new URLSearchParams();
  if (p.subject) q.set("subject", p.subject);
  if (p.level) q.set("level", p.level);
  if (p.topic) q.set("topic", p.topic);
  if (p.difficulty) q.set("difficulty", String(p.difficulty));
  if (p.mode) q.set("mode", p.mode);
  if (p.seed) q.set("r", p.seed);
  return `/arena/play/${gameId}?${q}`;
}
