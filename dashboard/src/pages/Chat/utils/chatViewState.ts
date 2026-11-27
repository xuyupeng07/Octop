/**
 * Derived content/chrome state for the chat view.
 *
 * Two async sources answer the same question — "is this URL a conversation or a
 * blank new task?" — at different times:
 *
 * - the session-list row (server-counted ``has_messages``, ``turn_active``,
 *   ``awaiting_user``), available before the thread history request settles;
 * - the thread history itself.
 *
 * Reading the title bar from one and the welcome from the other let an empty
 * thread paint a conversation bar while its history was in flight, then drop it
 * when the welcome took over. Both flags are therefore derived together from
 * the same inputs, in one place, and are mutually exclusive:
 *
 * - a known conversation (messages in the store, streaming, or the list reports
 *   content) → the message view with the title bar;
 * - the blank new task, or a thread the list counted as empty → the welcome;
 * - a thread whose content is still unknown → neither (same-height empty title
 *   row + message loading shell), so nothing has to be withdrawn later.
 */
export interface ChatViewInput {
  /** Messages currently in the chat store for the open thread. */
  hasMessages: boolean;
  /** A turn is streaming into the open thread. */
  isStreaming: boolean;
  /** Thread id in the URL; ``null`` is the blank new-task view. */
  threadId: string | null;
  /** The thread history request is still in flight. */
  awaitingHistory: boolean;
  /** The thread history request failed. */
  historyError: boolean;
  /** The thread's session-list row, or ``null`` when the list has no answer. */
  sessionHasMessages: boolean | null;
  sessionTurnActive?: boolean;
  sessionAwaitingUser?: boolean;
}

export interface ChatViewState {
  showWelcome: boolean;
  showThreadChrome: boolean;
}

export function deriveChatViewState({
  hasMessages,
  isStreaming,
  threadId,
  awaitingHistory,
  historyError,
  sessionHasMessages,
  sessionTurnActive = false,
  sessionAwaitingUser = false,
}: ChatViewInput): ChatViewState {
  if (
    hasMessages ||
    isStreaming ||
    sessionHasMessages === true ||
    sessionTurnActive ||
    sessionAwaitingUser
  ) {
    // The store may already hold the optimistic first message while the URL is
    // still the blank new-task view; that is a conversation body without a
    // thread title to paint yet.
    return { showWelcome: false, showThreadChrome: Boolean(threadId) };
  }
  // A URL without a thread is the blank new-task view, whatever the previous
  // thread's history state was.
  if (!threadId) return { showWelcome: true, showThreadChrome: false };
  // A failed read never paints the welcome: the thread may be a real
  // conversation whose messages failed to arrive, and its retry must stay.
  if (historyError) return { showWelcome: false, showThreadChrome: false };
  // The list's count settles emptiness before the history request does, so an
  // empty thread never waits through a loading shell or paints a title bar.
  if (sessionHasMessages === false) {
    return { showWelcome: true, showThreadChrome: false };
  }
  // Neither source has answered yet: keep the neutral shell.
  if (awaitingHistory) return { showWelcome: false, showThreadChrome: false };
  // History settled empty for a thread the list did not report.
  return { showWelcome: true, showThreadChrome: false };
}
