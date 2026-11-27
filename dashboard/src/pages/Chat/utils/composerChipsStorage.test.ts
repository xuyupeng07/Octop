import { beforeEach, describe, expect, it } from "vitest";
import {
  composerChipsKey,
  readComposerChips,
  writeComposerChips,
} from "./composerChipsStorage";

beforeEach(() => {
  localStorage.clear();
});

describe("composerChipsStorage", () => {
  it("round-trips skills and experts per conversation", () => {
    const key = composerChipsKey("agent-1", "thread-1");
    writeComposerChips(
      key,
      [{ slug: "ascii", label: "ASCII 艺术", emoji: "🎨" }],
      [{ agent_id: "expert-1", name: "分析师" }],
    );

    expect(readComposerChips(key)).toEqual({
      skills: [{ slug: "ascii", label: "ASCII 艺术", emoji: "🎨" }],
      experts: [{ agent_id: "expert-1", name: "分析师" }],
    });
    expect(readComposerChips(composerChipsKey("agent-1", "thread-2"))).toEqual({
      skills: [],
      experts: [],
    });
  });

  it("drops malformed entries and tolerates bad JSON", () => {
    const key = composerChipsKey("agent-1", null);
    localStorage.setItem(
      key,
      JSON.stringify({
        skills: [{ slug: "ok", label: "OK" }, { slug: "" }, "junk"],
        experts: [{ agent_id: "a", name: "A" }, { name: "no id" }],
      }),
    );

    expect(readComposerChips(key)).toEqual({
      skills: [{ slug: "ok", label: "OK" }],
      experts: [{ agent_id: "a", name: "A" }],
    });

    localStorage.setItem(key, "{not json");
    expect(readComposerChips(key)).toEqual({ skills: [], experts: [] });
  });

  it("clears the slot when nothing is selected", () => {
    const key = composerChipsKey("agent-1", "thread-1");
    writeComposerChips(key, [{ slug: "s", label: "S" }], []);
    expect(localStorage.getItem(key)).not.toBeNull();

    writeComposerChips(key, [], []);
    expect(localStorage.getItem(key)).toBeNull();
  });
});
