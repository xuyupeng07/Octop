import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import DocumentZoomControl from "./DocumentZoomControl";

describe("DocumentZoomControl", () => {
  it("shows the current zoom and steps by whole percentages", () => {
    const onZoomChange = vi.fn();
    render(
      <DocumentZoomControl
        zoom={0.75}
        onZoomChange={onZoomChange}
        onReset={vi.fn()}
      />,
    );

    expect(screen.getByText("75%")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "放大" }));
    expect(onZoomChange).toHaveBeenLastCalledWith(0.85);

    fireEvent.click(screen.getByRole("button", { name: "缩小" }));
    expect(onZoomChange).toHaveBeenLastCalledWith(0.65);
  });

  it("resets to 100%", () => {
    const onReset = vi.fn();
    render(
      <DocumentZoomControl
        zoom={1.4}
        onZoomChange={vi.fn()}
        onReset={onReset}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "重置缩放" }));

    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it("disables reset at 100% and clamps the step buttons", () => {
    const { rerender } = render(
      <DocumentZoomControl zoom={1} onZoomChange={vi.fn()} onReset={vi.fn()} />,
    );
    expect(screen.getByRole("button", { name: "重置缩放" })).toBeDisabled();

    rerender(
      <DocumentZoomControl
        zoom={0.5}
        minZoom={0.5}
        maxZoom={3}
        onZoomChange={vi.fn()}
        onReset={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "缩小" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "放大" })).toBeEnabled();
  });
});
