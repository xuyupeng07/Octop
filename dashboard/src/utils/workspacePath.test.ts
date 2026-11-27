import { describe, expect, it } from "vitest";
import { toWorkspaceRelativePath } from "./workspacePath";

describe("toWorkspaceRelativePath", () => {
  it("collapses owner-home absolute paths", () => {
    expect(
      toWorkspaceRelativePath(
        "/home/wally/.octop/agents/main/generated/a.md",
        "main",
      ),
    ).toBe("/generated/a.md");
  });

  it("collapses per-viewer workspace paths", () => {
    expect(
      toWorkspaceRelativePath(
        "/Users/me/.octop/agents/.users/FBTPFF/4/generated/关于我.md",
        "FBTPFF",
      ),
    ).toBe("/generated/关于我.md");
  });

  it("collapses the virtual /workspace root", () => {
    expect(toWorkspaceRelativePath("/workspace/hello.py", "main")).toBe(
      "/hello.py",
    );
  });

  it("keeps host absolute paths outside the workspace", () => {
    expect(toWorkspaceRelativePath("/tmp/a.txt", "main")).toBe("/tmp/a.txt");
  });
});
