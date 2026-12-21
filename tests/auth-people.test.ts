import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import * as t from "@/db/schema";
import type { Db } from "@/db";
import { createPeopleRows, saveSignupDetails } from "@/lib/auth-core/people";
import { freshDb } from "./helpers/db";

let db: Db;
let close: () => void;
beforeAll(async () => ({ db, close } = await freshDb()));
afterAll(() => close());

const details = {
  firstName: "A", lastName: "B", mobile: "+919876500000", parentMobile: "+919876500001",
  schoolName: "School", grade: "Grade 10" as const, syllabus: "igcse" as const, city: "Pune",
};

describe("new accounts (replaces handle_new_user triggers)", () => {
  it("every new user becomes a student with a profile, once", async () => {
    await db.insert(t.user).values({ id: "u1", name: "Sib One", email: "u1@example.com" });
    await createPeopleRows(db, { id: "u1", name: "Sib One" });
    await createPeopleRows(db, { id: "u1", name: "Sib One" }); // safe twice
    expect((await db.select().from(t.profiles).where(eq(t.profiles.id, "u1")).get())?.role).toBe("student");
    expect(await db.select().from(t.students).where(eq(t.students.profileId, "u1")).get()).toBeTruthy();
  });
  it("sign-up details are stored and the mobile becomes the SMS sign-in number", async () => {
    await saveSignupDetails(db, "u1", details);
    expect((await db.select().from(t.profileDetails).where(eq(t.profileDetails.profileId, "u1")).get())?.parentMobile).toBe("+919876500001");
    expect((await db.select().from(t.user).where(eq(t.user.id, "u1")).get())?.phoneNumber).toBe("+919876500000");
  });
  it("a sibling with the same mobile can still sign up (number stays with the first account)", async () => {
    await db.insert(t.user).values({ id: "u2", name: "Sib Two", email: "u2@example.com" });
    await createPeopleRows(db, { id: "u2", name: "Sib Two" });
    await saveSignupDetails(db, "u2", details);
    expect((await db.select().from(t.user).where(eq(t.user.id, "u2")).get())?.phoneNumber).toBeNull();
  });
});
