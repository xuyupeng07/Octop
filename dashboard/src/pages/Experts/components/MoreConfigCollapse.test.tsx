import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

import MoreConfigCollapse from "./MoreConfigCollapse";

describe("MoreConfigCollapse", () => {
  it("keeps extra settings collapsed until opened", () => {
    render(
      <MoreConfigCollapse>
        <span>experts.defaultModeLabel</span>
      </MoreConfigCollapse>,
    );

    const toggle = screen.getByRole("button", { name: "experts.moreConfig" });
    const content = screen.getByText("experts.defaultModeLabel");
    const fold = content.closest("[data-open]");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(fold).toHaveAttribute("data-open", "false");
    expect(fold).toHaveAttribute("aria-hidden", "true");
    expect(toggle.querySelector("svg")).not.toBeNull();

    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(fold).toHaveAttribute("data-open", "true");
    expect(fold).not.toHaveAttribute("aria-hidden");
    expect(content).toBeVisible();
  });
});
