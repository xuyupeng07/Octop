import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../context/AgentContext", () => ({
  useAgent: () => ({ activeAgentId: "agent-1" }),
}));

vi.mock("../../layouts/PageShell", () => ({
  default: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock("../../hooks/usePageActivation", () => ({
  usePageActivation: () => undefined,
}));

vi.mock("../../hooks/useServerTimezone", () => ({
  useServerTimezone: () => "Asia/Shanghai",
}));

vi.mock("../Agent/Workspace/components/FileViewer", () => ({
  default: ({ path }: { path: string }) => <div>viewer:{path}</div>,
}));

vi.mock("./components/CompanyContextAiPanel", () => ({
  default: () => null,
}));

vi.mock("../../api/modules/companyContext", () => ({
  companyContextApi: {
    get: vi.fn(),
    sync: vi.fn(),
    save: vi.fn(),
    remove: vi.fn(),
    saveSettings: vi.fn(),
  },
}));

import { companyContextApi } from "../../api/modules/companyContext";
import CompanyContextPage from "./index";

const files = [
  {
    key: "company-profile.md",
    filename: "company-profile.md",
    label: "企业画像",
    content: "# 企业画像\n\n企业名称：",
    updated_at: null,
    is_tab: true,
  },
  {
    key: "company-strategy.md",
    filename: "company-strategy.md",
    label: "企业战略",
    content: "# 企业战略\n\n战略：",
    updated_at: null,
    is_tab: true,
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(companyContextApi.get).mockResolvedValue({
    files,
    keys: files.map((file) => file.key),
    enabled: true,
  });
  vi.mocked(companyContextApi.sync).mockResolvedValue({
    synced: true,
    agent_id: "agent-1",
  });
});

describe("CompanyContextPage", () => {
  it("keeps every document reachable from the tab strip", async () => {
    render(<CompanyContextPage />);

    expect(
      await screen.findByRole("tab", { name: "企业画像" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "企业战略" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "设置" })).toBeInTheDocument();
    expect(
      await screen.findByText("viewer:company-profile.md"),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole("tab", { name: "企业战略" }));
    expect(
      await screen.findByText("viewer:company-strategy.md"),
    ).toBeInTheDocument();
  });

  it("keeps the settings tab when the context folder is empty", async () => {
    vi.mocked(companyContextApi.get).mockResolvedValue({
      files: [],
      keys: [],
      enabled: true,
    });
    render(<CompanyContextPage />);

    expect(
      await screen.findByText(/企业上下文文件夹目前为空/),
    ).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "设置" })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "企业画像" })).toBeNull();
  });
});
