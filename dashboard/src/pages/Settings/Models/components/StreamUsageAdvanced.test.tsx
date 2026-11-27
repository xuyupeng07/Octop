import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Form } from "antd";
import { describe, expect, it } from "vitest";
import { StreamUsageAdvanced } from "./StreamUsageAdvanced";

function renderFold() {
  return render(
    <Form initialValues={{ stream_usage: true }}>
      <StreamUsageAdvanced />
    </Form>,
  );
}

describe("StreamUsageAdvanced", () => {
  it("stays collapsed by default and keeps the form field mounted", async () => {
    const user = userEvent.setup();
    renderFold();

    expect(
      screen.getByRole("button", { name: "models.compatibility" }),
    ).toBeInTheDocument();
    const content = screen.getByText("models.streamUsage");
    const fold = content.closest("[data-open]");
    expect(fold).toHaveAttribute("data-open", "false");
    expect(fold).toHaveAttribute("aria-hidden", "true");

    await user.click(
      screen.getByRole("button", { name: "models.compatibility" }),
    );
    expect(fold).toHaveAttribute("data-open", "true");
    expect(fold).not.toHaveAttribute("aria-hidden");
    expect(screen.getByText("models.streamUsage")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "models.hideCompatibility" }),
    ).toBeInTheDocument();
  });
});
