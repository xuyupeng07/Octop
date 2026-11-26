import { describe, expect, it } from "vitest";
import {
  captureZoomAnchor,
  centerZoomAnchor,
  clampDocZoom,
  isDefaultDocZoom,
  restoreZoomAnchor,
  snapDocZoom,
  zoomPercent,
  type ZoomAnchor,
} from "./documentZoom";

function fakeScroller({
  left = 100,
  top = 50,
  width = 400,
  height = 300,
  scrollLeft = 0,
  scrollTop = 0,
}: {
  left?: number;
  top?: number;
  width?: number;
  height?: number;
  scrollLeft?: number;
  scrollTop?: number;
} = {}): HTMLElement {
  return {
    getBoundingClientRect: () =>
      ({ left, top, width, height }) as unknown as DOMRect,
    scrollLeft,
    scrollTop,
  } as unknown as HTMLElement;
}

describe("documentZoom", () => {
  it("clamps and snaps zoom factors", () => {
    expect(clampDocZoom(0.1)).toBe(0.5);
    expect(clampDocZoom(4)).toBe(3);
    expect(clampDocZoom(1.234)).toBe(1.234);
    expect(clampDocZoom(Number.NaN)).toBe(1);
    expect(snapDocZoom(0.8500000000000001)).toBe(0.85);
    expect(snapDocZoom(0.6499999999999999)).toBe(0.65);
    expect(zoomPercent(0.754)).toBe(75);
    expect(isDefaultDocZoom(1.001)).toBe(true);
    expect(isDefaultDocZoom(1.02)).toBe(false);
  });

  it("captures the content point under the cursor", () => {
    const el = fakeScroller({ scrollLeft: 200, scrollTop: 100 });
    const anchor = captureZoomAnchor(el, 2, 300, 250);

    expect(anchor).toEqual({
      offsetX: 200,
      offsetY: 200,
      contentX: 200,
      contentY: 150,
    });
  });

  it("restores the captured point after the zoom changes", () => {
    const el = fakeScroller({ scrollLeft: 200, scrollTop: 100 });
    const anchor = captureZoomAnchor(el, 2, 300, 250);

    restoreZoomAnchor(el, anchor, 3);

    expect(el.scrollLeft).toBe(400);
    expect(el.scrollTop).toBe(250);
  });

  it("centres button zoom on the viewport and never scrolls negative", () => {
    const el = fakeScroller({ scrollLeft: 0, scrollTop: 0 });
    const anchor: ZoomAnchor = centerZoomAnchor(el, 1);
    expect(anchor.offsetX).toBe(200);
    expect(anchor.offsetY).toBe(150);

    restoreZoomAnchor(el, anchor, 0.5);
    expect(el.scrollLeft).toBe(0);
    expect(el.scrollTop).toBe(0);
  });
});
