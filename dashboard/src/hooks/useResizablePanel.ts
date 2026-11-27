import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from "react";
import { beginPointerDragSession } from "./usePointerDragSession";

export type ResizableAxis = "x" | "y";

export interface ResizablePanelHandleProps {
  role: "separator";
  "aria-orientation": "vertical" | "horizontal";
  "aria-valuenow": number;
  "aria-valuemin": number;
  "aria-valuemax": number;
  "aria-valuetext": string;
  tabIndex: number;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  onDoubleClick: () => void;
}

export interface UseResizablePanelOptions {
  /** Axis the separator moves along: `x` resizes width, `y` resizes height. */
  axis?: ResizableAxis;
  min: number;
  /** Fixed upper bound, or a resolver re-evaluated on every interaction. */
  max: number | (() => number);
  defaultSize: number;
  /** localStorage key for the committed pixel size. Omit for custom storage. */
  storageKey?: string;
  /**
   * Grow when the pointer moves toward lower coordinates. Right-anchored
   * (width) and bottom-anchored (height) panels pass `true`.
   */
  invert?: boolean;
  /** Keyboard arrow step in px. Shift multiplies it by 4. Default 8. */
  keyboardStep?: number;
  /** Element that receives the live size during a drag. */
  targetRef?: RefObject<HTMLElement | null>;
  /** Custom DOM writer; defaults to `width` (x) or `height` (y) in px. */
  applySize?: (element: HTMLElement, size: number) => void;
  /** Live size sink when no element ref is used. */
  onDrag?: (size: number) => void;
  /** Called after a drag / key press / reset commits a new size. */
  onCommit?: (size: number) => void;
}

function clampSize(size: number, min: number, max: number): number {
  // Min wins if a viewport clamp makes max < min; panel sizes stay integers.
  return Math.round(Math.max(min, Math.min(max, size)));
}

function readStoredSize(
  storageKey: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  if (!storageKey) return clampSize(fallback, min, max);
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const stored = Number.parseInt(raw, 10);
      if (Number.isFinite(stored)) return clampSize(stored, min, max);
    }
  } catch {
    /* ignore */
  }
  return clampSize(fallback, min, max);
}

function persistSize(storageKey: string | undefined, size: number): void {
  if (!storageKey) return;
  try {
    localStorage.setItem(storageKey, String(size));
  } catch {
    /* ignore */
  }
}

/**
 * Single source of truth for drag-to-resize panels.
 *
 * Covers every resize surface in the dashboard (nav rail, history rail,
 * page list panels, chat dock): pointer drag with rAF-batched DOM writes,
 * committed React state + localStorage on release, keyboard support,
 * double-click reset and ARIA separator semantics.
 *
 * Consumers render the committed size themselves; live drags are written
 * straight to the target element so heavy children do not re-render on every
 * pointermove. Provide either ``targetRef`` (with ``applySize`` when the
 * element owns extra styles such as ``min-width``) or ``onDrag``.
 */
