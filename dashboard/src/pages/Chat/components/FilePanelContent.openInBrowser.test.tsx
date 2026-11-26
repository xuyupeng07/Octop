import { useState, type ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { request, requestBlob } from "../../../api/request";
import { openHtmlInBrowser } from "../../../utils/downloadLink";
import FilePanelContent from "./FilePanelContent";

vi.mock("../../../api/request", () => ({
  request: vi.fn(),
  requestBlob: vi.fn(),
  probeAuthResource: vi.fn(),
}));

// The panel publishes its toolbar from a layout effect keyed on ``t``, so the
// mock must return a stable translator (the global setup one does not).
vi.mock("react-i18next", () => {
  const t = (key: string, fallback?: string) => fallback ?? key;
  return {
    useTranslation: () => ({ t, i18n: { language: "zh" } }),
    Trans: ({ children }: { children?: ReactNode }) => children,
  };
});

vi.mock("../../../utils/downloadLink", () => ({
  openHtmlInBrowser: vi.fn(),
}));

vi.mock("../../Agent/Workspace/components/FileViewer", () => ({
  default: () => <div data-testid="file-viewer" />,
}));

/** Dock panels hand their toolbar up through ``onActionsChange``. */
function Harness({ filePath }: { filePath: string }) {
  const [actions, setActions] = useState<ReactNode>(null);
  return (
    <>
      <FilePanelContent
        agentId="agent-1"
        filePath={filePath}
        onActionsChange={setActions}
      />
      <div data-testid="toolbar">{actions}</div>
    </>
  );
}

afterEach(() => {
  vi.mocked(request).mockReset();
  vi.mocked(requestBlob).mockReset();
  vi.mocked(openHtmlInBrowser).mockReset();
});

describe("FilePanelContent open in browser", () => {
  it("opens an html file in a browser tab", async () => {
    vi.mocked(request).mockResolvedValue({ content: "<h1>ok</h1>" });
    vi.mocked(requestBlob).mockResolvedValue(
      new Blob(["<h1>ok</h1>"], { type: "text/html" }),
    );

    render(<Harness filePath="output/评分/方案2-诊断-v1.html" />);

    const button = await screen.findByRole("button", {
      name: "在浏览器中打开",
    });
    await userEvent.click(button);

    expect(requestBlob).toHaveBeenCalledWith(
      "/agents/agent-1/workspace/download?path=output%2F%E8%AF%84%E5%88%86%2F%E6%96%B9%E6%A1%882-%E8%AF%8A%E6%96%AD-v1.html",
    );
    expect(openHtmlInBrowser).toHaveBeenCalledTimes(1);
  });

  it("keeps the button off non-html files", async () => {
    vi.mocked(request).mockResolvedValue({ content: "# title" });

    render(<Harness filePath="notes.md" />);

    await screen.findByTestId("file-viewer");
    expect(screen.queryByRole("button", { name: "在浏览器中打开" })).toBeNull();
  });
});
