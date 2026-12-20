/**
 * Paper illustrations for subject pages, one per kind of subject. Lines draw
 * themselves in (stroke-dashoffset, pathLength 1) and the sheet floats gently;
 * all CSS, so they render on the server and stop for reduced motion.
 */
export function SubjectArt({ subjectId, accent, className = "" }: { subjectId: string; accent: string; className?: string }) {
  const kind = subjectId.includes("account") ? "ledger" : subjectId.includes("business") ? "growth" : "curves";
  return (
    <div aria-hidden className={`subject-art relative ${className}`} style={{ "--accent": accent } as React.CSSProperties}>
      {/* Back sheet, tilted, for a stacked-paper feel. */}
      <div className="absolute inset-0 translate-x-3 translate-y-3 rotate-3 rounded-[28px] bg-[color-mix(in_oklab,var(--accent)_45%,#fff)]" />
      <svg viewBox="0 0 320 260" className="relative w-full rounded-[28px] bg-[#fffaf2] shadow-[0_30px_60px_-30px_rgb(27_35_64/0.5)] ring-1 ring-[#ede5d8]">
        {/* Grid paper */}
        {Array.from({ length: 9 }, (_, i) => (
          <line key={`h${i}`} x1="24" x2="296" y1={30 + i * 25} y2={30 + i * 25} stroke="#1b2340" strokeOpacity="0.06" />
        ))}
        {Array.from({ length: 11 }, (_, i) => (
          <line key={`v${i}`} y1="30" y2="230" x1={24 + i * 27.2} x2={24 + i * 27.2} stroke="#1b2340" strokeOpacity="0.06" />
        ))}
        {kind === "curves" && (
          <>
            <path className="draw" d="M48 40v170h228" fill="none" stroke="#1b2340" strokeWidth="3" strokeLinecap="round" pathLength={1} />
            <path className="draw [animation-delay:250ms]" d="M70 60 Q150 140 250 195" fill="none" stroke="var(--accent)" strokeWidth="6" strokeLinecap="round" pathLength={1} />
            <path className="draw [animation-delay:450ms]" d="M70 195 Q160 130 250 60" fill="none" stroke="#2f80ff" strokeWidth="6" strokeLinecap="round" pathLength={1} />
            <path className="pop [animation-delay:800ms]" d="M159 130v80M48 130h111" fill="none" stroke="#1b2340" strokeWidth="2" strokeDasharray="4 6" />
            <circle className="pop [animation-delay:950ms]" cx="159" cy="130" r="9" fill="#ffc83d" stroke="#1b2340" strokeWidth="2.5" />
            <text x="256" y="58" className="fill-[#1b2340] font-display text-[15px] font-semibold">S</text>
            <text x="256" y="206" className="fill-[#1b2340] font-display text-[15px] font-semibold">D</text>
          </>
        )}
        {kind === "growth" && (
          <>
            <path className="draw" d="M48 40v170h228" fill="none" stroke="#1b2340" strokeWidth="3" strokeLinecap="round" pathLength={1} />
            {[60, 90, 75, 125, 150].map((h, i) => (
              <rect
                key={i}
                className="grow"
                style={{ animationDelay: `${200 + i * 90}ms` }}
                x={70 + i * 42}
                y={210 - h}
                width="26"
                height={h}
                rx="5"
                fill={i === 4 ? "var(--accent)" : "#2f80ff"}
                fillOpacity={i === 4 ? 1 : 0.35 + i * 0.12}
              />
            ))}
            <path className="draw [animation-delay:700ms]" d="M80 140 L124 112 L166 124 L208 80 L250 52" fill="none" stroke="#1b2340" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" pathLength={1} />
            <path className="pop [animation-delay:1100ms]" d="M240 44l16 6-8 14" fill="none" stroke="#1b2340" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          </>
        )}
        {kind === "ledger" && (
          <>
            <path className="draw" d="M160 40v176M60 64h200" fill="none" stroke="#1b2340" strokeWidth="3" strokeLinecap="round" pathLength={1} />
            <text x="96" y="56" className="fill-[#1b2340] font-display text-[14px] font-semibold">Debit</text>
            <text x="190" y="56" className="fill-[#1b2340] font-display text-[14px] font-semibold">Credit</text>
            {[0, 1, 2, 3].map((i) => (
              <g key={i}>
                <rect className="grow-x" style={{ animationDelay: `${250 + i * 110}ms` }} x="74" y={84 + i * 28} width={[64, 48, 70, 40][i]} height="10" rx="5" fill="#2f80ff" fillOpacity="0.45" />
                <rect className="grow-x" style={{ animationDelay: `${300 + i * 110}ms` }} x="176" y={84 + i * 28} width={[52, 70, 44, 56][i]} height="10" rx="5" fill="var(--accent)" fillOpacity="0.7" />
              </g>
            ))}
            <path className="draw [animation-delay:800ms]" d="M60 204h200" fill="none" stroke="#1b2340" strokeWidth="2.5" pathLength={1} />
            <path className="draw [animation-delay:900ms]" d="M60 210h200" fill="none" stroke="#1b2340" strokeWidth="2.5" pathLength={1} />
            <circle className="pop [animation-delay:1150ms]" cx="160" cy="226" r="11" fill="#3dd6a3" stroke="#1b2340" strokeWidth="2.5" />
            <path className="draw [animation-delay:1250ms]" d="M154 226l4 4 8-9" fill="none" stroke="#1b2340" strokeWidth="2.5" strokeLinecap="round" pathLength={1} />
          </>
        )}
      </svg>
    </div>
  );
}
