/**
 * Screenshot helpers for rendered Markdown blocks (tables, Mermaid diagrams).
 *
 * `html-to-image` is imported lazily so its weight only loads when the user
 * actually copies or downloads a block.
 */

const PNG_MIME = "image/png";

/** Walk up from `element` until a non-transparent background is found. */
export function resolveOpaqueBackground(element: Element): string {
  let current: Element | null = element;
  while (current) {
    const background = window.getComputedStyle(current).backgroundColor;
    if (
      background &&
      background !== "transparent" &&
      !isFullyTransparent(background)
    ) {
      return background;
    }
    current = current.parentElement;
  }
  return "#ffffff";
}

function isFullyTransparent(color: string): boolean {
  const match = /^rgba?\(([^)]+)\)$/i.exec(color);
  if (!match) return false;
  const parts = match[1].split(",").map((part) => part.trim());
  if (parts.length < 4) return false;
  return Number.parseFloat(parts[3]) === 0;
}

/** Use the SVG viewBox as the export size so PNGs keep the diagram's detail. */
function svgExportSize(
  svg: SVGSVGElement,
): { width: number; height: number } | undefined {
  const viewBox = svg.viewBox?.baseVal;
  if (viewBox && viewBox.width > 0 && viewBox.height > 0) {
    return {
      width: Math.ceil(viewBox.width),
      height: Math.ceil(viewBox.height),
    };
  }
  return undefined;
}

export interface CaptureOptions {
  /** Defaults to the nearest opaque ancestor background. */
  backgroundColor?: string;
  /** Multiplier over CSS pixels; 2 keeps text crisp on HiDPI displays. */
  pixelRatio?: number;
}

/** Render an element (or a rendered Mermaid `<svg>`) to a PNG blob. */
export async function captureBlockAsPng(
  element: Element,
  options: CaptureOptions = {},
): Promise<Blob> {
  const { toBlob } = await import("html-to-image");
  const size =
    element instanceof SVGSVGElement ? svgExportSize(element) : undefined;
  const blob = await toBlob(element as HTMLElement, {
    width: size?.width,
    height: size?.height,
    backgroundColor:
      options.backgroundColor ?? resolveOpaqueBackground(element),
    pixelRatio: options.pixelRatio ?? 2,
    cacheBust: true,
    skipFonts: true,
  });
  if (!blob) throw new Error("element screenshot returned no data");
  return blob;
}

/** Copy a PNG blob to the clipboard. Returns false when unsupported/denied. */
export async function copyPngToClipboard(blob: Blob): Promise<boolean> {
  if (!window.isSecureContext || typeof ClipboardItem === "undefined") {
    return false;
  }
  if (typeof navigator.clipboard?.write !== "function") return false;
  try {
    await navigator.clipboard.write([new ClipboardItem({ [PNG_MIME]: blob })]);
    return true;
  } catch {
    return false;
  }
}
