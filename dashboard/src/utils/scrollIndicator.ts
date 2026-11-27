/**
 * Fading scroll indicators for native scroll containers.
 *
 * Chromium does not animate `::-webkit-scrollbar` pseudo-elements, so native
 * scrollbars cannot fade out after scrolling. styles/layout.css therefore hides
 * the native bars entirely (zero width, no gutter), and this module paints a
 * fixed overlay thumb for whichever element just scrolled, letting CSS fade it
 * out after a short idle period. Because the thumb is an overlay, a container
 * never reserves scrollbar width, so content does not shift when a list starts
 * to overflow. No scroll container needs extra markup or React wiring.
 */

const ROOT_CLASS = "octop-scroll-indicator";
const THUMB_CLASS = "octop-scroll-indicator__thumb";
const VISIBLE_CLASS = "octop-scroll-indicator__thumb--visible";

/** How long the thumb stays at full opacity after the last scroll event. */
const HIDE_DELAY_MS = 650;
const THUMB_MIN_SIZE = 24;
const THUMB_THICKNESS = 5;

type Axis = "x" | "y";

interface ThumbRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface AxisIndicator {
  thumb: HTMLDivElement;
  hideTimer: number;
  owner: HTMLElement | null;
}

let disposeInstalled: (() => void) | null = null;

/**
 * Install the overlay scroll indicators. Safe to call once per document;
 * returns a disposer (mainly for tests and hot reload).
 */
export function installScrollIndicator(): () => void {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return () => {};
  }
  if (disposeInstalled) return disposeInstalled;
  if (!document.body) return () => {};

  const root = document.createElement("div");
  root.className = ROOT_CLASS;
  root.setAttribute("aria-hidden", "true");

  const verticalThumb = document.createElement("div");
  verticalThumb.className = THUMB_CLASS;
  const horizontalThumb = document.createElement("div");
  horizontalThumb.className = THUMB_CLASS;
  root.append(verticalThumb, horizontalThumb);
  document.body.appendChild(root);

  // Fullscreen elements live in the browser's top layer, above any body-level
  // overlay. Host the indicators inside the fullscreen element while it exists.
  const fullscreenElement = () =>
    document.fullscreenElement ??
    (document as Document & { webkitFullscreenElement?: Element | null })
      .webkitFullscreenElement ??
    null;
  const ensureHosted = () => {
    const host = fullscreenElement() ?? document.body;
    if (root.parentNode !== host) host.appendChild(root);
  };
  document.addEventListener("fullscreenchange", ensureHosted);
  document.addEventListener("webkitfullscreenchange", ensureHosted);

  const indicators: Record<Axis, AxisIndicator> = {
    x: { thumb: horizontalThumb, hideTimer: 0, owner: null },
    y: { thumb: verticalThumb, hideTimer: 0, owner: null },
  };

  /** Last known scroll offsets, used to tell which axis actually moved. */
  const lastOffsets = new WeakMap<HTMLElement, { left: number; top: number }>();
  const pending = new Map<HTMLElement, Set<Axis>>();
  let frame = 0;

  const hide = (axis: Axis, owner: HTMLElement) => {
    const indicator = indicators[axis];
    if (indicator.owner !== owner) return;
    indicator.owner = null;
    if (indicator.hideTimer) {
      window.clearTimeout(indicator.hideTimer);
      indicator.hideTimer = 0;
    }
    indicator.thumb.classList.remove(VISIBLE_CLASS);
  };

  const show = (element: HTMLElement, axis: Axis) => {
    ensureHosted();
    const indicator = indicators[axis];
    const geometry = measureThumb(element, axis);
    if (!geometry) {
      hide(axis, element);
      return;
    }

    indicator.owner = element;
    indicator.thumb.style.width = `${geometry.width}px`;
    indicator.thumb.style.height = `${geometry.height}px`;
    indicator.thumb.style.transform = `translate3d(${geometry.x}px, ${geometry.y}px, 0)`;
    indicator.thumb.classList.add(VISIBLE_CLASS);

    if (indicator.hideTimer) window.clearTimeout(indicator.hideTimer);
    indicator.hideTimer = window.setTimeout(() => {
      indicator.hideTimer = 0;
      indicator.owner = null;
      indicator.thumb.classList.remove(VISIBLE_CLASS);
    }, HIDE_DELAY_MS);
  };

  const paint = () => {
    frame = 0;
    pending.forEach((axes, element) => {
      if (!element.isConnected) return;
      axes.forEach((axis) => show(element, axis));
    });
    pending.clear();
  };

  const onScroll = (event: Event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (target === document.documentElement || target === document.body) return;

    const previous = lastOffsets.get(target);
    const left = target.scrollLeft;
    const top = target.scrollTop;
    lastOffsets.set(target, { left, top });

    const axes: Axis[] = [];
    if (!previous) {
      // A single scroll event carries no direction; check both axes. The next
      // event of the gesture narrows it down to the axis that really moves.
      axes.push("x", "y");
    } else {
      if (Math.abs(left - previous.left) > 0) axes.push("x");
      if (Math.abs(top - previous.top) > 0) axes.push("y");
      if (axes.length === 0) return;
      // A container that scrolls on both axes showed both thumbs on its first
      // event; retire the axis that did not move as soon as we know.
      if (!axes.includes("x")) {
        hide("x", target);
        pending.get(target)?.delete("x");
      }
      if (!axes.includes("y")) {
        hide("y", target);
        pending.get(target)?.delete("y");
      }
    }

    const pendingAxes = pending.get(target) ?? new Set<Axis>();
    axes.forEach((axis) => pendingAxes.add(axis));
    pending.set(target, pendingAxes);
    if (!frame) frame = window.requestAnimationFrame(paint);
  };

  document.addEventListener("scroll", onScroll, {
    capture: true,
    passive: true,
  });

  disposeInstalled = () => {
    document.removeEventListener("scroll", onScroll, { capture: true });
    document.removeEventListener("fullscreenchange", ensureHosted);
    document.removeEventListener("webkitfullscreenchange", ensureHosted);
    if (frame) window.cancelAnimationFrame(frame);
    frame = 0;
    pending.clear();
    Object.values(indicators).forEach((indicator) => {
      if (indicator.hideTimer) window.clearTimeout(indicator.hideTimer);
    });
    root.remove();
    disposeInstalled = null;
  };
  return disposeInstalled;
}

