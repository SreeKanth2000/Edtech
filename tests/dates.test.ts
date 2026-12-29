import { describe, expect, it } from "vitest";
import { formatDate, formatDateTime, formatTime, fromZonedInput, parseInstant, safeTimeZone, toZonedInput } from "@/lib/dates";
import { checkPublishInput } from "@/lib/quiz-window";

/* Times are stored in UTC and shown in the viewer's time zone (India by default), with minutes. */

describe("time zones", () => {
  it("a 15:04 India-time quiz is saved as 09:34 UTC and shown as 3:04 pm", () => {
    const d = fromZonedInput("2026-12-28T15:04", "Asia/Kolkata")!;
    expect(d.toISOString()).toBe("2026-12-28T09:34:00.000Z");
    expect(formatDateTime(d)).toBe("28 Dec 2026, 3:04 pm IST");
    expect(formatDate(d)).toBe("28 Dec 2026");
    expect(formatTime(d)).toBe("3:04 pm IST");
    expect(toZonedInput(d, "Asia/Kolkata")).toBe("2026-12-28T15:04");
  });

  it("shows the same moment in another viewer's time zone", () => {
    const d = new Date("2026-12-28T09:34:00Z");
    expect(formatDateTime(d, "Europe/London")).toBe("28 Dec 2026, 9:34 am GMT");
    expect(formatDateTime(d, "America/New_York")).toBe("28 Dec 2026, 4:34 am EST");
    expect(formatDateTime(new Date("2026-12-27T18:35:00Z"), "Asia/Kolkata")).toBe("28 Dec 2026, 12:05 am IST");
  });

  it("handles daylight saving and unknown zones", () => {
    expect(fromZonedInput("2026-07-01T09:00", "Europe/London")!.toISOString()).toBe("2026-07-01T08:00:00.000Z");
    expect(safeTimeZone("Not/AZone")).toBe("Asia/Kolkata");
    expect(safeTimeZone("Asia/Calcutta")).toBe("Asia/Kolkata"); // the old name Chrome still reports
    // A computer with no zone set reports UTC: shown in India time, like the teacher who set it.
    expect(safeTimeZone("UTC")).toBe("Asia/Kolkata");
    expect(safeTimeZone("Etc/UTC")).toBe("Asia/Kolkata");
    expect(formatDateTime(new Date("2026-12-29T09:34:00Z"), "UTC")).toBe("29 Dec 2026, 3:04 pm IST");
    expect(formatDateTime(null)).toBe("");
  });

  it("never reads a time without a zone as UTC", () => {
    expect(parseInstant("2026-12-28T09:34:00.000Z")!.toISOString()).toBe("2026-12-28T09:34:00.000Z");
    expect(parseInstant("2026-12-28T15:04:00+05:30")!.toISOString()).toBe("2026-12-28T09:34:00.000Z");
    expect(parseInstant("2026-12-28T15:04")!.toISOString()).toBe("2026-12-28T09:34:00.000Z");
    expect(parseInstant("2026-12-31")!.toISOString()).toBe("2026-12-31T18:29:00.000Z"); // 11:59 pm IST
    expect(parseInstant("")).toBeNull();
  });

  it("publishing keeps the teacher's times exactly", () => {
    const now = new Date("2026-12-28T09:00:00Z");
    const res = checkPublishInput({ batchIds: ["b"], opensAt: "2026-12-28T09:34:00.000Z", closesAt: "2026-12-28T09:38:00.000Z", timeLimitMinutes: null, questionsPerStudent: null }, 10, now);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(formatDateTime(res.value.opensAt)).toBe("28 Dec 2026, 3:04 pm IST");
      expect(formatDateTime(res.value.closesAt)).toBe("28 Dec 2026, 3:08 pm IST");
    }
  });
});
