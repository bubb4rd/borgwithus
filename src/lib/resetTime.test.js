import { dailyResetTime } from "./resetTime";

describe("dailyResetTime", () => {
  const winter = new Date("2026-12-18T18:00:00Z");
  const summer = new Date("2026-07-18T18:00:00Z");

  test("formats next UTC midnight in US time zones with DST awareness", () => {
    expect(dailyResetTime(winter, "America/New_York")).toBe("7 PM EST");
    expect(dailyResetTime(summer, "America/New_York")).toBe("8 PM EDT");
    expect(dailyResetTime(winter, "America/Chicago")).toBe("6 PM CST");
    expect(dailyResetTime(summer, "America/Chicago")).toBe("7 PM CDT");
    expect(dailyResetTime(winter, "America/Los_Angeles")).toBe("4 PM PST");
    expect(dailyResetTime(summer, "America/Los_Angeles")).toBe("5 PM PDT");
  });

  test("preserves minutes for half-hour and 45-minute offset zones", () => {
    expect(dailyResetTime(winter, "Asia/Kolkata")).toMatch(/^5:30 AM /);
    expect(dailyResetTime(winter, "America/St_Johns")).toMatch(/^8:30 PM /);
  });

  test("falls back to Eastern Time when given an invalid time zone", () => {
    expect(dailyResetTime(winter, "Invalid/Zone")).toBe("7 PM EST");
    expect(dailyResetTime(summer, "Invalid/Zone")).toBe("8 PM EDT");
  });

  test("uses the system time zone when none is provided", () => {
    expect(dailyResetTime(winter)).toMatch(/^\d{1,2}(:\d{2})? (AM|PM) \S+/);
  });
});
