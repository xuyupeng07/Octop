import type { CompanyContextFile } from "../../api/modules/companyContext";

/** First level-1 heading in the Markdown body, or null. */
export function headingLabel(content: string): string | null {
  const heading = content.match(/^\s*#\s+(.+?)\s*$/m);
  return heading?.[1]?.trim() || null;
}

/**
 * The tab name is always the first level-1 heading. Never use the server
 * `label` or the filename: the old backend does not return a label, and using
 * a filename makes a just-saved tab appear as `business-goals.md`.
 */
export function labelFor(file: CompanyContextFile): string {
  return headingLabel(file.content) ?? file.key;
}

/** A context tab requires non-empty content that starts with an H1. */
export function isContextTab(file: CompanyContextFile): boolean {
  return Boolean(file.content.trim() && headingLabel(file.content));
}

/** Prefix a non-empty Markdown body with an H1 when the user removed it. */
export function withHeading(content: string, fallback: string): string {
  if (!content.trim() || headingLabel(content)) return content;
  return `# ${fallback}\n\n${content.replace(/^\s+/, "")}`;
}
