import type { SlashCommandSpec } from "../api/modules/slash";

/** Slash usage declares a required `<arg>` (not optional `[arg]`). */
export function slashCommandNeedsInput(spec: SlashCommandSpec): boolean {
  const usage = spec.usage || spec.command;
  return /<[^>]+>/.test(usage);
}

/** Text to insert when a parameterized slash command is picked from the menu. */
export function slashCommandPrefillText(spec: SlashCommandSpec): string {
  const usage = spec.usage || spec.command;
  if (usage.includes("switch <")) {
    return spec.command === "/agent" ? "/agent switch " : `${spec.command} `;
  }
  return `${spec.command} `;
}
