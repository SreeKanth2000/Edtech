// UI review screenshots: every page at 360 / 768 / 1440, plus scroll frames on
// animated pages and hover frames on interactive elements.
//
//   node scripts/ui-shots.mjs <out-dir> [--base http://localhost:3100] [--only /,/login]
//                                       [--role student|teacher|admin]
//
// Logged-in pages read credentials from .env.ui-review (gitignored):
//   STUDENT_EMAIL / STUDENT_PASSWORD, TEACHER_EMAIL / ..., ADMIN_EMAIL / ...
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const args = process.argv.slice(2);
const outDir = args[0] ?? "docs/ui-review/before";
const flag = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? dflt : args[i + 1];
};
const BASE = flag("base", "http://localhost:3100");
const ONLY = flag("only", "")?.split(",").filter(Boolean) ?? [];
const ROLE = flag("role", "");
const FRAMES = Number(flag("frames", "8"));

const VIEWPORTS = [
  { name: "360", width: 360, height: 780 },
  { name: "768", width: 768, height: 1024 },
  { name: "1440", width: 1440, height: 900 },
];

const PUBLIC = ["/", "/courses", "/pricing", "/about", "/faq", "/login", "/signup", "/reset"];
const ANIMATED = new Set(["/"]);

function readCreds() {
  try {
    const raw = fs.readFileSync(".env.ui-review", "utf8");
    return Object.fromEntries(
      raw
        .split(/\r?\n/)
        .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
        .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]),
    );
  } catch {
    return null;
  }
}

const slug = (route) => (route === "/" ? "home" : route.replace(/^\//, "").replace(/[/[\]]+/g, "_"));

async function settle(page) {
  await page.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => {});
  // Let the loader and intro animations finish.
  await page.waitForTimeout(2600);
}

async function shoot(page, route, vp, dir) {
  await page.setViewportSize({ width: vp.width, height: vp.height });
  const res = await page.goto(BASE + route, { waitUntil: "domcontentloaded", timeout: 60000 }).catch((e) => ({ err: e }));
  if (res?.err) return `${route} @${vp.name}: navigation failed: ${res.err.message.split("\n")[0]}`;
  await settle(page);
  const base = path.join(dir, `${slug(route)}@${vp.name}`);
  const notes = [];

  // Horizontal overflow check (no sideways scrolling at 360).
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 1) notes.push(`horizontal overflow ${overflow}px`);

  if (ANIMATED.has(route)) {
    // Frames while scrolling (smooth-scroll aware: wheel events, not scrollTo).
    const total = await page.evaluate(() => document.documentElement.scrollHeight);
    const steps = FRAMES;
    for (let i = 0; i <= steps; i++) {
      await page.screenshot({ path: `${base}-scroll${String(i).padStart(2, "0")}.png` });
      await page.mouse.move(vp.width / 2, vp.height / 2);
      await page.mouse.wheel(0, total / steps);
      await page.waitForTimeout(900);
    }
  } else {
    await page.screenshot({ path: `${base}.png`, fullPage: true });
  }

  // Hover frames on the first few buttons and links (desktop only).
  if (vp.name === "1440") {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(400);
    const targets = await page.locator("main a:visible, main button:visible").all();
    for (const [i, el] of targets.slice(0, 3).entries()) {
      try {
        await el.scrollIntoViewIfNeeded({ timeout: 2000 });
        await el.hover({ timeout: 2000 });
        await page.waitForTimeout(450);
        const box = await el.boundingBox();
        if (box) {
          await page.screenshot({
            path: `${base}-hover${i}.png`,
            clip: {
              x: Math.max(0, box.x - 60),
              y: Math.max(0, box.y - 60),
              width: Math.min(vp.width, box.width + 120),
              height: box.height + 120,
            },
          });
        }
      } catch {
        /* element moved or is covered: skip */
      }
    }
  }
  return notes.length ? `${route} @${vp.name}: ${notes.join("; ")}` : null;
}

async function login(context, role, creds) {
  const email = creds[`${role.toUpperCase()}_EMAIL`];
  const password = creds[`${role.toUpperCase()}_PASSWORD`];
  if (!email || !password) throw new Error(`No ${role} credentials in .env.ui-review`);
  const page = await context.newPage();
  await page.goto(BASE + "/login", { waitUntil: "domcontentloaded" });
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30000 }), page.click('button[type="submit"]')]);
  await page.close();
}

async function discoverRoutes(context, home) {
  // Visit the home page and collect same-area links, one level deep.
  const page = await context.newPage();
  await page.goto(BASE + home, { waitUntil: "domcontentloaded" });
  await settle(page);
  const hrefs = await page.$$eval("a[href]", (as) => as.map((a) => a.getAttribute("href")));
  await page.close();
  const set = new Set([home]);
  for (const h of hrefs) if (h && h.startsWith(home) && !h.includes("#")) set.add(h.split("?")[0]);
  return [...set].sort();
}

const browser = await chromium.launch({ channel: "chromium" });
fs.mkdirSync(outDir, { recursive: true });
const report = [];

try {
  let routes;
  const context = await browser.newContext({ deviceScaleFactor: 1, reducedMotion: "no-preference" });
  if (ROLE) {
    const creds = readCreds();
    if (!creds) throw new Error("Missing .env.ui-review");
    await login(context, ROLE, creds);
    const home = { student: "/learn", teacher: "/teach", admin: "/admin" }[ROLE];
    routes = ONLY.length ? ONLY : await discoverRoutes(context, home);
  } else {
    routes = ONLY.length ? ONLY : PUBLIC;
  }
  const dir = path.join(outDir, ROLE || "public");
  fs.mkdirSync(dir, { recursive: true });
  const page = await context.newPage();
  const consoleErrors = [];
  page.on("console", (m) => {
    if (m.type() === "error") consoleErrors.push(m.text().slice(0, 200));
  });
  for (const route of routes) {
    for (const vp of VIEWPORTS) {
      const note = await shoot(page, route, vp, dir);
      if (note) report.push(note);
    }
    console.log("shot", route);
  }
  if (consoleErrors.length) report.push(`console errors: ${[...new Set(consoleErrors)].slice(0, 10).join(" | ")}`);
  fs.writeFileSync(path.join(dir, "routes.txt"), routes.join("\n") + "\n");
} finally {
  await browser.close();
}
console.log(report.length ? report.join("\n") : "no overflow or console errors");
