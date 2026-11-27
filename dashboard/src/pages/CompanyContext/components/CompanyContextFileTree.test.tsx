import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../../hooks/useIsMobile", () => ({
  useIsMobile: () => false,
}));

import CompanyContextFileTree from "./CompanyContextFileTree";

const files = [
  {
    key: "company-profile.md",
    filename: "company-profile.md",
    label: "企业画像",
    content: "# 企业画像",
    updated_at: null,
    is_tab: true,
  },
  {
    key: "loose-note.md",
    filename: "loose-note.md",
    label: "loose-note.md",
    content: "没有一级标题",
    updated_at: null,
    is_tab: false,
  },
];

describe("CompanyContextFileTree", () => {
  it("lists every context file plus settings and selects by key", () => {
    const onSelect = vi.fn();
    const onRefresh = vi.fn();
    render(
      <CompanyContextFileTree
        files={files}
        activeKey="company-profile.md"
        settingsKey="settings"
        settingsLabel="设置"
        onSelect={onSelect}
        onRefresh={onRefresh}
      />,
    );

    expect(screen.getByText("企业上下文")).toBeInTheDocument();
    expect(screen.getByText("企业画像")).toBeInTheDocument();
    expect(screen.getByText("loose-note.md")).toBeInTheDocument();
    expect(screen.getByText("设置")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();

    fireEvent.click(screen.getByText("loose-note.md"));
    expect(onSelect).toHaveBeenCalledWith("loose-note.md");

    fireEvent.click(screen.getByText("设置"));
    expect(onSelect).toHaveBeenCalledWith("settings");
  });
});
