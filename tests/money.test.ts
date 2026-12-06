import { describe, expect, it } from "vitest";
import { formatINR, splitGst } from "@/lib/money";

describe("money", () => {
  it("formats whole rupees without paise", () => {
    expect(formatINR(149900).replace(/\s/g, "")).toBe("₹1,499");
  });
  it("splits a GST-inclusive price so the parts add up", () => {
    const { basePaise, gstPaise } = splitGst(118000);
    expect(basePaise).toBe(100000);
    expect(basePaise + gstPaise).toBe(118000);
  });
});
