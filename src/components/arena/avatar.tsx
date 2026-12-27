import type { Avatar } from "@/lib/arena/progress";

/**
 * The player's paper creature, drawn in SVG from four choices. Shared by the HUD, the profile,
 * the leaderboard and the multiplayer lobby.
 */
const BODY: Record<string, [string, string]> = {
  sky: ["#2f80ff", "#8fbaff"],
  coral: ["#ff6b5e", "#ffb0a8"],
  mint: ["#3dd6a3", "#a6f0d6"],
  sun: ["#ffc83d", "#ffe7a3"],
  night: ["#1b2340", "#4b5a8c"],
  holo: ["#7ac8ff", "#ffb7e3"],
};

export function AvatarArt({ avatar, size = 40, className }: { avatar: Avatar; size?: number; className?: string }) {
  const [base, light] = BODY[avatar.body] ?? BODY.sky;
  const id = `av-${avatar.body}`;
  const eye = avatar.body === "night" ? "#fff9f0" : "#1b2340";
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={light} />
          <stop offset="1" stopColor={base} />
        </linearGradient>
      </defs>
      {avatar.trail === "sparks" && (
        <g fill="#ffc83d">
          <path d="M8 40l2 4 4 2-4 2-2 4-2-4-4-2 4-2z" />
          <path d="M56 22l1.5 3 3 1.5-3 1.5-1.5 3-1.5-3-3-1.5 3-1.5z" />
        </g>
      )}
      {avatar.trail === "coins" && (
        <g fill="#ffc83d" stroke="#b8860b" strokeWidth="1">
          <circle cx="8" cy="46" r="4" />
          <circle cx="56" cy="44" r="3.5" />
          <circle cx="52" cy="16" r="3" />
        </g>
      )}
      {avatar.trail === "rainbow" && <path d="M4 52a28 28 0 0 1 56 0" fill="none" stroke="url(#rb)" strokeWidth="4" opacity=".7" />}
      <defs>
        <linearGradient id="rb" x1="0" x2="1">
          <stop offset="0" stopColor="#ff6b5e" />
          <stop offset=".35" stopColor="#ffc83d" />
          <stop offset=".65" stopColor="#3dd6a3" />
          <stop offset="1" stopColor="#2f80ff" />
        </linearGradient>
      </defs>
      {/* Folded-paper body: two facets and a crease. */}
      <path d="M32 12 52 24v18L32 56 12 42V24z" fill={`url(#${id})`} />
      <path d="M32 12v44L12 42V24z" fill="#000" opacity=".08" />
      <path d="M32 12 52 24 32 30 12 24z" fill="#fff" opacity=".28" />
      <Face face={avatar.face} eye={eye} />
      <Hat hat={avatar.hat} />
    </svg>
  );
}

function Face({ face, eye }: { face: string; eye: string }) {
  if (face === "cool")
    return (
      <g>
        <path d="M18 34h28v4a4 4 0 0 1-4 4h-6l-4-4-4 4h-6a4 4 0 0 1-4-4z" fill="#1b2340" />
        <path d="M27 47q5 3 10 0" stroke={eye} strokeWidth="2.2" fill="none" strokeLinecap="round" />
      </g>
    );
  if (face === "star")
    return (
      <g fill="#ffc83d" stroke={eye} strokeWidth="1">
        <path d="m25 33 1.6 3.3 3.6.5-2.6 2.5.6 3.6-3.2-1.7-3.2 1.7.6-3.6-2.6-2.5 3.6-.5z" />
        <path d="m39 33 1.6 3.3 3.6.5-2.6 2.5.6 3.6-3.2-1.7-3.2 1.7.6-3.6-2.6-2.5 3.6-.5z" />
        <path d="M27 47q5 4 10 0" stroke={eye} strokeWidth="2.2" fill="none" strokeLinecap="round" />
      </g>
    );
  return (
    <g fill={eye} stroke={eye} strokeLinecap="round">
      {face === "focus" ? (
        <>
          <path d="M22 35h6M36 35h6" strokeWidth="2.6" />
          <path d="M28 47h8" strokeWidth="2.2" />
        </>
      ) : (
        <>
          <circle cx="25" cy="37" r="2.6" stroke="none" />
          <circle cx="39" cy="37" r="2.6" stroke="none" />
          <path d={face === "grin" ? "M25 45q7 7 14 0z" : "M27 46q5 4 10 0"} strokeWidth="2.2" fill={face === "grin" ? eye : "none"} />
        </>
      )}
    </g>
  );
}

function Hat({ hat }: { hat: string }) {
  if (hat === "cap") return <path d="M18 22 32 8l14 14z" fill="#fff9f0" stroke="#1b2340" strokeWidth="1.5" strokeLinejoin="round" />;
  if (hat === "grad")
    return (
      <g stroke="#1b2340" strokeWidth="1.2" strokeLinejoin="round">
        <path d="M14 15 32 8l18 7-18 7z" fill="#1b2340" />
        <path d="M48 15v8" stroke="#ffc83d" strokeWidth="1.8" />
      </g>
    );
  if (hat === "crown") return <path d="M19 19l4-11 5 7 4-9 4 9 5-7 4 11z" fill="#ffc83d" stroke="#b8860b" strokeWidth="1.2" strokeLinejoin="round" />;
  if (hat === "plane") return <path d="M14 14 50 4 34 22l-4-6z M30 16l-2 8" fill="#fff9f0" stroke="#2f80ff" strokeWidth="1.5" strokeLinejoin="round" />;
  return null;
}
