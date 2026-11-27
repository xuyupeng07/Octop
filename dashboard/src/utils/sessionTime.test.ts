import { describe, expect, it } from "vitest";

import { sessionTimeLabel } from "./sessionTime";

const TZ = "Asia/Shanghai";
/** 2026-11-26 22:55 in Asia/Shanghai. */
const NOW = new Date("2026-11-26T14:55:00Z");

describe("sessionTimeLabel", () => {
  it("returns null for missing or unparsable input", () => {
    expect(sessionTimeLabel(null, TZ, NOW)).toBeNull();
    expect(sessionTimeLabel(undefined, TZ, NOW)).toBeNull();
    expect(sessionTimeLabel("", TZ, NOW)).toBeNull();
    expect(sessionTimeLabel("not-a-date", TZ, NOW)).toBeNull();
  });

  it("uses just now, minutes, and hours for the current day", () => {
    expect(sessionTimeLabel(new Date(NOW.getTime() - 30_000), TZ, NOW)).toEqual(
      { unit: "now", value: 0, ymd: "" },
    );
    expect(
      sessionTimeLabel(new Date(NOW.getTime() - 13 * 60_000), TZ, NOW),
    ).toEqual({ unit: "minutes", value: 13, ymd: "" });
    expect(
      sessionTimeLabel(new Date(NOW.getTime() - 3 * 3_600_000), TZ, NOW),
    ).toEqual({ unit: "hours", value: 3, ymd: "" });
  });

  it("falls back to whole days, then to the calendar date", () => {
    // 10:00 on the 25th in Shanghai = one calendar day before NOW.
    expect(sessionTimeLabel("2026-11-25T02:00:00Z", TZ, NOW)).toEqual({
      unit: "days",
      value: 1,
      ymd: "",
    });
    expect(sessionTimeLabel("2026-11-20T02:00:00Z", TZ, NOW)).toEqual({
      unit: "days",
      value: 6,
      ymd: "",
    });
    expect(sessionTimeLabel("2026-10-17T02:00:00Z", TZ, NOW)).toEqual({
      unit: "date",
      value: 0,
      ymd: "2026-10-17",
    });
  });

  it("treats future timestamps (clock skew) as just now", () => {
    expect(sessionTimeLabel(new Date(NOW.getTime() + 60_000), TZ, NOW)).toEqual(
      { unit: "now", value: 0, ymd: "" },
    );
  });

  it("crosses midnight by calendar day, not by elapsed hours", () => {
    // 23:30 in Shanghai, 10 minutes before NOW's 23:55 sibling.
    const late = new Date("2026-11-26T15:55:00Z");
    expect(sessionTimeLabel("2026-11-26T15:30:00Z", TZ, late)).toEqual({
      unit: "minutes",
      value: 25,
      ymd: "",
    });
    expect(sessionTimeLabel("2026-11-25T15:55:00Z", TZ, late)).toEqual({
      unit: "days",
      value: 1,
      ymd: "",
    });
  });
});
