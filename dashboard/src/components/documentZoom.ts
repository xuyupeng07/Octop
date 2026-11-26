/**
 * Shared zoom math for document previews (PDF / Word / Excel / PPTX).
 *
 * Zoom is a view-only factor where ``1`` means 100%. The same constants and
 * helpers are used by the floating zoom control and by the wheel/pinch hook so
 * every preview clamps and reports zoom identically.
 */

export const DOC_ZOOM_MIN = 0.5;
export const DOC_ZOOM_MAX = 3;
export const DOC_ZOOM_STEP = 0.1;
/** One ``wheel`` notch / pinch step multiplies zoom by ``exp(-delta * speed)``. */
export const WHEEL_ZOOM_SPEED = 0.0015;
/** Ignore huge delta spikes (paged mouse wheels, coalesced events). */
export const MAX_WHEEL_DELTA = 240;

/** Content point held under the cursor across a zoom change. */
export interface ZoomAnchor {
  /** Cursor offset from the scroll viewport's top-left, in screen px. */
  offsetX: number;
  offsetY: number;
  /** Cursor position in unzoomed content px. */
  contentX: number;
  contentY: number;
}

export function clampDocZoom(
  zoom: number,
  minZoom = DOC_ZOOM_MIN,
  maxZoom = DOC_ZOOM_MAX,
): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.min(maxZoom, Math.max(minZoom, zoom));
}

/** Snap a control-driven step to a whole percent (wheel zoom stays continuous). */
export function snapDocZoom(zoom: number): number {
  return Math.round(zoom * 100) / 100;
}

/** Display percent for a zoom factor (0.75 -> 75). */
export function zoomPercent(zoom: number): number {
  return Math.round(zoom * 100);
}

export function isDefaultDocZoom(zoom: number): boolean {
  return Math.abs(zoom - 1) < 0.005;
}

/**
 * Capture the content point under ``clientX``/``clientY``.
 *
 * Works for viewers that scale layout via CSS ``zoom`` (Word/Excel) and for
 * PDF, whose page width is recomputed from the zoom factor: both expose scroll
 * offsets in screen px while content coordinates grow linearly with zoom.
 */
export function captureZoomAnchor(
  el: HTMLElement,
  zoom: number,
  clientX: number,
  clientY: number,
): ZoomAnchor {
  const rect = el.getBoundingClientRect();
  const offsetX = clientX - rect.left;
  const offsetY = clientY - rect.top;
  const safeZoom = zoom > 0 ? zoom : 1;
  return {
    offsetX,
    offsetY,
    contentX: (el.scrollLeft + offsetX) / safeZoom,
    contentY: (el.scrollTop + offsetY) / safeZoom,
  };
}

/** Anchor at the middle of the viewport — used by button/slider zoom. */
export function centerZoomAnchor(el: HTMLElement, zoom: number): ZoomAnchor {
  const rect = el.getBoundingClientRect();
  return captureZoomAnchor(
    el,
    zoom,
    rect.left + rect.width / 2,
    rect.top + rect.height / 2,
  );
}

/** Keep the captured content point under the cursor after zoom applied. */
export function restoreZoomAnchor(
  el: HTMLElement,
  anchor: ZoomAnchor,
  zoom: number,
): void {
  el.scrollLeft = Math.max(0, anchor.contentX * zoom - anchor.offsetX);
  el.scrollTop = Math.max(0, anchor.contentY * zoom - anchor.offsetY);
}
