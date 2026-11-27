import { describe, expect, it } from "vitest";
import { replyTexts, shouldShowMessage } from "./transcript";

describe("admin usage transcript projection", () => {
  it("keeps reply text and drops thinking / tool blocks", () => {
    const message = {
      role: "assistant",
      content: [
        { type: "thinking", thinking: "先看档案" },
        { type: "text", text: "老板你好，我是数字分身。" },
        { type: "tool_use", name: "read_file", input: { path: "SOUL.md" } },
        { type: "text", text: "请告诉我要做哪件事。" },
      ],
    };
    expect(replyTexts(message)).toEqual([
      "老板你好，我是数字分身。",
      "请告诉我要做哪件事。",
    ]);
    expect(shouldShowMessage(message)).toBe(true);
  });

  it("hides assistant turns with no reply text", () => {
    expect(
      shouldShowMessage({
        role: "assistant",
        content: [
          { type: "thinking", thinking: "内部推理" },
          { type: "tool_use", name: "ls", input: { dir: "." } },
        ],
      }),
    ).toBe(false);
    expect(shouldShowMessage({ role: "assistant", content: [] })).toBe(false);
    expect(
      shouldShowMessage({
        role: "assistant",
        content: [{ type: "text", text: "  " }],
      }),
    ).toBe(false);
  });

  it("keeps a failed assistant turn so the error stays visible", () => {
    expect(
      shouldShowMessage({ role: "assistant", status: "error", content: [] }),
    ).toBe(true);
  });

  it("hides tool result rows", () => {
    expect(
      shouldShowMessage({
        role: "tool",
        content: [
          { type: "tool_result", name: "read_file", output: "content" },
        ],
      }),
    ).toBe(false);
  });

  it("keeps user questions", () => {
    expect(
      shouldShowMessage({
        role: "user",
        content: [{ type: "text", text: "你好" }],
      }),
    ).toBe(true);
    expect(shouldShowMessage({ role: "user", content: [] })).toBe(true);
  });
});