/** Compute the overlay thumb box for one axis, in viewport coordinates. */
function measureThumb(element: HTMLElement, axis: Axis): ThumbRect | null {
  const {
    clientWidth,
    clientHeight,
    scrollWidth,
    scrollHeight,
    scrollTop,
    scrollLeft,
  } = element;
  if (clientWidth <= 0 || clientHeight <= 0) return null;

  const maxScroll =
    axis === "y" ? scrollHeight - clientHeight : scrollWidth - clientWidth;
  if (maxScroll <= 1) return null;

  const rect = element.getBoundingClientRect();
  const style = window.getComputedStyle(element);
  const borderTop = parseFloat(style.borderTopWidth) || 0;
  const borderRight = parseFloat(style.borderRightWidth) || 0;
  const borderBottom = parseFloat(style.borderBottomWidth) || 0;
  const borderLeft = parseFloat(style.borderLeftWidth) || 0;
  // `offsetWidth - clientWidth` is borders plus a classic scrollbar gutter.
  const gutterX = element.offsetWidth - clientWidth - borderLeft - borderRight;
  const gutterY =
    element.offsetHeight - clientHeight - borderTop - borderBottom;

  if (axis === "y") {
    const track = clientHeight;
    const size = thumbSize(track, clientHeight, scrollHeight);
    const offset = scrollOffset(scrollTop, maxScroll, track - size);
    const thickness =
      gutterX > 0 ? Math.min(THUMB_THICKNESS, gutterX) : THUMB_THICKNESS;
    const x =
      gutterX > 0
        ? rect.left + borderLeft + clientWidth + (gutterX - thickness) / 2
        : rect.right - borderRight - thickness - 2;
    return {
      x,
      y: rect.top + borderTop + offset,
      width: thickness,
      height: size,
    };
  }

  const track = clientWidth;
  const size = thumbSize(track, clientWidth, scrollWidth);
  const offset = scrollOffset(scrollLeft, maxScroll, track - size);
  const thickness =
    gutterY > 0 ? Math.min(THUMB_THICKNESS, gutterY) : THUMB_THICKNESS;
  const y =
    gutterY > 0
      ? rect.top + borderTop + clientHeight + (gutterY - thickness) / 2
      : rect.bottom - borderBottom - thickness - 2;
  return {
    x: rect.left + borderLeft + offset,
    y,
    width: size,
    height: thickness,
  };
}

function thumbSize(track: number, viewport: number, content: number): number {
  if (content <= viewport) return track;
  return Math.min(
    track,
    Math.max(THUMB_MIN_SIZE, (track * viewport) / content),
  );
}

function scrollOffset(
  scroll: number,
  maxScroll: number,
  travel: number,
): number {
  const ratio = Math.min(1, Math.max(0, Math.abs(scroll) / maxScroll));
  return ratio * travel;
}
