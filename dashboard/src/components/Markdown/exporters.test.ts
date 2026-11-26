import { describe, expect, it } from "vitest";
import { svgDownloadMarkup, tableToCsv } from "./exporters";

function tableFromHtml(html: string): HTMLTableElement {
  const host = document.createElement("div");
  host.innerHTML = html;
  return host.querySelector("table")!;
}

describe("tableToCsv", () => {
  it("serializes rows and escapes commas and quotes", () => {
    const table = tableFromHtml(`
      <table>
        <thead>
          <tr><th>Name</th><th>Note</th></tr>
        </thead>
        <tbody>
          <tr><td>A, B</td><td>say "hi"</td></tr>
        </tbody>
      </table>
    `);

    expect(tableToCsv(table)).toBe('Name,Note\r\n"A, B","say ""hi"""');
  });

  it("collapses whitespace and keeps empty cells", () => {
    const table = tableFromHtml(`
      <table>
        <tr><td>  two   words  </td><td></td></tr>
      </table>
    `);

    expect(tableToCsv(table)).toBe("two words,");
  });

  it("returns an empty string for an empty table", () => {
    expect(tableToCsv(tableFromHtml("<table></table>"))).toBe("");
  });
});

describe("svgDownloadMarkup", () => {
  it("pins the viewBox size and drops the inline max-width", () => {
    const markup =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 40" style="max-width: 120px"><g/></svg>';

    const result = svgDownloadMarkup(markup);

    expect(result).toContain('width="120"');
    expect(result).toContain('height="40"');
    expect(result).not.toContain("max-width");
    expect(result).toContain('xmlns="http://www.w3.org/2000/svg"');
  });

  it("leaves non-svg markup untouched", () => {
    expect(svgDownloadMarkup("<html><body /></html>")).toBe(
      "<html><body /></html>",
    );
  });
});
