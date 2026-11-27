import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";

import { ChatNavSectionBody, ChatNavSectionHeader } from "./ChatNavSection";

function Harness() {
  const [open, setOpen] = useState(true);
  return (
    <>
      <ChatNavSectionHeader
        title="最近对话"
        open={open}
        onToggle={() => setOpen((value) => !value)}
      />
      <ChatNavSectionBody open={open}>
        <span>会话一</span>
      </ChatNavSectionBody>
    </>
  );
}

/** The animated wrapper that carries the open/closed state. */
function clip(): HTMLElement {
  const el = screen.getByText("会话一").closest("[data-open]");
  if (!el) throw new Error("section body not rendered");
  return el as HTMLElement;
}

describe("ChatNavSection", () => {
  it("collapses and expands its body from the header toggle", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    const header = screen.getByRole("button", { name: "最近对话" });
    expect(header).toHaveAttribute("aria-expanded", "true");
    expect(clip()).toHaveAttribute("data-open", "true");

    await user.click(header);
    expect(header).toHaveAttribute("aria-expanded", "false");
    // Rows stay mounted so scroll/menus survive, but the body is clipped.
    expect(screen.getByText("会话一")).toBeInTheDocument();
    expect(clip()).toHaveAttribute("data-open", "false");

    await user.click(header);
    expect(header).toHaveAttribute("aria-expanded", "true");
    expect(clip()).toHaveAttribute("data-open", "true");
  });
});
