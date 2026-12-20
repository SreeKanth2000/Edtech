/**
 * Courses menu and subject pages: closed / open / expanded, opening frames,
 * and the subject-page morph, at 360 and 1440. Usage:
 *   node scripts/menu-shots.mjs <out-dir> [--base http://localhost:3100]
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const out = process.argv[2] ?? "docs/ui-review/menu";
const base = process.argv.includes("--base") ? process.argv[process.argv.indexOf("--base") + 1] : "http://localhost:3100";
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: "chromium" });

for (const w of [1440, 360]) {
  const p = await b.newPage({ viewport: { width: w, height: w > 400 ? 900 : 780 } });
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.message.slice(0, 160)));
  p.on("console", (m) => m.type() === "error" && errs.push(m.text().slice(0, 160)));
  // Skip the first-visit loader.
  await p.addInitScript(() => sessionStorage.setItem("site-loader-seen", "1"));
  await p.goto(base + "/courses", { waitUntil: "networkidle", timeout: 180000 });
  await p.waitForTimeout(1500);
  await p.screenshot({ path: `${out}/courses@${w}.png`, fullPage: true });

  await p.goto(base + "/", { waitUntil: "networkidle", timeout: 180000 });
  await p.waitForTimeout(2500);
  const trigger = w > 1000 ? p.locator("header [data-courses-trigger]") : p.locator("main [data-courses-trigger]").first();
  if (w <= 1000) await trigger.scrollIntoViewIfNeeded();
  await p.screenshot({ path: `${out}/menu-closed@${w}.png` });
  await trigger.click();
  for (let i = 0; i < 8; i++) {
    await p.waitForTimeout(70);
    await p.screenshot({ path: `${out}/menu-open-f${i}@${w}.png` });
  }
  await p.waitForTimeout(600);
  await p.screenshot({ path: `${out}/menu-open@${w}.png` });
  await p.locator("#courses-menu button[aria-expanded]").nth(2).click();
  await p.waitForTimeout(160);
  await p.screenshot({ path: `${out}/menu-expanding@${w}.png` });
  await p.waitForTimeout(600);
  await p.screenshot({ path: `${out}/menu-expanded@${w}.png` });
  // Switch programme: one closes as the other opens.
  await p.locator("#courses-menu button[aria-expanded]").nth(0).click();
  await p.waitForTimeout(200);
  await p.screenshot({ path: `${out}/menu-switching@${w}.png` });
  await p.waitForTimeout(600);
  // Subject click → page, capture the morph.
  await p.locator("#courses-menu [data-subject] a").first().click();
  for (let i = 0; i < 6; i++) {
    await p.waitForTimeout(90);
    await p.screenshot({ path: `${out}/morph-f${i}@${w}.png` });
  }
  await p.waitForURL("**/courses/**", { timeout: 60000 });
  await p.waitForTimeout(1500);
  await p.screenshot({ path: `${out}/subject@${w}.png`, fullPage: true });
  console.log(w, "url", p.url(), "errors:", errs.length ? errs : "none");
  await p.close();
}
await b.close();
