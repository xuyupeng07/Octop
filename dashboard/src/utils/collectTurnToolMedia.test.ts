import { describe, expect, it } from "vitest";
import type { ChatMessage } from "../pages/Chat/hooks/useChat";
import type { AssistantTurnSplit } from "../pages/Chat/utils/messageContent";
import { collectTurnToolMedia } from "./collectTurnToolMedia";
import { collectToolMediaFromToolData, fileMediaKey } from "./toolMediaBlocks";

const AGENT = "main";
const FILE_NAME = "方案16-技术薪酬-v1.docx";
const ABS_PATH = `/Users/me/.octop/agents/main/output/第3天/${FILE_NAME}`;
const MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** Tool result of ``send_file_to_user`` as stored / streamed to the dashboard. */
const TOOL_OUTPUT = JSON.stringify({
  type: "file",
  path: ABS_PATH,
  filename: FILE_NAME,
  media_type: MIME,
});

/** The WS ``attachment`` frame for the same delivery (media preview URL). */
const ATTACHMENT = {
  url: `/api/agents/main/media/preview?source=${encodeURIComponent(
    `file://${ABS_PATH}`,
  )}&mime_type=${encodeURIComponent(MIME)}`,
  kind: "file" as const,
  filename: FILE_NAME,
  mediaType: MIME,
};

function toolMessage(
  id: string,
  output: string,
  attachments?: ChatMessage["attachments"],
  speakerAgentId = AGENT,
): ChatMessage {
  return {
    id,
    role: "tool",
    content: "",
    timestamp: 0,
    speakerAgentId,
    toolData: { name: "send_file_to_user", output },
    attachments,
  };
}

function turn(tools: ChatMessage[]): AssistantTurnSplit {
  return {
    tools,
    thinkings: [],
    processSteps: [],
    answerMessage: null,
    errorMessages: [],
  };
}

describe("fileMediaKey", () => {
  it("matches download and preview URLs for one workspace file", () => {
    const download = `/api/agents/main/workspace/download?path=${encodeURIComponent(
      ABS_PATH,
    )}`;
    expect(fileMediaKey(ATTACHMENT.url)).toBe(fileMediaKey(download));
  });

  it("keeps opaque source URLs as their own key", () => {
    expect(fileMediaKey("https://example.com/a/b.pdf")).toBe(
      "url:https://example.com/a/b.pdf",
    );
  });

  it("matches relative and per-viewer absolute spellings of one file", () => {
    const relative = `/api/agents/main/workspace/download?path=${encodeURIComponent(
      "generated/a.md",
    )}`;
    const absolute = `/api/agents/main/workspace/download?path=${encodeURIComponent(
      "/Users/me/.octop/agents/.users/main/4/generated/a.md",
    )}`;
    expect(fileMediaKey(relative)).toBe(fileMediaKey(absolute));
  });
});

describe("collectToolMediaFromToolData", () => {
  it("keeps one card when the file arrives in both output and attachment", () => {
    const media = collectToolMediaFromToolData(
      { name: "send_file_to_user", output: TOOL_OUTPUT },
      AGENT,
      [ATTACHMENT],
    );

    expect(media.files).toHaveLength(1);
    expect(media.files[0]?.filename).toBe(FILE_NAME);
  });

  it("keeps one card when the file arrives as relative and absolute paths", () => {
    const media = collectToolMediaFromToolData(
      { name: "send_file_to_user", output: TOOL_OUTPUT },
      AGENT,
      [
        {
          url: `/api/agents/${AGENT}/workspace/download?path=${encodeURIComponent(
            `output/第3天/${FILE_NAME}`,
          )}`,
          kind: "file",
          filename: FILE_NAME,
          mediaType: MIME,
        },
      ],
    );

    expect(media.files).toHaveLength(1);
    expect(media.files[0]?.filename).toBe(FILE_NAME);
  });

  it("keeps distinct files that live in different folders", () => {
    const otherPath = `/Users/me/.octop/agents/main/output/第4天/${FILE_NAME}`;
    const media = collectToolMediaFromToolData(
      {
        name: "send_file_to_user",
        output: JSON.stringify({
          type: "file",
          path: otherPath,
          filename: FILE_NAME,
          media_type: MIME,
        }),
      },
      AGENT,
      [ATTACHMENT],
    );

    expect(media.files).toHaveLength(2);
    expect(
      new Set(media.files.map((file) => fileMediaKey(file.url))).size,
    ).toBe(2);
  });
});

describe("collectTurnToolMedia", () => {
  it("ignores an ls listing that mentions an image", () => {
    const media = collectTurnToolMedia(
      turn([
        {
          id: "tool-ls",
          role: "tool",
          content: "",
          timestamp: 0,
          speakerAgentId: AGENT,
          toolData: {
            name: "ls",
            arguments: '{"path":"."}',
            output:
              "['/Users/me/.octop/agents/main/avatar.png', '/Users/me/.octop/agents/main/outbound/']",
          },
        },
      ]),
    );

    expect(media.images).toEqual([]);
    expect(media.files).toEqual([]);
  });

  it("dedupes the same file across tool messages in one turn", () => {
    const media = collectTurnToolMedia(
      turn([
        toolMessage("tool-1", TOOL_OUTPUT, [ATTACHMENT]),
        toolMessage("tool-2", TOOL_OUTPUT),
      ]),
    );

    expect(media.files).toHaveLength(1);
  });

  it("keeps one file per workspace across agents", () => {
    const otherAgentPath = `/Users/me/.octop/agents/other/output/${FILE_NAME}`;
    const media = collectTurnToolMedia(
      turn([
        toolMessage("tool-1", TOOL_OUTPUT),
        toolMessage(
          "tool-2",
          JSON.stringify({
            type: "file",
            path: otherAgentPath,
            filename: FILE_NAME,
            media_type: MIME,
          }),
          undefined,
          "other",
        ),
      ]),
    );

    expect(media.files).toHaveLength(2);
  });
});
