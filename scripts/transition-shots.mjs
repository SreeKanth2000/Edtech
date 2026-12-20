// Records page transitions frame by frame: node scripts/transition-shots.mjs <outDir>
import { chromium } from "playwright";
import fs from "node:fs";
const out = process.argv[2] ?? "docs/ui-review/transitions";
fs.mkdirSync(out, { recursive: true });
const BASE = "http://localhost:3100";
const browser = await chromium.launch();
const errors = [];

async function record(page, name, act, frames = 7, gap = 70) {
  const shots = [];
  const p = act();
  for (let i = 0; i < frames; i++) {
    shots.push(page.screenshot({ path: `${out}/${name}-f${i}.png` }).catch(() => {}));
    await page.waitForTimeout(gap);
  }
  await p;
  await Promise.all(shots);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/${name}-end.png` });
  const vt = await page.evaluate(() => ({ path: location.pathname, scroll: Math.round(scrollY) }));
  console.log(name, JSON.stringify(vt));
}

for (const width of [1440, 360]) {
  const ctx = await browser.newContext({ viewport: { width, height: width > 500 ? 900 : 760 } });
  await ctx.addInitScript(() => sessionStorage.setItem("site-loader-seen", "1"));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${width} pageerror ${e.message}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`${width} console ${m.text()}`));
  const w = width;

  await page.goto(`${BASE}/courses`, { waitUntil: "networkidle" });
  await page.waitForTimeout(800);
  await record(page, `${w}-courses-to-subject`, () => page.locator('a[href="/courses/igcse/economics"]').first().click());
  await page.mouse.wheel(0, 900);
  await page.waitForTimeout(500);
  await record(page, `${w}-subject-to-related`, () => page.locator('a[href^="/courses/a-level/"], a[href^="/courses/o-level/"]').last().click());
  await record(page, `${w}-browser-back`, () => page.goBack());
  await record(page, `${w}-breadcrumb-back`, () => page.locator('nav a[href="/courses"], a[href="/courses"]').first().click());

  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  await page.waitForTimeout(600);
  await record(page, `${w}-login-to-signup`, () => page.locator('a[href^="/signup"]').first().click());
  await record(page, `${w}-signup-to-login`, () => page.locator('a[href^="/login"]').last().click());
  await ctx.close();
}
await browser.close();
console.log(errors.length ? errors.join("\n") : "no errors");
