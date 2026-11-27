/**
 * Mirrors the backend guard in `src/octop/infra/gateway/slash/parser.py`: a
 * command name ends at whitespace, so a path like `/root/ddd` is plain text.
 */
const SLASH_COMMAND_RE = /^\/(?:[a-zA-Z][\w-]*(?:\s[\s\S]*)?)?$/;

/** True while the text reads as a command, with or without arguments. */
export function isSlashCommandText(text: string): boolean {
  return SLASH_COMMAND_RE.test(text);
}

/**
 * Slash token ending at ``cursor`` (defaults to the end of the text), wherever
 * it starts: line start or after whitespace. ``query`` is the part after ``/``;
 * ``start`` is the slash index.
 */
export function getSlashTokenAtCursor(
  text: string,
  cursor: number = text.length,
): { query: string; start: number } | null {
  const end = Math.max(0, Math.min(cursor, text.length));
  const before = text.slice(0, end);
  const match = /(?:^|\s)\/([a-zA-Z][\w-]*)?$/.exec(before);
  if (!match) return null;
  const query = match[1] ?? "";
  return { query, start: end - query.length - 1 };
}

/** Backwards-compatible alias for the common typing-at-the-end case. */
export function getSlashTokenAtEnd(
  text: string,
): { query: string; start: number } | null {
  return getSlashTokenAtCursor(text, text.length);
}
