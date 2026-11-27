import { describe, expect, it } from "vitest";
import { headingLabel, isContextTab, labelFor, withHeading } from "./labels";

function file(key: string, filename: string, content: string) {
  return { key, filename, label: "", content, updated_at: null };
}

describe("company context tab labels", () => {
  it("uses the first level-1 heading, not the filename", () => {
    const saved = file(
      "business-goals.md",
      "business-goals.md",
      "# 经营目标\n\n目标内容",
    );
    expect(labelFor(saved)).toBe("经营目标");
    expect(labelFor(saved)).not.toBe("business-goals.md");
  });

  it("ignores a stale server label", () => {
    const saved = {
      ...file("goals", "business-goals.md", "# 经营目标\n\n目标内容"),
      label: "business-goals.md",
    };
    expect(labelFor(saved)).toBe("经营目标");
  });

  it("updates the label when the heading changes", () => {
    const saved = file("notes.md", "notes.md", "# 企业绩效\n\n利润率 18%");
    expect(labelFor(saved)).toBe("企业绩效");
  });

  it("requires an H1 for a tab", () => {
    expect(isContextTab(file("a.md", "a.md", "没有标题"))).toBe(false);
    expect(isContextTab(file("a.md", "a.md", ""))).toBe(false);
    expect(isContextTab(file("a.md", "a.md", "# 标题\n\n正文"))).toBe(true);
  });

  it("adds the previous label when the user removed the heading", () => {
    expect(withHeading("只剩正文", "经营目标")).toBe("# 经营目标\n\n只剩正文");
    expect(withHeading("# 已有标题\n\n正文", "经营目标")).toBe(
      "# 已有标题\n\n正文",
    );
  });

  it("extracts the heading once", () => {
    expect(headingLabel("# 企业文化\n\n内容")).toBe("企业文化");
  });
});
