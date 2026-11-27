import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App } from "antd";

const TREE_COLLAPSED_KEY = "octop:workspace-drawer-tree-collapsed";

vi.mock("../../../../api/request", () => ({
  request: vi.fn(async () => []),
  requestBlob: vi.fn(),
  requestUpload: vi.fn(),
}));

vi.mock("../../../../api/modules/workspace", () => ({
  workspaceApi: {
    deleteWorkspaceFile: vi.fn(),
    mkdirWorkspaceDir: vi.fn(),
    createWorkspaceFile: vi.fn(),
    moveWorkspaceFile: vi.fn(),
    downloadWorkspaceArchive: vi.fn(),
    importWorkspaceArchive: vi.fn(),
  },
}));

vi.mock("../../../../context/AgentContext", () => ({
  useAgent: () => ({
    agents: [{ agent_id: "agent-1", name: "Demo", state: "running" }],
  }),
}));

vi.mock("../../../../hooks/useIsMobile", () => ({
  useIsMobile: () => false,
}));

vi.mock("../../../../hooks/useServerTimezone", () => ({
  useServerTimezone: () => "UTC",
}));

vi.mock("./FileViewer", () => ({
  default: () => <div data-testid="file-viewer" />,
}));

import WorkspaceDrawer from "./WorkspaceDrawer";

function renderEmbedded() {
  return render(
    <App>
      <WorkspaceDrawer
        agentId="agent-1"
        open
        onClose={() => undefined}
        embedded
      />
    </App>,
  );
}

describe("WorkspaceDrawer embedded tree", () => {
  beforeEach(() => {
    localStorage.removeItem(TREE_COLLAPSED_KEY);
  });

  it("hides the folder tree by default in the chat dock", async () => {
    renderEmbedded();

    await waitFor(() => {
      const toggle = screen.getByRole("button", { name: "显示目录树" });
      expect(toggle).toBeInTheDocument();
      // Same folder-tree glyph as the knowledge-base file navigation toggle.
      expect(toggle.querySelector("svg.lucide-folder-tree")).toBeTruthy();
    });
    expect(screen.queryByRole("tree")).not.toBeInTheDocument();
  });

  it("keeps the folder tree visible when the user last expanded it", async () => {
    localStorage.setItem(TREE_COLLAPSED_KEY, "0");
    renderEmbedded();

    await waitFor(() => {
      expect(screen.getByRole("tree")).toBeInTheDocument();
    });
    expect(
      screen.getAllByRole("button", { name: "收起目录树" }).length,
    ).toBeGreaterThan(0);
  });

  it("keeps the tree toggle in the toolbar while expanded and toggles from there", async () => {
    localStorage.setItem(TREE_COLLAPSED_KEY, "0");
    renderEmbedded();

    await waitFor(() => {
      expect(screen.getByRole("tree")).toBeInTheDocument();
    });
    // The rail-edge collapse control shares the label; the toolbar toggle is
    // the pressed one and must stay visible with the folder-tree glyph.
    const toolbarToggle = screen
      .getAllByRole("button", { name: "收起目录树" })
      .find((button) => button.getAttribute("aria-pressed") === "true");
    expect(toolbarToggle).toBeTruthy();
    expect(toolbarToggle?.querySelector("svg.lucide-folder-tree")).toBeTruthy();

    fireEvent.click(toolbarToggle!);
    await waitFor(() => {
      expect(screen.queryByRole("tree")).not.toBeInTheDocument();
    });
    const reopened = screen.getByRole("button", { name: "显示目录树" });
    expect(reopened.getAttribute("aria-pressed")).toBe("false");
    expect(reopened.querySelector("svg.lucide-folder-tree")).toBeTruthy();
  });
});
