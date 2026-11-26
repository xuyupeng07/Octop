import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import ChatHistoryRailToggle from "./ChatHistoryRailToggle";

describe("ChatHistoryRailToggle", () => {
  it("收起时用左右箭头按钮展开对话历史", async () => {
    const onToggle = vi.fn();
    render(<ChatHistoryRailToggle open={false} onToggle={onToggle} />);

    const button = screen.getByRole("button", { name: "展开对话历史" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button.querySelector("svg")).toBeTruthy();

    await userEvent.setup().click(button);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("展开时按钮变为收起对话历史", () => {
    render(<ChatHistoryRailToggle open onToggle={() => undefined} />);

    expect(
      screen.getByRole("button", { name: "收起对话历史" }),
    ).toHaveAttribute("aria-expanded", "true");
  });
});
