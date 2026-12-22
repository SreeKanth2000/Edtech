import { afterEach, describe, expect, it } from "vitest";
import { needsParentConsent } from "@/lib/auth";

const original = process.env.REQUIRE_PARENT_CONSENT;
afterEach(() => {
  if (original === undefined) Reflect.deleteProperty(process.env, "REQUIRE_PARENT_CONSENT");
  else process.env.REQUIRE_PARENT_CONSENT = original;
});

describe("parental consent switch", () => {
  it("lets every student in while the switch is off", () => {
    process.env.REQUIRE_PARENT_CONSENT = "false";
    expect(needsParentConsent("student", "pending")).toBe(false);
    expect(needsParentConsent("student", null)).toBe(false);
  });

  it("holds students back until a parent verifies when the switch is on", () => {
    process.env.REQUIRE_PARENT_CONSENT = "true";
    expect(needsParentConsent("student", "pending")).toBe(true);
    expect(needsParentConsent("student", null)).toBe(true);
    expect(needsParentConsent("student", "verified")).toBe(false);
  });

  it("never applies to teachers or admins", () => {
    process.env.REQUIRE_PARENT_CONSENT = "true";
    expect(needsParentConsent("teacher", null)).toBe(false);
    expect(needsParentConsent("admin", null)).toBe(false);
  });
});
