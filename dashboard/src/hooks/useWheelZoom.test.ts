import { createRef } from "react";
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useWheelZoom } from "./useWheelZoom";

let host: HTMLDivElement;

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  // Run the rAF batch synchronously so assertions do not wait a frame.
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
    cb(0);
    return 1;
  });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
});

afterEach(() => {
  host.remove();
  vi.restoreAllMocks();
});

function renderWheelZoom({
  zoom = 1,
  enabled = true,
  onZoom = vi.fn(),
}: {
  zoom?: number;
  enabled?: boolean;
  onZoom?: (
    nextZoom: number,
    point: { clientX: number; clientY: number },
  ) => void;
} = {}) {
  const ref = createRef<HTMLDivElement>();
  ref.current = host;
  const result = renderHook(() =>
    useWheelZoom({
      targetRef: ref,
      zoom,
      minZoom: 0.5,
      maxZoom: 3,
      enabled,
      onZoom,
    }),
  );
  return { ...result, onZoom };
}

function wheel(init: WheelEventInit): WheelEvent {
  const event = new WheelEvent("wheel", {
    bubbles: true,
    cancelable: true,
    ...init,
  });
  host.dispatchEvent(event);
  return event;
}

describe("useWheelZoom", () => {
  it("zooms with ctrl+wheel and keeps the cursor point", () => {
    const onZoom = vi.fn();
    renderWheelZoom({ onZoom });

    const event = wheel({
      ctrlKey: true,
      deltaY: -100,
      clientX: 40,
      clientY: 30,
    });

    expect(event.defaultPrevented).toBe(true);
    expect(onZoom).toHaveBeenCalledTimes(1);
    const [nextZoom, point] = onZoom.mock.calls[0];
    expect(nextZoom).toBeGreaterThan(1);
    expect(nextZoom).toBeLessThan(1.2);
    expect(point).toEqual({ clientX: 40, clientY: 30 });
  });

  it("treats meta+wheel like ctrl+wheel", () => {
    const onZoom = vi.fn();
    renderWheelZoom({ onZoom });

    wheel({ metaKey: true, deltaY: 100 });

    expect(onZoom).toHaveBeenCalledTimes(1);
    expect(onZoom.mock.calls[0][0]).toBeLessThan(1);
  });

  it("leaves plain wheel scrolling to the browser", () => {
    const onZoom = vi.fn();
    renderWheelZoom({ onZoom });

    const event = wheel({ deltaY: -100 });

    expect(event.defaultPrevented).toBe(false);
    expect(onZoom).not.toHaveBeenCalled();
  });

  it("does nothing while disabled", () => {
    const onZoom = vi.fn();
    renderWheelZoom({ enabled: false, onZoom });

    const event = wheel({ ctrlKey: true, deltaY: -100 });

    expect(event.defaultPrevented).toBe(false);
    expect(onZoom).not.toHaveBeenCalled();
  });

  it("clamps wheel zoom to the configured limits", () => {
    const onZoom = vi.fn();
    renderWheelZoom({ zoom: 2.9, onZoom });

    wheel({ ctrlKey: true, deltaY: -400 });

    expect(onZoom).toHaveBeenCalledTimes(1);
    expect(onZoom.mock.calls[0][0]).toBe(3);
  });

  it("batches several wheel events in one frame", () => {
    const onZoom = vi.fn();
    const rafCallbacks: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    renderWheelZoom({ onZoom });

    wheel({ ctrlKey: true, deltaY: -40 });
    wheel({ ctrlKey: true, deltaY: -60, clientX: 80, clientY: 90 });
    expect(onZoom).not.toHaveBeenCalled();

    for (const cb of rafCallbacks) cb(0);
    expect(onZoom).toHaveBeenCalledTimes(1);
    expect(onZoom.mock.calls[0][1]).toEqual({ clientX: 80, clientY: 90 });
  });
});
