import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useHorizontalResize } from "./useHorizontalResize";

const STORAGE_KEY = "octop:test:tree-width";

let frameCallbacks: FrameRequestCallback[] = [];

beforeEach(() => {
  localStorage.clear();
  frameCallbacks = [];
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    frameCallbacks.push(cb);
    return frameCallbacks.length;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function flushFrame() {
  const callbacks = frameCallbacks;
  frameCallbacks = [];
  act(() => {
    for (const cb of callbacks) cb(0);
  });
}

function pointer(
  target: HTMLElement,
  type: "pointerdown" | "pointermove" | "pointerup",
  clientX: number,
) {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: 0,
    buttons: 1,
    clientX,
  });
  Object.defineProperty(event, "pointerId", { value: 1 });
  act(() => {
    target.dispatchEvent(event);
  });
}

function Harness() {
  const { size, onResizeStart } = useHorizontalResize({
    min: 180,
    max: 420,
    defaultSize: 240,
    storageKey: STORAGE_KEY,
  });
  return (
    <div>
      <div data-testid="panel" style={{ width: size }} />
      <div data-split-divider="">
        <div data-testid="handle" onPointerDown={onResizeStart} />
      </div>
    </div>
  );
}

describe("useHorizontalResize", () => {
  it("resizes the divider's previous pane and persists on pointerup", () => {
    render(<Harness />);
    const handle = screen.getByTestId("handle");
    const panel = screen.getByTestId("panel");

    pointer(handle, "pointerdown", 300);
    pointer(handle, "pointermove", 350);
    flushFrame();

    expect(panel.style.width).toBe("290px");
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();

    pointer(handle, "pointerup", 350);
    expect(panel.style.width).toBe("290px");
    expect(localStorage.getItem(STORAGE_KEY)).toBe("290");
  });

  it("clamps the stored size to the configured bounds", () => {
    localStorage.setItem(STORAGE_KEY, "9999");
    render(<Harness />);
    expect(screen.getByTestId("panel").style.width).toBe("420px");
  });
});
