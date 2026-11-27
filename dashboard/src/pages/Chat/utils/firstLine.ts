/** First non-empty line of a multi-line description (expert / team blurbs). */
export function firstLine(text: string | null | undefined): string {
  if (!text) return "";
  for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
    const trimmed = line.trim();
    if (trimmed) return trimmed;
  }
  return "";
}
