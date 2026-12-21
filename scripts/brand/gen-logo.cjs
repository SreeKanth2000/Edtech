// Needs (not project deps): npm i --no-save opentype.js @fontsource/fredoka @fontsource/instrument-serif
// Run: node scripts/brand/gen-logo.cjs . && node scripts/brand/render-icons.cjs "$PWD"
// Generates the High Achievers logo files. node gen.cjs <repoRoot>
const fs = require("fs"), path = require("path"), opentype = require("opentype.js");
const root = process.argv[2];
const F = (p) => { const b = fs.readFileSync(require.resolve("@fontsource/" + p)); return opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const fredoka = F("fredoka/files/fredoka-latin-600-normal.woff");
const serif = F("instrument-serif/files/instrument-serif-latin-400-italic.woff");

const INK = "#1B2340";
// ---- The mark (viewBox 0 0 64 64). Same pieces as src/components/marketing/logo.tsx.
const PIECES = [
  ["hill", "1,58 19,27 33,58", "#3DD6A3"],
  ["hill-shade", "19,27 33,58 26,58", "#25B887"],
  ["peak-light", "11,58 36,7 39,58", "#2F80FF"],
  ["peak-shade", "36,7 63,58 39,58", "#1A5FD6"],
  ["cap-light", "36,7 29,21.3 32.6,19 35.4,22.8 37,24", "#FFFFFF"],
  ["cap-shade", "36,7 37,24 39.6,20.4 42.6,19.5", "#D6E6FF"],
  ["ridge", "41,58 52,45 63,58", "#FF6B5E"],
  ["ridge-shade", "52,45 63,58 55,58", "#E9554A"],
];
const STAR = "M52 2.5l2.3 5.6 5.7 2.4-5.7 2.3L52 18.5l-2.3-5.7-5.7-2.3 5.7-2.4z";
const GLASS = "18.5,53 31.5,27.5 26.5,53";
// Single colour: one ink, facets told apart by opacity; snow cap knocked out.
const MONO_OP = { hill: 0.55, "hill-shade": 0.7, "peak-light": 0.85, "peak-shade": 1, ridge: 0.7, "ridge-shade": 0.85 };

function markBody(mode, color = INK, { glass = true } = {}) {
  if (mode === "mono")
    return PIECES.filter(([id]) => !id.startsWith("cap")).map(([id, pts]) => `<polygon points="${pts}" fill="${color}" fill-opacity="${MONO_OP[id]}"/>`).join("") +
      `<path d="${STAR}" fill="${color}"/>`;
  const defs = glass ? `<defs><linearGradient id="ha-glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset=".5" stop-color="#C9F5FF" stop-opacity=".35"/><stop offset="1" stop-color="#FFE2F1" stop-opacity=".1"/></linearGradient></defs>` : "";
  const polys = PIECES.map(([, pts, fill]) => `<polygon points="${pts}" fill="${fill}"/>`);
  if (glass) polys.splice(6, 0, `<polygon points="${GLASS}" fill="url(#ha-glass)"/>`);
  return defs + polys.join("") + `<path d="${STAR}" fill="#FFC83D"/>`;
}
const svg = (w, h, body, title = "High Achievers") =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${title}"><title>${title}</title>${body}</svg>\n`;

// ---- Wordmark outlines: "High " + italic serif "A" + "chievers", Fredoka 600 at 40 units.
function wordmark(size = 40) {
  const parts = [[fredoka, "High "], [serif, "A", 1.16], [fredoka, "chievers"]];
  let x = 0, d = "";
  for (const [font, text, scale = 1] of parts) {
    const p = font.getPath(text, x, size * 0.8, size * scale);
    d += p.toPathData(2);
    x += font.getAdvanceWidth(text, size * scale) + (font === serif ? 1.5 : 0);
  }
  const bb = new opentype.Path(); // bounds via a combined path
  return { d, width: Math.ceil(x), height: size };
}
const wm = wordmark();
const wmPath = (fill) => `<path d="${wm.d}" fill="${fill}"/>`;

const out = path.join(root, "public/brand");
fs.mkdirSync(out, { recursive: true });
const files = {};
files["mark.svg"] = svg(64, 64, markBody("color"));
files["mark-mono.svg"] = svg(64, 64, markBody("mono"));
files["mark-white.svg"] = svg(64, 64, markBody("mono", "#FFFFFF"));
for (const [suffix, text, mode] of [["", INK, "color"], ["-dark", "#FFFFFF", "color"], ["-mono", INK, "mono"], ["-white", "#FFFFFF", "mono-white"]]) {
  const mk = mode === "color" ? markBody("color") : markBody("mono", text);
  files[`wordmark${suffix}.svg`] = svg(wm.width, 50, `<g transform="translate(0 5)">${wmPath(text)}</g>`);
  // Horizontal: mark 56 tall, wordmark beside it.
  const hw = 64 + 14 + wm.width;
  files[`logo-horizontal${suffix}.svg`] = svg(hw, 64, `<g>${mk}</g><g transform="translate(78 ${(64 - 40) / 2 + 2})">${wmPath(text)}</g>`);
  // Stacked: mark centred above the wordmark.
  const sw = Math.max(wm.width, 96), mx = (sw - 96) / 2;
  files[`logo-stacked${suffix}.svg`] = svg(sw, 96 + 12 + 46, `<g transform="translate(${mx} 0) scale(1.5)">${mk}</g><g transform="translate(${(sw - wm.width) / 2} 108)">${wmPath(text)}</g>`);
}
for (const [n, s] of Object.entries(files)) fs.writeFileSync(path.join(out, n), s);
// App icon (SVG favicon) – the colour mark.
fs.writeFileSync(path.join(root, "src/app/icon.svg"), files["mark.svg"]);
// For the raster step.
fs.writeFileSync(path.join(require("os").tmpdir(), "ha-logo-parts.json"), JSON.stringify({ mark: markBody("color"), markSimple: markBody("color", INK, { glass: false }), wm: wm.d, wmWidth: wm.width }));
console.log(Object.keys(files).join(" "), "| wordmark width", wm.width);
