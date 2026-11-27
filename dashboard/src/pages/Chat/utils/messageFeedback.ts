/**
 * Like/dislike votes on assistant messages.
 *
 * Kept in a module-scoped map so virtualized rows and thread switches keep the
 * vote for this page session. There is no server feedback endpoint yet, so the
 * vote is a local UI signal rather than durable training data.
 */
export type MessageFeedback = "up" | "down";

const votes = new Map<string, MessageFeedback>();

export function readMessageFeedback(messageId: string): MessageFeedback | null {
  if (!messageId) return null;
  return votes.get(messageId) ?? null;
}

export function writeMessageFeedback(
  messageId: string,
  value: MessageFeedback | null,
): void {
  if (!messageId) return;
  if (value === null) {
    votes.delete(messageId);
  } else {
    votes.set(messageId, value);
  }
}
