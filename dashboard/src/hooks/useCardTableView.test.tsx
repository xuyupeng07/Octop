import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useCardTableView } from "./useCardTableView";

vi.mock("./useIsMobile", () => ({
  useIsMobile: () => false,
}));

beforeEach(() => {
  localStorage.clear();
});

describe("useCardTableView", () => {
  it("persists the chosen mode per storage key", () => {
    const first = renderHook(() =>
      useCardTableView("table", "octop:test:view"),
    );
    expect(first.result.current.viewMode).toBe("table");

    act(() => first.result.current.setViewMode("card"));
    expect(first.result.current.showCardView).toBe(true);
    expect(localStorage.getItem("octop:test:view")).toBe("card");

    first.unmount();
    const second = renderHook(() =>
      useCardTableView("table", "octop:test:view"),
    );
    expect(second.result.current.viewMode).toBe("card");
  });

  it("falls back to the default when storage is empty", () => {
    const { result } = renderHook(() =>
      useCardTableView("card", "octop:test:missing"),
    );
    expect(result.current.viewMode).toBe("card");
  });
});
