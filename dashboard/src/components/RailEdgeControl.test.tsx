import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import RailEdgeControl from "./RailEdgeControl";
import styles from "./RailEdgeControl.module.less";

describe("RailEdgeControl", () => {
  it("points left while expanded and reveals on the edge", () => {
    render(
      <RailEdgeControl
        expanded
        onToggle={() => undefined}
        label="收起导航栏"
      />,
    );

    const button = screen.getByRole("button", { name: "收起导航栏" });
    expect(button).toHaveAttribute("aria-expanded", "true");
    const icon = button.querySelector("svg");
    expect(icon?.getAttribute("class")).toContain("chevron-left");
    expect(icon).not.toHaveClass(styles.chevronFlipped);
    expect(button.closest(`.${styles.edge}`)).toHaveClass(styles.edgeEnd);
  });

  it("mirrors the chevron for a right-docked panel", () => {
    const { rerender } = render(
      <RailEdgeControl
        expanded
        side="start"
        chevron="right"
        onToggle={() => undefined}
        label="收起侧栏"
      />,
    );
    const expandedIcon = screen
      .getByRole("button", { name: "收起侧栏" })
      .querySelector("svg");
    // One icon rotated 180° — the flip itself is animated by CSS.
    expect(expandedIcon?.getAttribute("class")).toContain("chevron-left");
    expect(expandedIcon).toHaveClass(styles.chevronFlipped);

    rerender(
      <RailEdgeControl
        expanded={false}
        side="start"
        chevron="right"
        onToggle={() => undefined}
        label="展开侧栏"
      />,
    );
    const collapsedIcon = screen
      .getByRole("button", { name: "展开侧栏" })
      .querySelector("svg");
    expect(collapsedIcon?.getAttribute("class")).toContain("chevron-left");
    expect(collapsedIcon).not.toHaveClass(styles.chevronFlipped);
  });

  it("puts the resize grip on the whole divider", () => {
    const onResizeStart = vi.fn();
    render(
      <RailEdgeControl
        expanded
        onToggle={() => undefined}
        onResizeStart={onResizeStart}
        resizeLabel="调整侧栏宽度"
      />,
    );

    const grip = screen.getByRole("separator", { name: "调整侧栏宽度" });
    expect(grip).toHaveClass(styles.resizeGrip);
    fireEvent.pointerDown(grip, { button: 0, pointerId: 1, clientX: 20 });
    expect(onResizeStart).toHaveBeenCalledTimes(1);
  });
});
