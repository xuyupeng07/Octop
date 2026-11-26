/**
 * Wheel / trackpad-pinch zoom for a scrollable document preview.
 *
 * Browsers report a trackpad pinch as ``wheel`` with ``ctrlKey`` set (mouse
 * users hold Ctrl/⌘). Plain two-finger scrolling is left to the browser, so
 * reading and spreadsheet scrolling keep their native behaviour. Safari's
 * non-standard ``gesture*`` events are handled too, otherwise desktop Safari
 * would zoom the whole page instead of the document.
 *
 * Events are batched into one animation frame: a pinch emits wheel events far
 * faster than React should re-render a PDF page or an Excel table.
 */

import { useEffect, useRef, type RefObject } from "react";
import {
  clampDocZoom,
  MAX_WHEEL_DELTA,
  WHEEL_ZOOM_SPEED,
} from "../components/documentZoom";

export interface WheelZoomPoint {
  clientX: number;
  clientY: number;
}

interface UseWheelZoomOptions {
  targetRef: RefObject<HTMLElement | null>;
  /** Current zoom factor (``1`` = 100%). */
  zoom: number;
  minZoom: number;
  maxZoom: number;
  enabled?: boolean;
  onZoom: (nextZoom: number, point: WheelZoomPoint) => void;
}

interface GestureEventLike extends Event {
  scale?: number;
  clientX?: number;
  clientY?: number;
}

/** Normalize ``deltaY`` to pixels for line/page mode wheels. */
function wheelDeltaPixels(el: HTMLElement, event: WheelEvent): number {
  const unit =
    event.deltaMode === 1
      ? 16
      : event.deltaMode === 2
      ? Math.max(120, el.clientHeight)
      : 1;
  const delta = event.deltaY * unit;
  return Math.max(-MAX_WHEEL_DELTA, Math.min(MAX_WHEEL_DELTA, delta));
}

export function useWheelZoom({
  targetRef,
  zoom,
  minZoom,
  maxZoom,
  enabled = true,
  onZoom,
}: UseWheelZoomOptions): void {
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const onZoomRef = useRef(onZoom);
  onZoomRef.current = onZoom;

  useEffect(() => {
    const el = targetRef.current;
    if (!el || !enabled) return;

    let raf = 0;
    let pendingDelta = 0;
    let pendingPoint: WheelZoomPoint | null = null;

    const flush = () => {
      raf = 0;
      const delta = pendingDelta;
      const point = pendingPoint;
      pendingDelta = 0;
      pendingPoint = null;
      if (!point || delta === 0) return;
      const current = zoomRef.current;
      const next = clampDocZoom(
        current * Math.exp(-delta * WHEEL_ZOOM_SPEED),
        minZoom,
        maxZoom,
      );
      if (Math.abs(next - current) < 0.0005) return;
      // Keep the ref fresh for back-to-back frames before React commits.
      zoomRef.current = next;
      onZoomRef.current(next, point);
    };

    const handleWheel = (event: WheelEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.defaultPrevented) return;
      // Consume the gesture even at the zoom limits: letting the browser fall
      // through would zoom the entire dashboard instead.
      event.preventDefault();
      const delta = wheelDeltaPixels(el, event);
      if (delta === 0) return;
      pendingDelta += delta;
      pendingPoint = { clientX: event.clientX, clientY: event.clientY };
      if (!raf) raf = window.requestAnimationFrame(flush);
    };

    el.addEventListener("wheel", handleWheel, { passive: false });

    // Safari desktop: pinch fires GestureEvent instead of ctrl+wheel.
    let gestureStartZoom = zoomRef.current;
    const hasGesture = "ongesturestart" in window;
    const handleGestureStart = (event: Event) => {
      event.preventDefault();
      gestureStartZoom = zoomRef.current;
    };
    const handleGestureChange = (event: Event) => {
      event.preventDefault();
      const gesture = event as GestureEventLike;
      const scale = gesture.scale;
      if (!Number.isFinite(scale) || scale === 1) return;
      const next = clampDocZoom(
        gestureStartZoom * (scale as number),
        minZoom,
        maxZoom,
      );
      if (Math.abs(next - zoomRef.current) < 0.0005) return;
      zoomRef.current = next;
      onZoomRef.current(next, {
        clientX: gesture.clientX ?? 0,
        clientY: gesture.clientY ?? 0,
      });
    };

    if (hasGesture) {
      el.addEventListener("gesturestart", handleGestureStart, {
        passive: false,
      });
      el.addEventListener("gesturechange", handleGestureChange, {
        passive: false,
      });
    }

    return () => {
      el.removeEventListener("wheel", handleWheel);
      if (raf) window.cancelAnimationFrame(raf);
      if (hasGesture) {
        el.removeEventListener("gesturestart", handleGestureStart);
        el.removeEventListener("gesturechange", handleGestureChange);
      }
    };
  }, [targetRef, enabled, minZoom, maxZoom]);
}
