import { describe, expect, it } from "vitest";
import { readMessageFeedback, writeMessageFeedback } from "./messageFeedback";

describe("message feedback store", () => {
  it("round-trips a vote per message id", () => {
    writeMessageFeedback("feedback-up", "up");
    writeMessageFeedback("feedback-down", "down");

    expect(readMessageFeedback("feedback-up")).toBe("up");
    expect(readMessageFeedback("feedback-down")).toBe("down");
    expect(readMessageFeedback("feedback-missing")).toBeNull();
  });

  it("overwrites an existing vote", () => {
    writeMessageFeedback("feedback-swap", "up");
    writeMessageFeedback("feedback-swap", "down");
    expect(readMessageFeedback("feedback-swap")).toBe("down");
  });

  it("clears a vote when the value is null", () => {
    writeMessageFeedback("feedback-clear", "up");
    writeMessageFeedback("feedback-clear", null);
    expect(readMessageFeedback("feedback-clear")).toBeNull();
  });

  it("no-ops for an empty message id", () => {
    writeMessageFeedback("", "up");
    expect(readMessageFeedback("")).toBeNull();
  });
});
