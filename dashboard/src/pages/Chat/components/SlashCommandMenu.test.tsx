import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Activity, Archive } from "lucide-react";
import SlashCommandMenu, { type SlashPickerRow } from "./SlashCommandMenu";

const rows: SlashPickerRow[] = [
  {
    command: "/status",
    label: "会话状态",
    icon: Activity,
    tone: "blue",
    description: "模型与用量信息",
    keyword: "/status",
  },
  {
    command: "/compact",
    label: "压缩记忆",
    icon: Archive,
    tone: "violet",
    description: "归档当前上下文",
    keyword: "/compact",
  },
];

const groups = [{ category: "core", label: "核心命令", items: rows }];

describe("SlashCommandMenu", () => {
  it("renders section counts, descriptions, and usage badges", () => {
    render(
      <SlashCommandMenu
        groups={groups}
        flatItems={rows}
        activeIndex={0}
        variant="inline"
        onSelect={vi.fn()}
        onHover={vi.fn()}
      />,
    );

    expect(screen.getByText("核心命令")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    const status = screen.getByRole("option", { name: /会话状态/ });
    expect(within(status).getByText("模型与用量信息")).toBeInTheDocument();
    expect(within(status).getByText("/status")).toBeInTheDocument();
    expect(status).toHaveAttribute("aria-selected", "true");
  });

  it("keeps inline rows text-only and picks on mousedown", () => {
    const onSelect = vi.fn();
    render(
      <SlashCommandMenu
        groups={null}
        flatItems={rows}
        activeIndex={-1}
        variant="inline"
        onSelect={onSelect}
        onHover={vi.fn()}
      />,
    );

    const row = screen.getByRole("option", { name: /压缩记忆/ });
    expect(row.querySelector("svg")).toBeNull();
    fireEvent.mouseDown(row);
    expect(onSelect).toHaveBeenCalledWith("/compact");
  });

  it("keeps the leading icon and picks on click in the popover", () => {
    const onSelect = vi.fn();
    render(
      <SlashCommandMenu
        groups={groups}
        flatItems={rows}
        activeIndex={-1}
        variant="popover"
        onSelect={onSelect}
        onHover={vi.fn()}
      />,
    );

    const row = screen.getByRole("option", { name: /会话状态/ });
    expect(row.querySelector("svg")).not.toBeNull();
    fireEvent.click(row);
    expect(onSelect).toHaveBeenCalledWith("/status");
  });

  it("disables every row while a reply is streaming", () => {
    render(
      <SlashCommandMenu
        groups={groups}
        flatItems={rows}
        activeIndex={0}
        disabled
        variant="inline"
        onSelect={vi.fn()}
        onHover={vi.fn()}
      />,
    );

    for (const option of screen.getAllByRole("option")) {
      expect(option).toBeDisabled();
    }
  });
});
