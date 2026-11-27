import { renderHook, act } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useComposerChips } from "./useComposerChips";
import { composerChipsKey } from "../utils/composerChipsStorage";

beforeEach(() => {
  localStorage.clear();
});

describe("useComposerChips", () => {
  it("restores the conversation's chips after a refresh", () => {
    const first = renderHook(() => useComposerChips("agent-1", "thread-1"));

    act(() => {
      first.result.current.setSkills([{ slug: "ascii", label: "ASCII 艺术" }]);
      first.result.current.setExperts([{ agent_id: "e1", name: "分析师" }]);
    });
    first.unmount();

    const second = renderHook(() => useComposerChips("agent-1", "thread-1"));
    expect(second.result.current.skills).toEqual([
      { slug: "ascii", label: "ASCII 艺术" },
    ]);
    expect(second.result.current.experts).toEqual([
      { agent_id: "e1", name: "分析师" },
    ]);
  });

  it("swaps chips in when switching conversations", () => {
    const { result, rerender } = renderHook(
      ({ threadId }: { threadId: string | null }) =>
        useComposerChips("agent-1", threadId),
      { initialProps: { threadId: "thread-a" as string | null } },
    );

    act(() => result.current.setSkills([{ slug: "a", label: "A" }]));
    rerender({ threadId: "thread-b" });

    expect(result.current.skills).toEqual([]);

    act(() => result.current.setSkills([{ slug: "b", label: "B" }]));
    rerender({ threadId: "thread-a" });

    expect(result.current.skills).toEqual([{ slug: "a", label: "A" }]);
    expect(
      localStorage.getItem(composerChipsKey("agent-1", "thread-b")),
    ).toContain('"b"');
  });

  it("clears its slot after the picks are cleared (sent message)", () => {
    const { result } = renderHook(() => useComposerChips("agent-1", null));

    act(() => result.current.setSkills([{ slug: "a", label: "A" }]));
    expect(
      localStorage.getItem(composerChipsKey("agent-1", null)),
    ).not.toBeNull();

    act(() => result.current.setSkills([]));
    expect(localStorage.getItem(composerChipsKey("agent-1", null))).toBeNull();
  });
});
