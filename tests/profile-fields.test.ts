import { describe, expect, it } from "vitest";
import { detailsSchema, mobileForInput, studentDetailsSchema } from "@/lib/profile-fields";

const valid = {
  firstName: " Asha ",
  lastName: "Rao",
  mobile: "098765 43210",
  schoolName: "Green Valley School",
  grade: "Grade 11",
  syllabus: "ibdp",
  city: "Bengaluru",
};

describe("detailsSchema", () => {
  it("accepts complete details, trims text and normalises the mobile number", () => {
    const r = detailsSchema.parse(valid);
    expect(r.firstName).toBe("Asha");
    expect(r.mobile).toBe("+919876543210");
  });

  it("rejects a bad mobile number, an unknown syllabus and missing fields", () => {
    expect(detailsSchema.safeParse({ ...valid, mobile: "12345" }).success).toBe(false);
    expect(detailsSchema.safeParse({ ...valid, syllabus: "cbse" }).success).toBe(false);
    expect(detailsSchema.safeParse({ ...valid, grade: "Grade 3" }).success).toBe(false);
    expect(detailsSchema.safeParse({ ...valid, city: "" }).success).toBe(false);
  });

  it("formats a stored number for the input box", () => {
    expect(mobileForInput("+919876543210")).toBe("98765 43210");
    expect(mobileForInput(null)).toBe("");
  });
});

describe("studentDetailsSchema", () => {
  it("asks students for no parent or guardian number", () => {
    expect(studentDetailsSchema.safeParse(valid).success).toBe(true);
    expect("parentMobile" in studentDetailsSchema.parse({ ...valid, parentMobile: "91234 56789" })).toBe(false);
  });
});
