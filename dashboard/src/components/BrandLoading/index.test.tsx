import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import BrandLoading from "./index";

describe("BrandLoading", () => {
  it("renders the brand lockup, status and progress rail", () => {
    render(<BrandLoading label="正在加载会话" viewport />);

    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.getByAltText("品誉 AI 专家团")).toBeInTheDocument();
    expect(screen.getByText("正在加载会话")).toBeInTheDocument();
  });

  it("uses the shared loading label without a caller-provided one", () => {
    render(<BrandLoading />);
    expect(screen.getByRole("status")).toBeInTheDocument();
  });
});
