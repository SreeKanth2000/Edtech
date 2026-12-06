import { ImageResponse } from "next/og";
import { brand } from "@/config/brand";

export const alt = `${brand.name}: Learn smarter, play harder. Online courses for Class 1 to 12.`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Low-poly paper planet, drawn as flat SVG facets (same palette as the 3D scene). */
function Planet() {
  const facets: [string, string][] = [
    ["M210 40 L300 110 L210 210 Z", "#69b4ff"],
    ["M210 40 L120 110 L210 210 Z", "#5fd6a5"],
    ["M120 110 L60 210 L210 210 Z", "#4b98f5"],
    ["M300 110 L360 210 L210 210 Z", "#47c191"],
    ["M60 210 L130 320 L210 210 Z", "#ffd25e"],
    ["M360 210 L290 320 L210 210 Z", "#69b4ff"],
    ["M130 320 L210 380 L210 210 Z", "#5fd6a5"],
    ["M290 320 L210 380 L210 210 Z", "#4b98f5"],
    ["M210 40 L120 110 L80 90 Z", "#ffe7b3"],
    ["M60 210 L40 200 L120 110 Z", "#5fd6a5"],
    ["M360 210 L380 200 L300 110 Z", "#ffd25e"],
  ];
  return (
    <svg width="420" height="420" viewBox="0 0 420 420">
      <ellipse cx="210" cy="405" rx="150" ry="14" fill="rgba(27,35,64,0.10)" />
      <circle cx="210" cy="210" r="172" fill="#4b98f5" />
      {facets.map(([d, c], i) => (
        <path key={i} d={d} fill={c} stroke="rgba(27,35,64,0.08)" strokeWidth="2" />
      ))}
      <path d="M150 128 L172 96 L194 128 Z" fill="#3fbf8a" />
      <path d="M232 118 L250 90 L268 118 Z" fill="#7fe0b8" />
      <rect x="190" y="200" width="44" height="30" fill="#fff" />
      <path d="M184 202 L212 180 L240 202 Z" fill="#ff6b5e" />
      <circle cx="350" cy="70" r="28" fill="rgba(255,255,255,0.55)" stroke="rgba(255,255,255,0.9)" strokeWidth="3" />
      <circle cx="60" cy="330" r="18" fill="rgba(255,255,255,0.55)" stroke="rgba(255,255,255,0.9)" strokeWidth="3" />
      <path d="M20 60 L70 44 L58 74 L50 62 Z" fill="#fff" stroke="rgba(27,35,64,0.25)" strokeWidth="2" />
    </svg>
  );
}

/** Social preview (1200×630): the headline beside a still of the paper planet. */
export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 80px",
          background: "linear-gradient(180deg, #fff9f0 0%, #fdf4ea 55%, #dcecff 100%)",
          color: "#1b2340",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", maxWidth: 620 }}>
          <div style={{ display: "flex", fontSize: 30, fontWeight: 700, color: "#1a5fd6" }}>{brand.name}</div>
          <div style={{ display: "flex", flexDirection: "column", marginTop: 24, fontSize: 84, fontWeight: 800, lineHeight: 1.02, letterSpacing: -2 }}>
            <span>Learn smarter,</span>
            <span>play harder.</span>
          </div>
          <div style={{ display: "flex", marginTop: 28, fontSize: 32, color: "#5a6380" }}>
            Online courses for Class 1 to 12 · CBSE, ICSE, State
          </div>
        </div>
        <Planet />
      </div>
    ),
    size,
  );
}
