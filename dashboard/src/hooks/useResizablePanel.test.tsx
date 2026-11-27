import { act, fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useResizablePanel, type ResizableAxis } from "./useResizablePanel";

const STORAGE_KEY = "octop:test:panel-width";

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

/** jsdom has no PointerEvent; the drag session only reads pointerId/client*. */
function pointer(
  target: HTMLElement,
  type: "pointerdown" | "pointermove" | "pointerup",
  pos: { x?: number; y?: number },
) {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: 0,
    buttons: 1,
    clientX: pos.x ?? 0,
    clientY: pos.y ?? 0,
  });
  Object.defineProperty(event, "pointerId", { value: 1 });
  act(() => {
    target.dispatchEvent(event);
  });
}

function Harness({
  axis = "x",
  invert = false,
  min = 100,
  max = 400,
  defaultSize = 200,
  storageKey = STORAGE_KEY,
  applySize,
  onCommit,
}: {
  axis?: ResizableAxis;
  invert?: boolean;
  min?: number;
  max?: number | (() => number);
  defaultSize?: number;
  storageKey?: string;
  applySize?: (element: HTMLElement, size: number) => void;
  onCommit?: (size: number) => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const { size, isResizing, startResize, handleProps } = useResizablePanel({
    axis,
    invert,
    min,
    max,
    defaultSize,
    storageKey,
    targetRef: panelRef,
    applySize,
    onCommit,
  });
  return (
    <div>
      <div
        data-testid="panel"
        data-resizing={isResizing || undefined}
        ref={panelRef}
        style={
          axis === "x"
            ? { width: size, height: 60 }
            : { width: 200, height: size }
        }
      />
      <div data-testid="handle" {...handleProps} onPointerDown={startResize} />
    </div>
  );
}

function panel() {
  return screen.getByTestId("panel");
}

describe("useResizablePanel", () => {
  it("restores, clamps and falls back for the stored size", () => {
    localStorage.setItem(STORAGE_KEY, "300");
    const first = render(<Harness />);
    expect(panel().style.width).toBe("300px");
    first.unmount();

    localStorage.setItem(STORAGE_KEY, "9999");
    const tooWide = render(<Harness />);
    expect(panel().style.width).toBe("400px");
    tooWide.unmount();

    localStorage.setItem(STORAGE_KEY, "10");
    const tooNarrow = render(<Harness />);
    expect(panel().style.width).toBe("100px");
    tooNarrow.unmount();

    localStorage.setItem(STORAGE_KEY, "abc");
    render(<Harness defaultSize={180} />);
    expect(panel().style.width).toBe("180px");
  });

  it("writes the live size to the element and persists on pointerup", () => {
    render(<Harness />);
    const handle = screen.getByTestId("handle");

    pointer(handle, "pointerdown", { x: 300 });
    pointer(handle, "pointermove", { x: 350 });
    flushFrame();

    expect(panel().style.width).toBe("250px");
    expect(panel()).toHaveAttribute("data-resizing", "true");
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();

    pointer(handle, "pointerup", { x: 350 });
    expect(panel().style.width).toBe("250px");
    expect(localStorage.getItem(STORAGE_KEY)).toBe("250");
    expect(panel()).not.toHaveAttribute("data-resizing");
  });

  it("clamps the drag to min and max", () => {
    render(<Harness />);
    const handle = screen.getByTestId("handle");

    pointer(handle, "pointerdown", { x: 300 });
    pointer(handle, "pointermove", { x: -500 });
    flushFrame();
    expect(panel().style.width).toBe("100px");
    pointer(handle, "pointerup", { x: -500 });
    expect(localStorage.getItem(STORAGE_KEY)).toBe("100");

    pointer(handle, "pointerdown", { x: 300 });
    pointer(handle, "pointermove", { x: 5000 });
    flushFrame();
    expect(panel().style.width).toBe("400px");
    pointer(handle, "pointerup", { x: 5000 });
  });

  it("grows toward lower coordinates for inverted (right-anchored) panels", () => {
    render(<Harness invert />);
    const handle = screen.getByTestId("handle");

    pointer(handle, "pointerdown", { x: 300 });
    pointer(handle, "pointermove", { x: 250 });
    flushFrame();
    expect(panel().style.width).toBe("250px");

    pointer(handle, "pointerup", { x: 250 });
    expect(localStorage.getItem(STORAGE_KEY)).toBe("250");
  });

  it("resizes height on the y axis", () => {
    render(<Harness axis="y" />);
    const handle = screen.getByTestId("handle");
    const grip = screen.getByRole("separator");

    expect(grip).toHaveAttribute("aria-orientation", "horizontal");
    pointer(handle, "pointerdown", { y: 300 });
    pointer(handle, "pointermove", { y: 350 });
    flushFrame();
    expect(panel().style.height).toBe("250px");
    pointer(handle, "pointerup", { y: 350 });
    expect(localStorage.getItem(STORAGE_KEY)).toBe("250");
  });

  it("supports keyboard resizing and double-click reset", () => {
    render(<Harness />);
    const handle = screen.getByTestId("handle");

    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(panel().style.width).toBe("208px");
    expect(localStorage.getItem(STORAGE_KEY)).toBe("208");

    fireEvent.keyDown(handle, { key: "ArrowRight", shiftKey: true });
    expect(panel().style.width).toBe("240px");

    fireEvent.keyDown(handle, { key: "Home" });
    expect(panel().style.width).toBe("100px");

    fireEvent.keyDown(handle, { key: "End" });
    expect(panel().style.width).toBe("400px");

    fireEvent.doubleClick(handle);
    expect(panel().style.width).toBe("200px");
    expect(localStorage.getItem(STORAGE_KEY)).toBe("200");
  });

  it("honours a resolver max and inverts keyboard arrows", () => {
    render(<Harness invert max={() => 320} />);
    const handle = screen.getByTestId("handle");

    fireEvent.keyDown(handle, { key: "ArrowLeft" });
    expect(panel().style.width).toBe("208px");

    fireEvent.keyDown(handle, { key: "End" });
    expect(panel().style.width).toBe("320px");

    fireEvent.keyDown(handle, { key: "Home" });
    expect(panel().style.width).toBe("100px");
  });

  it("runs a custom applySize writer and commits through onCommit", () => {
    const applySize = vi.fn((element: HTMLElement, size: number) => {
      element.style.width = `${size}px`;
      element.style.minWidth = `${size}px`;
    });
    const onCommit = vi.fn();
    render(<Harness applySize={applySize} onCommit={onCommit} />);
    const handle = screen.getByTestId("handle");

    pointer(handle, "pointerdown", { x: 300 });
    pointer(handle, "pointermove", { x: 340 });
    flushFrame();
    expect(panel().style.minWidth).toBe("240px");

    pointer(handle, "pointerup", { x: 340 });
    expect(onCommit).toHaveBeenCalledWith(240);
  });
});
