import { describe, expect, it } from "vitest";

import { firstLine } from "./firstLine";

describe("firstLine", () => {
  it("returns the first non-empty line", () => {
    expect(firstLine("品誉集团创始人\n管理学博士、剑桥大学博士后")).toBe(
      "品誉集团创始人",
    );
    expect(firstLine("\n\n  第二行才有内容  \n第三行")).toBe("第二行才有内容");
  });

  it("normalizes CRLF and single-line descriptions", () => {
    expect(firstLine("财税首席导师\r\n世界500强财务管理实战导师")).toBe(
      "财税首席导师",
    );
    expect(firstLine("  只有一行  ")).toBe("只有一行");
  });

  it("returns an empty string for missing or blank descriptions", () => {
    expect(firstLine(null)).toBe("");
    expect(firstLine(undefined)).toBe("");
    expect(firstLine("   \n \n")).toBe("");
  });
});
