import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";

import SmoothCollapse from "./index";

function Harness({ unmountOnClose = false }: { unmountOnClose?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen((value) => !value)}>
        toggle
      </button>
      <SmoothCollapse open={open} duration={20} unmountOnClose={unmountOnClose}>
        <span>collapsible body</span>
      </SmoothCollapse>
    </>
  );
}

describe("SmoothCollapse", () => {
  it("keeps stateful content mounted and hides it from AT while closed", () => {
    render(<Harness />);
    const body = screen.getByText("collapsible body");
    const root = body.closest("[data-open]");

    expect(root).toHaveAttribute("data-open", "false");
    expect(root).toHaveAttribute("aria-hidden", "true");
    expect(root).toHaveAttribute("inert");

    fireEvent.click(screen.getByRole("button", { name: "toggle" }));
    expect(root).toHaveAttribute("data-open", "true");
    expect(root).not.toHaveAttribute("aria-hidden");
    expect(root).not.toHaveAttribute("inert");

    fireEvent.click(screen.getByRole("button", { name: "toggle" }));
    expect(root).toHaveAttribute("data-open", "false");
    // Default: the body stays mounted so form values / scroll survive.
    expect(screen.getByText("collapsible body")).toBeInTheDocument();
  });

  it("drops read-only content after the exit transition when asked", async () => {
    render(<Harness unmountOnClose />);
    expect(screen.queryByText("collapsible body")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "toggle" }));
    expect(screen.getByText("collapsible body")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "toggle" }));
    expect(screen.getByText("collapsible body")).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText("collapsible body")).not.toBeInTheDocument();
    });
  });
});
