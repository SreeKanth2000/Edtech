import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import * as t from "@/db/schema";
import type { Db } from "@/db";
import type { Actor } from "@/lib/permissions";
import { saveVideoProgress, watchableLesson } from "@/lib/data/progress";
import { isStreamConfigured, isStreamVideoId, playerUrl, signVideoToken } from "@/lib/stream";
import { freshDb } from "./helpers/db";

const VIDEO = "0123456789abcdef0123456789abcdef";
const b64urlToBytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const decode = (part: string) => JSON.parse(new TextDecoder().decode(b64urlToBytes(part)));

describe("Stream signed tokens", () => {
  let publicKey: CryptoKey;

  beforeAll(async () => {
    const pair = await crypto.subtle.generateKey(
      { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
      true,
      ["sign", "verify"],
    );
    publicKey = pair.publicKey;
    const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
    process.env.STREAM_CUSTOMER_CODE = "abc123";
    process.env.STREAM_SIGNING_KEY_ID = "key-1";
    process.env.STREAM_SIGNING_KEY_JWK = btoa(JSON.stringify(jwk));
  });
  afterAll(() => {
    delete process.env.STREAM_CUSTOMER_CODE;
    delete process.env.STREAM_SIGNING_KEY_ID;
    delete process.env.STREAM_SIGNING_KEY_JWK;
  });

  it("recognises Stream video IDs", () => {
    expect(isStreamVideoId(VIDEO)).toBe(true);
    expect(isStreamVideoId("not-a-video")).toBe(false);
    expect(isStreamVideoId(`${VIDEO}0`)).toBe(false);
  });

  it("signs an RS256 token for one video that expires", async () => {
    expect(isStreamConfigured()).toBe(true);
    const now = Date.UTC(2026, 11, 21);
    const token = await signVideoToken(VIDEO, now);
    const [h, p, sig] = token.split(".");
    expect(decode(h)).toEqual({ alg: "RS256", kid: "key-1" });
    const payload = decode(p);
    expect(payload.sub).toBe(VIDEO);
    expect(payload.kid).toBe("key-1");
    expect(payload.exp).toBe(now / 1000 + 4 * 3600);
    const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", publicKey, b64urlToBytes(sig), new TextEncoder().encode(`${h}.${p}`));
    expect(valid).toBe(true);
  });

  it("builds a player URL that waits for play and resumes", async () => {
    const url = new URL(await playerUrl(VIDEO, 125));
    expect(url.host).toBe("customer-abc123.cloudflarestream.com");
    expect(url.pathname.endsWith("/iframe")).toBe(true);
    expect(url.pathname).not.toContain(VIDEO); // the ID travels only inside the signed token
    expect(url.searchParams.get("preload")).toBe("none");
    expect(url.searchParams.get("startTime")).toBe("125s");
  });
});

describe("video progress", () => {
  let db: Db;
  let close: () => void;
  const S1: Actor = { id: "s1", role: "student" }; // enrolled in c1
  const S2: Actor = { id: "s2", role: "student" }; // not enrolled
  const T1: Actor = { id: "t1", role: "teacher" };

  beforeAll(async () => {
    ({ db, close } = await freshDb());
    for (const [id, role] of [["s1", "student"], ["s2", "student"], ["t1", "teacher"]] as const) {
      await db.insert(t.user).values({ id, name: id, email: `${id}@example.com` });
      await db.insert(t.profiles).values({ id, role });
      if (role === "student") await db.insert(t.students).values({ profileId: id });
      else await db.insert(t.teachers).values({ profileId: id });
    }
    await db.insert(t.courses).values({ id: "c1", slug: "c1", title: "C1", subject: "Economics", status: "published" });
    await db.insert(t.courseTeachers).values({ courseId: "c1", teacherId: "t1" });
    await db.insert(t.enrolments).values({ studentId: "s1", courseId: "c1", source: "admin" });
    await db.insert(t.chapters).values({ id: "ch1", courseId: "c1", title: "Ch 1" });
    await db.insert(t.lessons).values([
      { id: "l1", courseId: "c1", chapterId: "ch1", title: "Paid", kind: "video", videoPlaybackId: VIDEO, durationSec: 600 },
      { id: "l2", courseId: "c1", chapterId: "ch1", title: "Preview", kind: "video", videoPlaybackId: VIDEO, isFreePreview: true },
    ]);
  });
  afterAll(() => close());

  const progress = (studentId: string, lessonId: string) =>
    db
      .select()
      .from(t.lessonProgress)
      .where(and(eq(t.lessonProgress.studentId, studentId), eq(t.lessonProgress.lessonId, lessonId)))
      .get();

  it("only viewers who may read the lesson get its video", async () => {
    expect(await watchableLesson(db, S1, "l1")).not.toBeNull();
    expect(await watchableLesson(db, S2, "l1")).toBeNull();
    expect(await watchableLesson(db, S2, "l2")).not.toBeNull(); // free preview
    expect(await watchableLesson(db, null, "l1")).toBeNull();
  });

  it("saves an enrolled student's position, capped at the video length", async () => {
    expect(await saveVideoProgress(db, S1, { lessonId: "l1", positionSec: 140.7, ended: false })).toBe("ok");
    expect((await progress("s1", "l1"))?.lastPositionSec).toBe(140);
    await saveVideoProgress(db, S1, { lessonId: "l1", positionSec: 9999, ended: false });
    expect((await progress("s1", "l1"))?.lastPositionSec).toBe(600);
    expect((await progress("s1", "l1"))?.completed).toBe(false);
  });

  it("reaching the end completes the lesson; later saves don't undo it", async () => {
    await saveVideoProgress(db, S1, { lessonId: "l1", positionSec: 600, ended: true });
    expect((await progress("s1", "l1"))?.completed).toBe(true);
    await saveVideoProgress(db, S1, { lessonId: "l1", positionSec: 30, ended: false });
    expect((await progress("s1", "l1"))?.completed).toBe(true);
  });

  it("refuses other students, staff, guests and nonsense", async () => {
    expect(await saveVideoProgress(db, S2, { lessonId: "l1", positionSec: 10, ended: false })).toBe("forbidden");
    expect(await saveVideoProgress(db, T1, { lessonId: "l1", positionSec: 10, ended: false })).toBe("forbidden");
    expect(await saveVideoProgress(db, null, { lessonId: "l1", positionSec: 10, ended: false })).toBe("forbidden");
    expect(await saveVideoProgress(db, S1, { lessonId: "l1", positionSec: -5, ended: false })).toBe("invalid");
    expect(await saveVideoProgress(db, S1, { lessonId: "l1", positionSec: Number.NaN, ended: false })).toBe("invalid");
    expect(await progress("s2", "l1")).toBeUndefined();
  });
});
