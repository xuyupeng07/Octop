import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

vi.mock("../hooks/useCurrentUser", () => ({
  useCurrentUser: () => ({
    id: 1,
    username: "admin",
    role: "user",
    permissions: [
      "experts",
      "skill_packages",
      "connector_enabled",
      "knowledge_bases",
      "tasks",
      "browser",
      "terminal",
    ],
  }),
}));
vi.mock("../hooks/useIsMobile", () => ({ useIsMobile: () => false }));

import ResourceHub from "./ResourceHub";

function Location() {
  return <div data-testid="location">{useLocation().pathname}</div>;
}

function renderHub() {
  render(
    <MemoryRouter initialEntries={["/workbench"]}>
      <Routes>
        <Route
          path="*"
          element={
            <>
              <ResourceHub tab="workbench">
                <div>workbench-content</div>
              </ResourceHub>
              <Location />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe("ResourceHub 浏览器与终端 tab", () => {
  it("lists it after the resource sections and renders the page", () => {
    renderHub();

    const labels = screen.getAllByRole("tab").map((tab) => tab.textContent);
    expect(labels).toEqual([
      "nav.experts",
      "nav.skillPackages",
      "nav.knowledgeBases",
      "nav.tasks",
      "nav.connectors",
      "nav.browserTerminal",
    ]);
    expect(screen.getByText("workbench-content")).toBeInTheDocument();
  });

  it("navigates between hub sections", async () => {
    const user = userEvent.setup();
    renderHub();

    await user.click(screen.getByRole("tab", { name: "nav.knowledgeBases" }));
    expect(screen.getByTestId("location")).toHaveTextContent(
      "/knowledge-bases",
    );
  });

  it("opens 自动化 from its hub tab", async () => {
    const user = userEvent.setup();
    renderHub();

    await user.click(screen.getByRole("tab", { name: "nav.tasks" }));
    expect(screen.getByTestId("location")).toHaveTextContent("/tasks");
  });
});
