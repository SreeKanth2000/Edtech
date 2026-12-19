// Reference-site motion capture for docs/UI_REVIEW.md.
//   node scripts/motion-dna.mjs <out-dir> <url> [<url> ...]
// For each URL: scroll frames at 1440x900, libraries present, GSAP tween
// eases/durations, CSS transition curves/durations, pinned elements.
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const [outDir, ...urls] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ channel: "chromium" });
const results = [];

for (const url of urls) {
  const name = new URL(url).hostname.replace(/^www\./, "").replace(/\W+/g, "-");
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const rec = { url, name, frames: [] };
  try {
    // Record every GSAP tween created, before page scripts run.
    await page.addInitScript(() => {
      window.__tweens = [];
      const hook = () => {
        const g = window.gsap;
        if (!g || g.__hooked) return;
        g.__hooked = true;
        for (const m of ["to", "from", "fromTo"]) {
          const orig = g[m].bind(g);
          g[m] = (...a) => {
            const vars = a[a.length - 1] && typeof a[a.length - 1] === "object" ? a[m === "fromTo" ? 2 : 1] : {};
            try {
              window.__tweens.push({
                ease: typeof vars?.ease === "string" ? vars.ease : vars?.ease ? "custom" : "default",
                duration: vars?.duration ?? null,
                stagger: vars?.stagger ? (typeof vars.stagger === "number" ? vars.stagger : "object") : null,
                scroll: Boolean(vars?.scrollTrigger),
                props: Object.keys(vars || {}).filter((k) => !["ease", "duration", "delay", "stagger", "scrollTrigger", "onComplete", "onUpdate", "onStart", "overwrite", "paused", "repeat", "yoyo", "immediateRender"].includes(k)),
              });
            } catch {}
            return orig(...a);
          };
        }
      };
      const iv = setInterval(hook, 30);
      setTimeout(() => clearInterval(iv), 15000);
    });
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
    await page.waitForTimeout(5000);
    const total = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let i = 0; i < 6; i++) {
      const f = path.join(outDir, `${name}-${i}.jpg`);
      await page.screenshot({ path: f, type: "jpeg", quality: 60 });
      rec.frames.push(f);
      await page.mouse.move(720, 450);
      await page.mouse.wheel(0, Math.min(total, 6000) / 6);
      await page.waitForTimeout(1300);
    }
    Object.assign(
      rec,
      await page.evaluate(() => {
        const libs = {
          gsap: Boolean(window.gsap),
          gsapVersion: window.gsap?.version ?? null,
          ScrollTrigger: Boolean(window.ScrollTrigger || window.gsap?.core?.globals?.()?.ScrollTrigger),
          lenis: Boolean(window.lenis || window.Lenis || document.documentElement.classList.contains("lenis")),
          three: Boolean(window.THREE || window.__THREE__),
          canvasCount: document.querySelectorAll("canvas").length,
          framer: Boolean(document.querySelector("[data-framer-appear-id],[style*='--framer']")),
          webflow: Boolean(window.Webflow),
        };
        const curves = {};
        const durations = {};
        let n = 0;
        for (const el of document.querySelectorAll("*")) {
          const cs = getComputedStyle(el);
          if (cs.transitionDuration && cs.transitionDuration !== "0s") {
            n++;
            for (const t of cs.transitionTimingFunction.split(/,(?![^(]*\))/)) curves[t.trim()] = (curves[t.trim()] || 0) + 1;
            for (const d of cs.transitionDuration.split(",")) durations[d.trim()] = (durations[d.trim()] || 0) + 1;
          }
        }
        const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 6);
        const pins = document.querySelectorAll(".pin-spacer").length;
        const tw = window.__tweens || [];
        const eases = {};
        const tDur = {};
        const props = {};
        for (const t of tw) {
          eases[t.ease] = (eases[t.ease] || 0) + 1;
          if (t.duration != null) tDur[t.duration] = (tDur[t.duration] || 0) + 1;
          for (const p of t.props) props[p] = (props[p] || 0) + 1;
        }
        return {
          libs,
          cssTransitions: { elements: n, curves: top(curves), durations: top(durations) },
          gsap: { tweens: tw.length, scrollLinked: tw.filter((t) => t.scroll).length, eases: top(eases), durations: top(tDur), props: top(props), staggers: [...new Set(tw.map((t) => t.stagger).filter(Boolean))].slice(0, 6) },
          pins,
          fonts: [...new Set([...document.querySelectorAll("h1,h2,p,a,button")].slice(0, 80).map((e) => getComputedStyle(e).fontFamily.split(",")[0].replace(/"/g, "")))].slice(0, 5),
          cursor: Boolean(document.querySelector("[class*='cursor' i]")),
          audio: document.querySelectorAll("audio").length > 0 || Boolean(window.AudioContext && window.Howler),
        };
      }),
    );
  } catch (e) {
    rec.error = e.message.split("\n")[0];
  }
  results.push(rec);
  await page.close();
  console.log("done", url, rec.error ?? "");
}
await browser.close();
fs.writeFileSync(path.join(outDir, "motion-dna.json"), JSON.stringify(results, null, 1));
for (const r of results) {
  console.log(`\n## ${r.url}${r.error ? " ERROR " + r.error : ""}`);
  if (r.libs) {
    console.log("libs", JSON.stringify(r.libs));
    console.log("css", JSON.stringify(r.cssTransitions));
    console.log("gsap", JSON.stringify(r.gsap));
    console.log("pins", r.pins, "fonts", r.fonts.join(" | "), "cursorEl", r.cursor, "audio", r.audio);
  }
}
