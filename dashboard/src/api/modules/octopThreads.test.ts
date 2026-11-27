import { describe, expect, it } from "vitest";
import { normalizeThreadArtifacts } from "./octopThreads";

describe("normalizeThreadArtifacts", () => {
  it("keeps one entry when the server sends both spellings", () => {
    const absolute =
      "/Users/me/.octop/agents/.users/FBTPFF/4/generated/关于我.md";
    expect(
      normalizeThreadArtifacts(undefined, "FBTPFF", [
        { path: absolute, agent_id: "FBTPFF" },
        { path: "generated/关于我.md", agent_id: "FBTPFF" },
      ]),
    ).toEqual([{ path: absolute, agent_id: "FBTPFF" }]);
  });

  it("keeps the same relative path from different producer agents", () => {
    expect(
      normalizeThreadArtifacts(undefined, "host", [
        { path: "outbound/a.md", agent_id: "member-a" },
        { path: "outbound/a.md", agent_id: "member-b" },
      ]),
    ).toEqual([
      { path: "outbound/a.md", agent_id: "member-a" },
      { path: "outbound/a.md", agent_id: "member-b" },
    ]);
  });

  it("still dedupes legacy bare path lists", () => {
    expect(
      normalizeThreadArtifacts(
        ["generated/a.md", "generated/a.md", "generated/b.md"],
        "main",
      ),
    ).toEqual([
      { path: "generated/a.md", agent_id: "main" },
      { path: "generated/b.md", agent_id: "main" },
    ]);
  });
});
