// Needs (not project deps): npm i --no-save opentype.js @fontsource/fredoka @fontsource/instrument-serif
// Run: node scripts/brand/gen-logo.cjs . && node scripts/brand/render-icons.cjs "$PWD"
// Renders PNG/ICO icons and share images. node raster.cjs <repoRoot>
const fs = require("fs"), path = require("path");
const { chromium } = require(path.join(process.argv[2], "node_modules/playwright"));
const root = process.argv[2];
const P = JSON.parse(fs.readFileSync(path.join(require("os").tmpdir(), "ha-logo-parts.json"), "utf8"));
const fontUrl = (p) => "data:font/woff;base64," + fs.readFileSync(require.resolve("@fontsource/" + p)).toString("base64");
const BG = "#FFF8EE", INK = "#1B2340";
const mark = (body, size, extra = "") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}" ${extra}>${body}</svg>`;

(async () => {
  const b = await chromium.launch();
  const page = await b.newPage();
  async function shot(html, w, h, file, transparent = false) {
    await page.setViewportSize({ width: w, height: h });
    await page.setContent(`<html><head><style>
      @font-face{font-family:Fredoka;font-weight:600;src:url(${fontUrl("fredoka/files/fredoka-latin-600-normal.woff")})}
      @font-face{font-family:Nunito;src:local("Arial")}
      @font-face{font-family:Serif;font-style:italic;src:url(${fontUrl("instrument-serif/files/instrument-serif-latin-400-italic.woff")})}
      html,body{margin:0;width:${w}px;height:${h}px;overflow:hidden;${transparent ? "background:transparent" : ""}}</style></head><body>${html}</body></html>`);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(150);
    return page.screenshot({ path: file, omitBackground: transparent });
  }
  const icons = path.join(root, "public/icons");
  fs.mkdirSync(icons, { recursive: true });

  // Favicon PNGs (transparent, simple mark, slightly enlarged so it fills the tile).
  const fav = {};
  for (const s of [16, 32, 48]) {
    const f = path.join(require("os").tmpdir(), `ha-fav-${s}.png`);
    await shot(`<div style="display:grid;place-items:center;width:${s}px;height:${s}px">${mark(P.markSimple, s * 1.12, 'style="margin-top:-' + s * 0.08 + 'px"')}</div>`, s, s, f, true);
    fav[s] = fs.readFileSync(f);
  }
  // ICO with embedded PNGs.
  const n = 3, header = Buffer.alloc(6 + 16 * n);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(n, 4);
  let offset = header.length;
  [16, 32, 48].forEach((s, i) => {
    const e = 6 + 16 * i;
    header.writeUInt8(s, e); header.writeUInt8(s, e + 1); header.writeUInt16LE(1, e + 4); header.writeUInt16LE(32, e + 6);
    header.writeUInt32LE(fav[s].length, e + 8); header.writeUInt32LE(offset, e + 12); offset += fav[s].length;
  });
  fs.writeFileSync(path.join(root, "src/app/favicon.ico"), Buffer.concat([header, fav[16], fav[32], fav[48]]));
  fs.copyFileSync(path.join(require("os").tmpdir(), "ha-fav-32.png"), path.join(icons, "favicon-32.png"));
  fs.copyFileSync(path.join(require("os").tmpdir(), "ha-fav-16.png"), path.join(icons, "favicon-16.png"));

  // App tiles: mark on warm white. Apple 180 (iOS rounds the corners itself), PWA 192/512, maskable (safe zone 80%).
  const tile = (s, pad) => `<div style="display:grid;place-items:center;width:${s}px;height:${s}px;background:${BG}">${mark(P.mark, s * (1 - pad * 2))}</div>`;
  await shot(tile(180, 0.16), 180, 180, path.join(root, "src/app/apple-icon.png"));
  await shot(tile(192, 0.14), 192, 192, path.join(icons, "icon-192.png"));
  await shot(tile(512, 0.14), 512, 512, path.join(icons, "icon-512.png"));
  await shot(tile(512, 0.24), 512, 512, path.join(icons, "maskable-512.png"));

  // Share image 1200×630.
  const og = `<div style="position:relative;width:1200px;height:630px;background:linear-gradient(165deg,#DDEBFF 0%,#F2F7FF 42%,${BG} 75%,#FFF0D6 100%);font-family:Fredoka;color:${INK};overflow:hidden">
    <div style="position:absolute;left:-60px;top:70px;width:300px;height:64px;border-radius:99px;background:#fff;opacity:.85;box-shadow:0 10px 0 -4px rgb(27 35 64/.06)"></div>
    <div style="position:absolute;right:120px;top:40px;width:200px;height:48px;border-radius:99px;background:#fff;opacity:.75"></div>
    <div style="position:absolute;right:-40px;bottom:120px;width:260px;height:58px;border-radius:99px;background:#fff;opacity:.7"></div>
    <div style="position:absolute;left:96px;top:120px">${mark(P.mark, 180)}</div>
    <div style="position:absolute;left:96px;top:322px;font-size:104px;font-weight:600;letter-spacing:-2px;line-height:1">High <span style="font-family:Serif;font-style:italic;font-weight:400;font-size:126px;letter-spacing:0;margin-right:-10px">A</span>chievers</div>
    <div style="position:absolute;left:100px;top:452px;font-size:34px;font-weight:600;color:#1A5FD6">Economics, Business &amp; Accounting for top grades</div>
    <div style="position:absolute;left:100px;top:522px;display:flex;gap:12px;font-size:22px;font-weight:600">
      ${["IGCSE", "O Level", "AS & A Level", "IB Diploma", "AP"].map((t, i) => `<span style="padding:8px 18px;border-radius:99px;background:#fff;box-shadow:0 2px 0 rgb(27 35 64/.08);border-bottom:3px solid ${["#2F80FF", "#3DD6A3", "#FF6B5E", "#FFC83D", "#8B6CFF"][i]}">${t.replace("&", "&amp;")}</span>`).join("")}
    </div></div>`;
  await shot(og, 1200, 630, path.join(root, "src/app/opengraph-image.png"));
  fs.copyFileSync(path.join(root, "src/app/opengraph-image.png"), path.join(root, "src/app/twitter-image.png"));

  // Preview sheet of every SVG for review.
  const files = fs.readdirSync(path.join(root, "public/brand")).filter((f) => f.endsWith(".svg"));
  const cells = files.map((f) => { const dark = /dark|white/.test(f); return `<div style="background:${dark ? "#141A33" : BG};padding:14px;display:grid;place-items:center;height:110px"><img src="data:image/svg+xml;base64,${fs.readFileSync(path.join(root, "public/brand", f)).toString("base64")}" style="max-height:100px;max-width:300px"></div>`; }).join("");
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(3,1fr);gap:4px">${cells}</body>`);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(root, "docs/brand-sheet.png"), fullPage: true });
  await b.close();
  console.log("done");
})();
