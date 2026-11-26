/** Text/diagram exporters backing the Markdown block toolbars. */

/** Serialize a rendered table to RFC 4180 CSV (no trailing newline). */
export function tableToCsv(table: HTMLTableElement): string {
  return Array.from(table.rows)
    .map((row) =>
      Array.from(row.cells)
        .map((cell) => csvCell(normalizeCellText(cell)))
        .join(","),
    )
    .join("\r\n");
}

function normalizeCellText(cell: HTMLTableCellElement): string {
  const text = cell.innerText ?? cell.textContent ?? "";
  return text.replace(/\s+/g, " ").trim();
}

function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/**
 * Turn a Mermaid-rendered SVG into a standalone file: pin the natural
 * width/height from the viewBox and drop the inline `max-width` that would
 * otherwise shrink the opened file.
 */
export function svgDownloadMarkup(markup: string): string {
  const doc = new DOMParser().parseFromString(markup, "image/svg+xml");
  const root = doc.documentElement;
  if (root.nodeName.toLowerCase() !== "svg") return markup;

  if (!root.getAttribute("xmlns")) {
    root.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  }

  const viewBox = (root.getAttribute("viewBox") || "")
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (
    viewBox.length === 4 &&
    viewBox.every((value) => Number.isFinite(value))
  ) {
    root.setAttribute("width", String(viewBox[2]));
    root.setAttribute("height", String(viewBox[3]));
  }

  root.removeAttribute("style");
  return new XMLSerializer().serializeToString(root);
}
