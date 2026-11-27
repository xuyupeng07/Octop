import { describe, expect, it } from "vitest";
import {
  agentHomeTail,
  canonicalWorkspacePath,
  splitAgentHomePath,
} from "./agentHomePath";

describe("agentHomePath", () => {
  it("resolves owner-home and per-viewer home paths to the same tail", () => {
    expect(
      splitAgentHomePath("/home/me/.octop/agents/main/generated/a.md"),
    ).toEqual({ agentId: "main", relPath: "generated/a.md" });
    expect(
      splitAgentHomePath("/home/me/.octop/agents/.users/main/4/generated/a.md"),
    ).toEqual({ agentId: "main", relPath: "generated/a.md" });
    expect(
      agentHomeTail(
        "/Users/me/.octop/agents/.users/FBTPFF/4/generated/关于我.md",
        "fbtpff",
      ),
    ).toBe("generated/关于我.md");
  });

  it("keeps another agent's home out of the current agent's tail", () => {
    expect(
      agentHomeTail("/home/me/.octop/agents/helper/generated/a.md", "main"),
    ).toBeNull();
    expect(
      agentHomeTail("/home/me/.octop/agents/main/generated/a.md"),
    ).toBeNull();
  });

  it("normalizes windows, file:// and truncated spellings", () => {
    expect(
      agentHomeTail("C:\\Users\\me\\.octop\\agents\\main\\a.md", "main"),
    ).toBe("a.md");
    expect(
      agentHomeTail("file:///home/me/.octop/agents/main/a.md", "main"),
    ).toBe("a.md");
    expect(agentHomeTail(".octop/agents/main/a.md", "main")).toBe("a.md");
  });

  it("returns the empty tail for a workspace root", () => {
    expect(agentHomeTail("/home/me/.octop/agents/main", "main")).toBe("");
    expect(agentHomeTail("/home/me/.octop/agents/.users/main/7", "main")).toBe(
      "",
    );
  });

  it("ignores paths outside any agent home", () => {
    expect(splitAgentHomePath("/tmp/a.md")).toBeNull();
    expect(splitAgentHomePath("generated/a.md")).toBeNull();
    expect(agentHomeTail("/tmp/a.md", "main")).toBeNull();
  });

  it("keeps the innermost agent home for virtual root_dir nests", () => {
    expect(
      splitAgentHomePath(
        "/srv/root/Users/me/.octop/agents/main/Users/me/.octop/agents/main/generated/a.md",
      ),
    ).toEqual({ agentId: "main", relPath: "generated/a.md" });
  });
});

describe("canonicalWorkspacePath", () => {
  it("collapses every spelling of one workspace file", () => {
    const spellings = [
      "generated/a.md",
      "/Users/me/.octop/agents/FBTPFF/generated/a.md",
      "/Users/me/.octop/agents/.users/FBTPFF/4/generated/a.md",
      "C:\\Users\\me\\.octop\\agents\\.users\\FBTPFF\\4\\generated\\a.md",
      "file:///Users/me/.octop/agents/.users/FBTPFF/4/generated/a.md",
      "/workspace/generated/a.md",
    ];
    for (const spelling of spellings) {
      expect(canonicalWorkspacePath(spelling, "FBTPFF")).toBe("generated/a.md");
    }
  });

  it("keeps host files outside any workspace as their absolute path", () => {
    expect(
      canonicalWorkspacePath("/Users/me/Desktop/方案.pptx", "FBTPFF"),
    ).toBe("/Users/me/Desktop/方案.pptx");
  });

  it("returns an empty key for an agent workspace root", () => {
    expect(
      canonicalWorkspacePath("/Users/me/.octop/agents/FBTPFF", "FBTPFF"),
    ).toBe("");
    expect(
      canonicalWorkspacePath(
        "/Users/me/.octop/agents/.users/FBTPFF/4",
        "FBTPFF",
      ),
    ).toBe("");
  });
});
