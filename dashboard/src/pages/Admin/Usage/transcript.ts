/**
 * Transcript projection for the admin usage drawer.
 *
 * The audit drawer answers "who asked what and what did the AI reply", so the
 * transcript keeps questions and final replies only: thinking blocks, tool
 * calls, tool results and tool rows are intermediate steps and stay hidden.
 * The Excel export keeps the full blocks for auditing.
 */

import type { AdminMessageBlock } from "../../../api/modules/adminConversations";

/** The fields the transcript filter reads from a projected history message. */
export interface TranscriptMessage {
  role: string;
  status?: string;
  content?: AdminMessageBlock[];
}

export function isAssistantRole(role: string): boolean {
  return role === "assistant" || role === "ai";
}

/** Visible reply paragraphs: text blocks only, blank ones dropped. */
export function replyTexts(message: TranscriptMessage): string[] {
  const texts: string[] = [];
  for (const block of message.content ?? []) {
    if (block.type !== "text") continue;
    const text = typeof block.text === "string" ? block.text : "";
    if (text.trim() !== "") texts.push(text);
  }
  return texts;
}

/** Questions and replies stay; tool rows and tool-only turns drop out. */
export function shouldShowMessage(message: TranscriptMessage): boolean {
  if (message.role === "tool") return false;
  if (!isAssistantRole(message.role)) return true;
  return message.status === "error" || replyTexts(message).length > 0;
}