export function useResizablePanel({
  axis = "x",
  min,
  max,
  defaultSize,
  storageKey,
  invert = false,
  keyboardStep = 8,
  targetRef,
  applySize,
  onDrag,
  onCommit,
}: UseResizablePanelOptions) {
  const resolveMax = useCallback(
    () => (typeof max === "function" ? max() : max),
    [max],
  );
  const [size, setSizeState] = useState(() =>
    readStoredSize(storageKey, defaultSize, min, resolveMax()),
  );
  const [isResizing, setIsResizing] = useState(false);
  const sizeRef = useRef(size);
  sizeRef.current = size;
  const targetElRef = useRef<HTMLElement | null>(null);
  const pendingRef = useRef<number | null>(null);
  const startRef = useRef({ pos: 0, size: 0 });
  const optionsRef = useRef({
    axis,
    min,
    max,
    defaultSize,
    storageKey,
    invert,
    keyboardStep,
    targetRef,
    applySize,
    onDrag,
    onCommit,
  });
  optionsRef.current = {
    axis,
    min,
    max,
    defaultSize,
    storageKey,
    invert,
    keyboardStep,
    targetRef,
    applySize,
    onDrag,
    onCommit,
  };

  const applyToElement = useCallback((element: HTMLElement, next: number) => {
    const opts = optionsRef.current;
    if (opts.applySize) {
      opts.applySize(element, next);
      return;
    }
    if (opts.axis === "x") element.style.width = `${next}px`;
    else element.style.height = `${next}px`;
  }, []);

  const applyLive = useCallback(
    (next: number) => {
      const opts = optionsRef.current;
      const element = targetElRef.current ?? opts.targetRef?.current ?? null;
      if (element) applyToElement(element, next);
      opts.onDrag?.(next);
    },
    [applyToElement],
  );

  const commit = useCallback(
    (next: number) => {
      const opts = optionsRef.current;
      const clamped = clampSize(
        next,
        opts.min,
        typeof opts.max === "function" ? opts.max() : opts.max,
      );
      sizeRef.current = clamped;
      setSizeState(clamped);
      applyLive(clamped);
      persistSize(opts.storageKey, clamped);
      opts.onCommit?.(clamped);
    },
    [applyLive],
  );

  const setSize = useCallback(
    (next: number) => {
      commit(next);
    },
    [commit],
  );

  const reset = useCallback(() => {
    commit(optionsRef.current.defaultSize);
  }, [commit]);

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      const opts = optionsRef.current;
      const growingKey =
        opts.axis === "x"
          ? opts.invert
            ? "ArrowLeft"
            : "ArrowRight"
          : opts.invert
          ? "ArrowUp"
          : "ArrowDown";
      const shrinkingKey =
        opts.axis === "x"
          ? opts.invert
            ? "ArrowRight"
            : "ArrowLeft"
          : opts.invert
          ? "ArrowDown"
          : "ArrowUp";
      const step = opts.keyboardStep * (event.shiftKey ? 4 : 1);
      const maxSize = typeof opts.max === "function" ? opts.max() : opts.max;

      let next: number | null = null;
      if (event.key === growingKey) next = sizeRef.current + step;
      else if (event.key === shrinkingKey) next = sizeRef.current - step;
      else if (event.key === "Home") next = opts.min;
      else if (event.key === "End") next = maxSize;
      if (next === null) return;
      event.preventDefault();
      commit(next);
    },
    [commit],
  );

  const startResize = useCallback(
    (
      event: PointerEvent<Element>,
      opts?: { targetEl?: HTMLElement | null },
    ) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();

      targetElRef.current =
        opts?.targetEl ?? optionsRef.current.targetRef?.current ?? null;
      const axisNow = optionsRef.current.axis;
      startRef.current = {
        pos: axisNow === "x" ? event.clientX : event.clientY,
        size: sizeRef.current,
      };
      pendingRef.current = sizeRef.current;
      setIsResizing(true);
      applyLive(sizeRef.current);

      beginPointerDragSession({
        pointerId: event.pointerId,
        target: event.currentTarget as HTMLElement,
        cursor: axisNow === "x" ? "col-resize" : "row-resize",
        onMove: (clientX, clientY) => {
          const current = axisNow === "x" ? clientX : clientY;
          const delta = current - startRef.current.pos;
          const optsNow = optionsRef.current;
          const next = clampSize(
            startRef.current.size + (optsNow.invert ? -delta : delta),
            optsNow.min,
            typeof optsNow.max === "function" ? optsNow.max() : optsNow.max,
          );
          pendingRef.current = next;
          applyLive(next);
        },
        onEnd: () => {
          const finalSize = pendingRef.current ?? sizeRef.current;
          pendingRef.current = null;
          targetElRef.current = null;
          setIsResizing(false);
          commit(finalSize);
        },
      });
    },
    [applyLive, commit],
  );

  // Re-clamp when the stored/bound values change (e.g. a responsive max
  // shrinks after a window resize) without writing storage.
  useEffect(() => {
    const clamped = clampSize(sizeRef.current, min, resolveMax());
    if (clamped !== sizeRef.current) {
      sizeRef.current = clamped;
      setSizeState(clamped);
      const element = targetElRef.current ?? targetRef?.current ?? null;
      if (element) applyToElement(element, clamped);
    }
  }, [applyToElement, min, resolveMax, targetRef]);

  const maxSize = resolveMax();
  const handleProps: ResizablePanelHandleProps = {
    role: "separator",
    "aria-orientation": axis === "x" ? "vertical" : "horizontal",
    "aria-valuenow": size,
    "aria-valuemin": min,
    "aria-valuemax": maxSize,
    "aria-valuetext": `${size}px`,
    tabIndex: 0,
    onKeyDown,
    onDoubleClick: reset,
  };

  return {
    size,
    isResizing,
    setSize,
    reset,
    startResize,
    onKeyDown,
    handleProps,
  };
}
