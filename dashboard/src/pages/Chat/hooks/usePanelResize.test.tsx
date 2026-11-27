import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePanelResize, type PanelSizes } from "./usePanelResize";

let frameCallbacks: FrameRequestCallback[] = [];

beforeEach(() => {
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

/** jsdom has no PointerEvent; mirror the suite's MouseEvent + pointerId shim. */
function pointer(
  target: HTMLElement,
  type: "pointerdown" | "pointermove" | "pointerup",
  init: { clientX: number; clientY?: number },
) {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: 0,
    buttons: 1,
    clientX: init.clientX,
    clientY: init.clientY ?? 0,
  });
  Object.defineProperty(event, "pointerId", { value: 1 });
  Object.defineProperty(event, "pointerType", { value: "mouse" });
  act(() => {
    target.dispatchEvent(event);
  });
}

/** Mirrors ChatDockPanels: handle → display:contents keep-alive host → panel. */
function Harness({
  wrapInContentsHost,
  onPersist,
}: {
  wrapInContentsHost: boolean;
  onPersist: (sizes: PanelSizes) => void;
}) {
  const { panelSizes, handleResizeStart } = usePanelResize(
    { rightWidth: 560, bottomHeight: 380 },
    onPersist,
  );
  const panel = (
    <div
      data-testid="panel"
      data-dock-panel=""
      style={{ width: panelSizes.rightWidth }}
    />
  );

  return (
    <div>
      <div
        data-testid="handle"
        onPointerDown={(e) => handleResizeStart(e, "horizontal")}
      />
      {wrapInContentsHost ? (
        <div data-testid="host" style={{ display: "contents" }}>
          {panel}
        </div>
      ) : (
        panel
      )}
    </div>
  );
}

function SeamHarness({
  onPersist,
}: {
  onPersist: (sizes: PanelSizes) => void;
}) {
  const { panelSizes, handleResizeStart } = usePanelResize(
    { rightWidth: 560, bottomHeight: 380 },
    onPersist,
  );
  return (
    <div>
      <div data-testid="seam" data-dock-seam="">
        <div
          data-testid="handle"
          onPointerDown={(e) => handleResizeStart(e, "horizontal")}
        />
      </div>
      <div style={{ display: "contents" }}>
        <div
          data-testid="panel"
          data-dock-panel=""
          style={{ width: panelSizes.rightWidth }}
        />
      </div>
    </div>
  );
}

describe("usePanelResize", () => {
  it("writes the live width to the panel inside a display:contents host", () => {
    const onPersist = vi.fn();
    render(<Harness wrapInContentsHost onPersist={onPersist} />);
    const handle = screen.getByTestId("handle");
    const panel = screen.getByTestId("panel");

    pointer(handle, "pointerdown", { clientX: 800 });
    pointer(handle, "pointermove", { clientX: 700 });
    flushFrame();

    // Dragging left grows the right dock by 100px, before pointerup commits.
    expect(panel.style.width).toBe("660px");
    expect(screen.getByTestId("host").style.width).toBe("");

    pointer(handle, "pointerup", { clientX: 700 });
    expect(onPersist).toHaveBeenCalledWith({
      rightWidth: 660,
      bottomHeight: 380,
    });
  });

  it("still sizes a panel when the handle sits inside the seam wrapper", () => {
    const onPersist = vi.fn();
    render(<SeamHarness onPersist={onPersist} />);
    const handle = screen.getByTestId("handle");
    const panel = screen.getByTestId("panel");

    pointer(handle, "pointerdown", { clientX: 800 });
    pointer(handle, "pointermove", { clientX: 700 });
    flushFrame();

    expect(panel.style.width).toBe("660px");
    pointer(handle, "pointerup", { clientX: 700 });
    expect(onPersist).toHaveBeenCalledWith({
      rightWidth: 660,
      bottomHeight: 380,
    });
  });

  it("still sizes a panel that is the handle's direct sibling", () => {
    const onPersist = vi.fn();
    render(<Harness wrapInContentsHost={false} onPersist={onPersist} />);
    const handle = screen.getByTestId("handle");
    const panel = screen.getByTestId("panel");

    pointer(handle, "pointerdown", { clientX: 800 });
    pointer(handle, "pointermove", { clientX: 860 });
    flushFrame();

    expect(panel.style.width).toBe("500px");
  });
});
