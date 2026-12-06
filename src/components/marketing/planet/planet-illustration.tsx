/**
 * Static paper-planet illustration (pure SVG, server-rendered, no JS).
 * Shown while the 3D scene loads, on low-tier devices, and as the still
 * images of the journey stops when motion is reduced.
 */
type Variant = "hero" | "beginnings" | "understanding" | "boards";

const facet = "rgba(27,35,64,0.16)";

export function PlanetIllustration({ variant = "hero", className = "" }: { variant?: Variant; className?: string }) {
  const id = `pi-${variant}`;
  return (
    <svg viewBox="0 0 600 600" className={className} aria-hidden focusable="false">
      <defs>
        <clipPath id={`${id}-clip`}>
          <circle cx="300" cy="300" r="160" />
        </clipPath>
        <radialGradient id={`${id}-bubble`} cx="35%" cy="30%" r="70%">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.95" />
          <stop offset="0.35" stopColor="#dff0ff" stopOpacity="0.35" />
          <stop offset="0.8" stopColor="#ffd8f0" stopOpacity="0.25" />
          <stop offset="1" stopColor="#9cc8ff" stopOpacity="0.6" />
        </radialGradient>
        <radialGradient id={`${id}-shade`} cx="30%" cy="25%" r="85%">
          <stop offset="0.55" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#1b2340" stopOpacity="0.28" />
        </radialGradient>
      </defs>

      {/* shadow */}
      <ellipse cx="300" cy="520" rx="150" ry="18" fill="#1b2340" opacity="0.1" />

      {/* sun and the open storybook the planet floats above */}
      <g stroke="rgba(27,35,64,0.12)">
        <circle cx="520" cy="80" r="34" fill="#ffd25e" />
        <polygon points="104,548 300,568 496,548 506,566 300,590 94,566" fill="#ff8a7e" />
        <polygon points="128,500 300,522 300,578 108,552" fill="#fffaf2" />
        <polygon points="300,522 472,500 492,552 300,578" fill="#f7efe1" />
      </g>
      <ellipse cx="300" cy="528" rx="120" ry="12" fill="#ffc83d" opacity="0.35" />

      {/* orbits */}
      <ellipse cx="300" cy="300" rx="265" ry="80" fill="none" stroke="#1b2340" strokeOpacity="0.12" strokeDasharray="4 10" transform="rotate(-14 300 300)" />
      <ellipse cx="300" cy="300" rx="240" ry="120" fill="none" stroke="#1b2340" strokeOpacity="0.1" strokeDasharray="4 10" transform="rotate(22 300 300)" />

      {/* planet: faceted bands */}
      <g clipPath={`url(#${id}-clip)`}>
        <rect x="120" y="120" width="360" height="360" fill="#69b4ff" />
        <polygon points="120,120 480,120 480,215 400,240 300,205 200,235 120,210" fill="#5fd6a5" />
        <polygon points="200,235 300,205 340,262 250,292 170,270" fill="#47c191" />
        <polygon points="340,262 400,240 480,255 480,320 410,330" fill="#5fd6a5" />
        <polygon points="410,330 480,320 480,400 430,390" fill="#ffd25e" />
        <polygon points="150,330 250,315 290,380 210,410 130,385" fill="#5fd6a5" />
        <polygon points="250,315 330,340 290,380" fill="#ffd25e" />
        <polygon points="120,430 220,420 300,480 120,480" fill="#47c191" />
        <polygon points="300,205 400,240 340,262" fill="#7fe0b8" />
        <polygon points="230,170 300,150 330,190 260,200" fill="#ffd25e" />
        <path d="M120 300 L480 300 M300 120 L300 480 M160 180 L440 420 M440 180 L160 420" stroke={facet} strokeWidth="1.5" />
        <rect x="120" y="120" width="360" height="360" fill={`url(#${id}-shade)`} />
      </g>
      <circle cx="300" cy="300" r="160" fill="none" stroke="#1b2340" strokeOpacity="0.15" strokeWidth="2" />

      {/* trees + school on top */}
      <g stroke={facet}>
        <polygon points="232,160 246,126 260,160" fill="#3fbf8a" />
        <polygon points="350,158 362,128 374,158" fill="#7fe0b8" />
        <polygon points="378,170 388,146 398,170" fill="#3fbf8a" />
        <rect x="278" y="128" width="46" height="28" fill="#fffaf2" />
        <polygon points="272,130 301,106 330,130" fill="#ff8a7e" />
        <rect x="296" y="140" width="10" height="16" fill="#3d7cf0" />
      </g>

      {/* paper objects */}
      <g stroke="rgba(27,35,64,0.28)" strokeWidth="1.5" strokeLinejoin="round">
        {/* book */}
        <polygon points="70,250 118,236 120,272 72,286" fill="#ff8a7e" />
        <polygon points="118,236 166,250 164,286 120,272" fill="#ff7a6d" />
        {/* paper plane */}
        <polygon points="470,170 545,140 500,200" fill="#fffaf2" />
        <polygon points="500,200 545,140 510,215" fill="#efe6d8" />
        {/* pencil */}
        <g transform="rotate(35 480 430)">
          <rect x="455" y="420" width="64" height="18" fill="#ffd25e" />
          <polygon points="519,420 540,429 519,438" fill="#f2c48d" />
          <rect x="447" y="420" width="10" height="18" fill="#ff8a7e" />
        </g>
        {/* atom */}
        <g transform="translate(110 430)" fill="none">
          <ellipse rx="34" ry="12" stroke="#6fa8ff" strokeWidth="5" />
          <ellipse rx="34" ry="12" stroke="#6fdcb6" strokeWidth="5" transform="rotate(60)" />
          <ellipse rx="34" ry="12" stroke="#ffd25e" strokeWidth="5" transform="rotate(-60)" />
          <circle r="8" fill="#ff8a7e" />
        </g>
      </g>

      {/* stage extras for the journey stills */}
      {variant === "beginnings" && (
        <g stroke="rgba(27,35,64,0.3)" strokeWidth="1.5" fontFamily="var(--font-fredoka), sans-serif" fontWeight="700" fontSize="26" textAnchor="middle">
          {[
            ["A", 205, 120, "#ff8a7e"],
            ["B", 250, 95, "#ffd25e"],
            ["C", 300, 82, "#6fdcb6"],
            ["1", 350, 95, "#6fa8ff"],
            ["2", 395, 120, "#ff8a7e"],
            ["3", 300, 40, "#ffd25e"],
          ].map(([ch, x, y, c]) => (
            <g key={String(ch)} transform={`translate(${x} ${y})`}>
              <rect x="-20" y="-20" width="40" height="40" rx="4" fill={String(c)} />
              <text y="9" fill="#1b2340" stroke="none">
                {ch}
              </text>
            </g>
          ))}
        </g>
      )}
      {variant === "understanding" && (
        <g stroke="rgba(27,35,64,0.3)" strokeWidth="1.5">
          <polygon points="190,170 230,120 270,170" fill="#47c191" />
          <polygon points="330,170 370,120 410,170" fill="#47c191" />
          <path d="M230 128 Q300 70 370 128" fill="none" stroke="#f2c48d" strokeWidth="10" strokeLinecap="round" />
          {[245, 265, 285, 305, 325, 345].map((x) => (
            <line key={x} x1={x} y1="112" x2={x} y2="96" stroke="#c99a62" strokeWidth="3" />
          ))}
        </g>
      )}
      {variant === "boards" && (
        <g stroke="rgba(27,35,64,0.3)" strokeWidth="1.5" transform="rotate(30 440 120)">
          <path d="M440 60 C455 80 458 120 452 150 L428 150 C422 120 425 80 440 60Z" fill="#fffaf2" />
          <circle cx="440" cy="105" r="9" fill="#6fa8ff" />
          <polygon points="428,140 412,165 428,158" fill="#ff8a7e" />
          <polygon points="452,140 468,165 452,158" fill="#ff8a7e" />
          <polygon points="432,152 440,182 448,152" fill="#ffd25e" />
          <path d="M440 190 C430 260 380 330 300 350" fill="none" strokeDasharray="5 9" stroke="#1b2340" strokeOpacity="0.25" />
        </g>
      )}

      {/* glass bubbles */}
      {[
        [520, 300, 26],
        [80, 150, 20],
        [190, 520, 16],
        [450, 520, 30],
        [560, 450, 12],
        [40, 360, 14],
      ].map(([x, y, r]) => (
        <g key={`${x}-${y}`}>
          <circle cx={x} cy={y} r={r} fill={`url(#${id}-bubble)`} stroke="#9cc8ff" strokeOpacity="0.6" />
          <ellipse cx={x - r * 0.35} cy={y - r * 0.4} rx={r * 0.28} ry={r * 0.16} fill="#fff" opacity="0.9" transform={`rotate(-30 ${x - r * 0.35} ${y - r * 0.4})`} />
        </g>
      ))}
    </svg>
  );
}
