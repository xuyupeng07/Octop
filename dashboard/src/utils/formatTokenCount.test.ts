import { describe, expect, it } from "vitest";
import { formatTokenCount } from "./formatTokenCount";

describe("formatTokenCount", () => {
  it("keeps counts below one thousand exact", () => {
    expect(formatTokenCount(0)).toBe("0");
    expect(formatTokenCount(124)).toBe("124");
    expect(formatTokenCount(896)).toBe("896");
  });

  it("uses one decimal from kilo up and drops a trailing .0", () => {
    expect(formatTokenCount(1_000)).toBe("1k");
    expect(formatTokenCount(17_577)).toBe("17.6k");
    expect(formatTokenCount(128_000)).toBe("128k");
    expect(formatTokenCount(2_450_000)).toBe("2.5M");
  });

  it("promotes a rounded-up value instead of printing 1000k", () => {
    expect(formatTokenCount(999_950)).toBe("1M");
  });
});
