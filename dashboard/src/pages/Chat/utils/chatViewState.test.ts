import { describe, expect, it } from "vitest";
import { deriveChatViewState, type ChatViewInput } from "./chatViewState";

const base: ChatViewInput = {
  hasMessages: false,
  isStreaming: false,
  threadId: "thr_1",
  awaitingHistory: false,
  historyError: false,
  sessionHasMessages: null,
};

describe("deriveChatViewState", () => {
  it("shows the welcome for the thread-less new-task view", () => {
    expect(deriveChatViewState({ ...base, threadId: null })).toEqual({
      showWelcome: true,
      showThreadChrome: false,
    });
    // A stale failure from the thread we just left must not suppress it.
    expect(
      deriveChatViewState({ ...base, threadId: null, historyError: true }),
    ).toEqual({ showWelcome: true, showThreadChrome: false });
  });

  it("shows the conversation for messages in the store", () => {
    expect(
      deriveChatViewState({
        ...base,
        hasMessages: true,
        awaitingHistory: true,
      }),
    ).toEqual({ showWelcome: false, showThreadChrome: true });
  });

  it("does not claim title chrome for optimistic messages before the URL has a thread", () => {
    expect(
      deriveChatViewState({ ...base, hasMessages: true, threadId: null }),
    ).toEqual({ showWelcome: false, showThreadChrome: false });
  });

  it("shows the conversation once the list reports content", () => {
    expect(
      deriveChatViewState({
        ...base,
        awaitingHistory: true,
        sessionHasMessages: true,
      }),
    ).toEqual({ showWelcome: false, showThreadChrome: true });
  });

  it("shows the conversation while a turn runs or waits for the user", () => {
    expect(deriveChatViewState({ ...base, sessionTurnActive: true })).toEqual({
      showWelcome: false,
      showThreadChrome: true,
    });
    expect(deriveChatViewState({ ...base, sessionAwaitingUser: true })).toEqual(
      { showWelcome: false, showThreadChrome: true },
    );
  });

  it("shows the welcome for a thread the list counted as empty, before history", () => {
    expect(
      deriveChatViewState({
        ...base,
        awaitingHistory: true,
        sessionHasMessages: false,
      }),
    ).toEqual({ showWelcome: true, showThreadChrome: false });
  });

  it("keeps the neutral shell while an unlisted thread hydrates", () => {
    expect(deriveChatViewState({ ...base, awaitingHistory: true })).toEqual({
      showWelcome: false,
      showThreadChrome: false,
    });
  });

  it("shows the welcome once an unlisted thread's empty history settles", () => {
    expect(deriveChatViewState(base)).toEqual({
      showWelcome: true,
      showThreadChrome: false,
    });
  });

  it("keeps the shell without a title bar when history fails", () => {
    expect(deriveChatViewState({ ...base, historyError: true })).toEqual({
      showWelcome: false,
      showThreadChrome: false,
    });
    // The list may still say "empty"; the failed read is the reason we cannot
    // see the messages, so the retry affordance must stay.
    expect(
      deriveChatViewState({
        ...base,
        historyError: true,
        awaitingHistory: true,
        sessionHasMessages: false,
      }),
    ).toEqual({ showWelcome: false, showThreadChrome: false });
  });

  it("keeps the title bar and retry for a conversation the list reports", () => {
    expect(
      deriveChatViewState({
        ...base,
        historyError: true,
        sessionHasMessages: true,
      }),
    ).toEqual({ showWelcome: false, showThreadChrome: true });
  });

  it("never shows the welcome and the title bar together", () => {
    const bools = [false, true];
    for (const hasMessages of bools) {
      for (const isStreaming of bools) {
        for (const threadId of [null, "thr_1"]) {
          for (const awaitingHistory of bools) {
            for (const historyError of bools) {
              for (const sessionHasMessages of [null, false, true]) {
                for (const sessionTurnActive of bools) {
                  for (const sessionAwaitingUser of bools) {
                    const state = deriveChatViewState({
                      hasMessages,
                      isStreaming,
                      threadId,
                      awaitingHistory,
                      historyError,
                      sessionHasMessages,
                      sessionTurnActive,
                      sessionAwaitingUser,
                    });
                    expect(state.showWelcome && state.showThreadChrome).toBe(
                      false,
                    );
                  }
                }
              }
            }
          }
        }
      }
    }
  });
});
