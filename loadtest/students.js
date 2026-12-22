/**
 * k6 load test: 5,000 concurrent students on STAGING (never production).
 * Each virtual student: browses the public pages, logs in, opens their
 * course, watches a lesson (saving progress every 20 s like the real
 * player), and submits the quiz.
 *
 *   1. Seed test students once:  node loadtest/seed.mjs --staging 200
 *   2. Run (from a machine with good bandwidth, or k6 Cloud for 5,000 VUs):
 *        k6 run -e BASE=https://high-achivers-staging.highachievers2027.workers.dev \
 *               -e COURSE=<slug> -e LESSON=<lesson id> -e ASSESSMENT=<assessment id> \
 *               -e ACTION=<Next-Action id> -e PEAK=5000 loadtest/students.js
 *      ACTION: open the quiz in a browser, submit once, and copy the
 *      "Next-Action" request header from DevTools → Network.
 *      Smaller runs: -e PEAK=50 -e QUICK=1
 *
 * Staging needs Cloudflare's always-pass Turnstile test keys while this runs
 * (docs/SCALING.md, "Load testing"): every login sends the dummy token.
 */
import http from "k6/http";
import { check, group, sleep } from "k6";

const BASE = __ENV.BASE;
const PEAK = Number(__ENV.PEAK || 5000);
const ACCOUNTS = Number(__ENV.ACCOUNTS || 200);
const PASSWORD = __ENV.PASSWORD || "Load-test-2026!";
const DUMMY_TURNSTILE = "XXXX.DUMMY.TOKEN.XXXX";
// -e QUICK=1: a 3-minute version of the same shape, for small trial runs.
const m = (mins) => (__ENV.QUICK ? `${Math.max(20, Math.round(mins * 20))}s` : `${mins}m`);

export const options = {
  // Keep each virtual student signed in across iterations (k6 clears cookies per iteration by default).
  noCookiesReset: true,
  scenarios: {
    students: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: m(2), target: Math.round(PEAK * 0.2) },
        { duration: m(3), target: PEAK },
        { duration: m(5), target: PEAK },
        { duration: m(1), target: 0 },
      ],
      gracefulRampDown: "30s",
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    "http_req_duration{kind:page}": ["p(95)<1500"],
    "http_req_duration{kind:cached}": ["p(95)<400"],
    "http_req_duration{kind:api}": ["p(95)<500"],
    "http_req_duration{kind:login}": ["p(95)<2000"],
  },
};

const page = (path, kind = "page") => http.get(`${BASE}${path}`, { tags: { kind, name: path.replace(/[0-9a-f-]{36}/g, ":id") } });

export default function () {
  const n = (__VU - 1) % ACCOUNTS;
  const email = `loadtest+${n}@example.com`;

  group("browse (signed out, edge cached)", () => {
    for (const p of ["/", "/courses", "/courses/igcse/economics", "/courses/ib/economics"]) {
      check(page(p, "cached"), { "public page 200": (r) => r.status === 200 });
      sleep(1 + Math.random() * 2);
    }
  });

  // Log in on the first iteration only; k6 keeps each virtual student's cookies.
  if (__ITER === 0) group("login", () => {
    const r = http.post(`${BASE}/api/auth/sign-in/email`, JSON.stringify({ email, password: PASSWORD }), {
      headers: { "content-type": "application/json", origin: BASE, "x-captcha-response": DUMMY_TURNSTILE },
      tags: { kind: "login", name: "sign-in" },
    });
    if (!check(r, { "login 200": (x) => x.status === 200 })) console.warn(`login ${r.status}: ${String(r.body).slice(0, 80)}`);
  });

  group("course", () => {
    check(page("/learn"), { "dashboard 200": (r) => r.status === 200 });
    sleep(2);
    if (__ENV.COURSE) check(page(`/learn/courses/${__ENV.COURSE}`), { "course 200": (r) => r.status === 200 });
    sleep(2);
  });

  if (__ENV.COURSE && __ENV.LESSON) {
    group("watch", () => {
      check(page(`/learn/courses/${__ENV.COURSE}/lessons/${__ENV.LESSON}`), { "lesson 200": (r) => r.status === 200 });
      // The player saves progress every 20 s while playing: three saves = one minute of video.
      for (let i = 1; i <= 3; i++) {
        sleep(20);
        const r = http.post(`${BASE}/api/progress`, JSON.stringify({ lessonId: __ENV.LESSON, positionSec: i * 20, ended: false }), {
          headers: { origin: BASE },
          tags: { kind: "api", name: "progress" },
        });
        if (!check(r, { "progress saved": (x) => x.status === 204 })) console.warn(`progress ${r.status}`);
      }
    });
  }

  if (__ENV.COURSE && __ENV.ASSESSMENT && __ENV.ACTION) {
    group("quiz", () => {
      const path = `/learn/courses/${__ENV.COURSE}/assessments/${__ENV.ASSESSMENT}`;
      check(page(path), { "quiz 200": (r) => r.status === 200 });
      sleep(30);
      // Server action call: same request the browser makes. One attempt per student, so repeats answer "already submitted".
      const r = http.post(`${BASE}${path}`, JSON.stringify([__ENV.COURSE, __ENV.ASSESSMENT, {}, []]), {
        headers: { "next-action": __ENV.ACTION, "content-type": "text/plain;charset=UTF-8", accept: "text/x-component", origin: BASE },
        tags: { kind: "api", name: "submit-quiz" },
      });
      check(r, { "quiz submit 200": (x) => x.status === 200 });
    });
  }
  sleep(5);
}
