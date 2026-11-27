import { describe, expect, it } from "vitest";
import { isDeliverablePath, resolveArtifactTarget } from "./artifactLinks";

function source(url: string): string {
  return new URL(url, "http://octop.local").searchParams.get("source") || "";
}

function pathParam(url: string): string {
  return new URL(url, "http://octop.local").searchParams.get("path") || "";
}

describe("resolveArtifactTarget", () => {
  it("resolves a relative workspace file link", () => {
    const target = resolveArtifactTarget(
      "outbound/%E8%AE%BF%E5%89%8D%E7%AE%80%E6%8A%A5.html",
      "9G7MCD",
      "file",
    );
    expect(target).toMatchObject({
      agentId: "9G7MCD",
      relPath: "outbound/访前简报.html",
      filename: "访前简报.html",
      kind: "file",
    });
    expect(pathParam(target!.downloadUrl)).toBe("outbound/访前简报.html");
  });

  it("resolves file:// and absolute agent-home paths", () => {
    const fileUrl = resolveArtifactTarget(
      "file:///Users/me/.octop/agents/9G7MCD/generated/chart.png",
      "other",
      "image",
    );
    expect(fileUrl).toMatchObject({
      agentId: "9G7MCD",
      relPath: "generated/chart.png",
      kind: "image",
    });
    expect(source(fileUrl!.previewUrl!)).toBe("generated/chart.png");

    const windows = resolveArtifactTarget(
      "C:\\Users\\me\\.octop\\agents\\9G7MCD\\outbound\\deck.pptx",
      "9G7MCD",
    );
    expect(windows?.relPath).toBe("outbound/deck.pptx");
  });

  it("attributes a per-viewer workspace path to its owning agent", () => {
    const target = resolveArtifactTarget(
      "file:///Users/me/.octop/agents/.users/FBTPFF/4/generated/关于我.md",
      "other",
    );
    expect(target).toMatchObject({
      agentId: "FBTPFF",
      relPath: "generated/关于我.md",
      filename: "关于我.md",
    });
    expect(pathParam(target!.downloadUrl)).toBe("generated/关于我.md");
  });

  it("resolves legacy /outbound keys against the current agent", () => {
    const target = resolveArtifactTarget(
      "/outbound/chart.png",
      "main",
      "image",
    );
    expect(target?.agentId).toBe("main");
    expect(target?.relPath).toBe("outbound/chart.png");
  });

  it("ignores external URLs, API URLs, anchors, and traversal", () => {
    expect(
      resolveArtifactTarget("https://example.com/a.html", "main"),
    ).toBeNull();
    expect(resolveArtifactTarget("/api/agents/main/avatar", "main")).toBeNull();
    expect(resolveArtifactTarget("#section", "main")).toBeNull();
    expect(resolveArtifactTarget("../../etc/passwd", "main")).toBeNull();
    expect(resolveArtifactTarget(".octop/auth/token.json", "main")).toBeNull();
  });

  it("rejects internal workspace files", () => {
    expect(resolveArtifactTarget("SOUL.md", "main")).toBeNull();
    expect(
      resolveArtifactTarget("_builtin_skills/x/SKILL.md", "main"),
    ).toBeNull();
  });

  it("resolves an explicitly requested host-absolute output", () => {
    const target = resolveArtifactTarget(
      "/Users/me/Desktop/方案.pptx",
      "main",
      "file",
    );
    expect(target).toMatchObject({
      agentId: "main",
      relPath: "/Users/me/Desktop/方案.pptx",
      filename: "方案.pptx",
    });
    expect(target!.downloadUrl).toContain("path=%2FUsers%2Fme%2FDesktop");
  });

  it("requires an owning agent", () => {
    expect(resolveArtifactTarget("outbound/a.html", null)).toBeNull();
  });
});

describe("isDeliverablePath", () => {
  it("accepts user-facing workspace paths and rejects internals", () => {
    expect(isDeliverablePath("outbound/方案.html")).toBe(true);
    expect(
      isDeliverablePath("/Users/me/.octop/agents/main/outbound/方案.html"),
    ).toBe(true);
    expect(isDeliverablePath("../../secret.html")).toBe(false);
    expect(isDeliverablePath("SOUL.md")).toBe(false);
    expect(isDeliverablePath("/etc/passwd")).toBe(false);
    expect(isDeliverablePath("/Users/me/Desktop/方案.pptx")).toBe(true);
    expect(isDeliverablePath("/etc/shadow.txt")).toBe(false);
  });

  it("rejects harness state and expert-definition trees", () => {
    for (const path of [
      ".octop/.bootstrapped",
      "skills/demo/SKILL.md",
      "agents/helper/SKILL.md",
      "sessions/logs.jsonl",
      "subagents/helper.md",
      "shared/brief.md",
      "teachers/method.md",
      "pinyu/方法论.md",
      "MEMORY.md",
      "USER.md",
      ".env",
      "memory.sqlite",
      "/Users/me/.octop/agents/main/.octop/.bootstrapped",
      "/Users/me/.octop/agents/.users/6RBNQW/3/.octop/.bootstrapped",
      "/Users/me/.octop/agents/main/skills/demo/SKILL.md",
    ]) {
      expect(isDeliverablePath(path)).toBe(false);
    }
    // The viewer-owned company archive is a real deliverable.
    expect(isDeliverablePath("pinyu/企业档案.md")).toBe(true);
    expect(
      isDeliverablePath("/Users/me/.octop/agents/main/pinyu/企业档案.md"),
    ).toBe(true);
    // Shared-expert viewer workspaces keep their own outputs.
    expect(
      isDeliverablePath(
        "/Users/me/.octop/agents/.users/6RBNQW/3/generated/自我介绍.md",
      ),
    ).toBe(true);
    expect(isDeliverablePath("output/brief.md")).toBe(true);
  });
});
