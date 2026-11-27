import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Markdown from "./index";

const mocks = vi.hoisted(() => ({
  captureBlockAsPng: vi.fn(),
  copyPngToClipboard: vi.fn(),
  copyText: vi.fn(),
  saveBlobAsFile: vi.fn(),
  messageSuccess: vi.fn(),
  messageError: vi.fn(),
}));

vi.mock("../../utils/elementImage", () => ({
  captureBlockAsPng: mocks.captureBlockAsPng,
  copyPngToClipboard: mocks.copyPngToClipboard,
}));

vi.mock("../../utils/copyText", () => ({
  copyText: mocks.copyText,
}));

vi.mock("../../utils/saveBlobAsFile", () => ({
  saveBlobAsFile: mocks.saveBlobAsFile,
}));

vi.mock("./syntaxHighlight", () => ({
  HighlightedCode: () => null,
}));

vi.mock("../../utils/antdMessage", () => ({
  message: { success: mocks.messageSuccess, error: mocks.messageError },
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const tableMarkdown = ["| Name | Note |", "| --- | --- |", "| A, B | x |"].join(
  "\n",
);

describe("workspace artifact links", () => {
  it("opens a model-authored workspace file link in the chat dock", () => {
    const onOpenArtifact = vi.fn();
    render(
      <Markdown
        content="[访前简报.html](outbound/访前简报.html)"
        agentId="9G7MCD"
        onOpenArtifact={onOpenArtifact}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /访前简报\.html/ }));
    expect(onOpenArtifact).toHaveBeenCalledWith(
      expect.objectContaining({
        agentId: "9G7MCD",
        relPath: "outbound/访前简报.html",
        filename: "访前简报.html",
      }),
    );
  });

  it("leaves external links as normal anchors", () => {
    render(<Markdown content="[docs](https://example.com/a)" agentId="main" />);
    expect(screen.getByRole("link", { name: "docs" })).toHaveAttribute(
      "href",
      "https://example.com/a",
    );
  });
});

describe("Markdown table export toolbar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.copyText.mockResolvedValue(true);
    mocks.saveBlobAsFile.mockResolvedValue(undefined);
  });

  it("copies the original Markdown table source", async () => {
    render(<Markdown content={tableMarkdown} />);

    await userEvent.click(
      screen.getByRole("button", { name: "markdown.copySource" }),
    );

    expect(mocks.copyText).toHaveBeenCalledWith(tableMarkdown);
  });

  it("downloads the table as CSV", async () => {
    render(<Markdown content={tableMarkdown} />);

    await userEvent.click(
      screen.getByRole("button", { name: "markdown.downloadCsv" }),
    );

    await waitFor(() => {
      expect(mocks.saveBlobAsFile).toHaveBeenCalledTimes(1);
    });
    const [blob, filename] = mocks.saveBlobAsFile.mock.calls[0] as [
      Blob,
      string,
    ];
    expect(filename).toBe("octop-table.csv");
    expect(blob.type).toBe("text/csv;charset=utf-8");
  });

  it("copies the table screenshot to the clipboard", async () => {
    mocks.captureBlockAsPng.mockResolvedValue(
      new Blob(["png"], { type: "image/png" }),
    );
    mocks.copyPngToClipboard.mockResolvedValue(true);
    render(<Markdown content={tableMarkdown} />);

    await userEvent.click(
      screen.getByRole("button", { name: "markdown.copyImage" }),
    );

    await waitFor(() => {
      expect(mocks.copyPngToClipboard).toHaveBeenCalledTimes(1);
    });
    expect(mocks.captureBlockAsPng).toHaveBeenCalledWith(
      screen.getByRole("table"),
      { backgroundColor: undefined },
    );
    expect(mocks.messageSuccess).toHaveBeenCalledWith("markdown.imageCopied");
  });

  it("reports browsers that cannot copy images", async () => {
    mocks.captureBlockAsPng.mockResolvedValue(
      new Blob(["png"], { type: "image/png" }),
    );
    mocks.copyPngToClipboard.mockResolvedValue(false);
    render(<Markdown content={tableMarkdown} />);

    await userEvent.click(
      screen.getByRole("button", { name: "markdown.copyImage" }),
    );

    await waitFor(() => {
      expect(mocks.messageError).toHaveBeenCalledWith(
        "markdown.imageCopyFailed",
      );
    });
  });
});

describe("Markdown code block toolbar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.copyText.mockResolvedValue(true);
  });

  it("offers source and screenshot copy for fenced code", async () => {
    render(<Markdown content={"```ts\nconst x = 1;\n```"} />);

    expect(
      screen.getByRole("button", { name: "markdown.copyImage" }),
    ).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: "markdown.copySource" }),
    );

    expect(mocks.copyText).toHaveBeenCalledWith("const x = 1;");
  });
});
