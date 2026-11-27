import { describe, expect, it } from "vitest";
import type { ChatMessage } from "../hooks/sseHelpers";
import { turnUsedFileTool } from "./messageContent";

function toolMsg(
  argumentsJson: string,
  status: ChatMessage["status"] = "done",
) {
  return {
    id: "t1",
    role: "assistant" as const,
    content: "",
    status,
    timestamp: 1,
    toolData: { name: "write_file", arguments: argumentsJson },
  };
}

function split(tools: ChatMessage[], answerMessage?: ChatMessage) {
  return {
    tools,
    thinkings: [],
    processSteps: [],
    answerMessage: answerMessage ?? null,
  };
}

describe("turnUsedFileTool", () => {
  it("opens the file-change card for a deliverable workspace write", () => {
    expect(
      turnUsedFileTool(
        split([toolMsg(JSON.stringify({ path: "outbound/a.md" }))]),
      ),
    ).toBe(true);
  });

  it("hides the card for harness state the workspace UI cannot open", () => {
    const marker =
      "/Users/wally/.octop/agents/.users/6RBNQW/3/.octop/.bootstrapped";
    expect(
      turnUsedFileTool(
        split([toolMsg(JSON.stringify({ file_path: marker, content: "" }))]),
      ),
    ).toBe(false);
  });

  it("keeps the card while write args are still streaming", () => {
    expect(turnUsedFileTool(split([toolMsg("", "streaming")]))).toBe(true);
  });

  it("filters stamped edited files by deliverability", () => {
    const answer = {
      id: "a1",
      role: "assistant" as const,
      content: "done",
      timestamp: 2,
      editedFiles: [".octop/.bootstrapped"],
    };
    expect(turnUsedFileTool(split([], answer))).toBe(false);
    expect(
      turnUsedFileTool(
        split([], { ...answer, editedFiles: ["outbound/report.md"] }),
      ),
    ).toBe(true);
  });
});
