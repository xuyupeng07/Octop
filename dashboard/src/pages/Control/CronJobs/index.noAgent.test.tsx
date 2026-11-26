import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const navigate = vi.fn();

vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return { ...actual, useNavigate: () => navigate };
});

vi.mock("../../../context/AgentContext", () => ({ useAgent: vi.fn() }));

vi.mock("../../../layouts/PageShell", () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("./components", () => ({
  createColumns: () => [],
  CronJobCard: () => null,
  ExecuteNowModal: () => null,
  JobDrawer: () => null,
  JobDetailDrawer: () => null,
  useCronJobs: () => ({
    jobs: [],
    loading: false,
    listRefreshing: false,
    listStale: false,
    cronTimezone: "Asia/Shanghai",
    createJob: vi.fn(),
    updateJob: vi.fn(),
    deleteJob: vi.fn(),
    toggleEnabled: vi.fn(),
    executeNow: vi.fn(),
    jobToFormValues: vi.fn(),
    refetchJobs: vi.fn(),
  }),
}));

vi.mock("./useTaskExamples", () => ({ useTaskExamples: () => [] }));

import { useAgent } from "../../../context/AgentContext";
import CronJobsPage from "./index";

function mockAgents(agents: unknown[]) {
  vi.mocked(useAgent).mockReturnValue({
    agents,
    activeAgentId: null,
    activeAgent: null,
  } as never);
}

function renderPage() {
  render(
    <MemoryRouter>
      <CronJobsPage />
    </MemoryRouter>,
  );
}

/**
 * Automation has no scope without an expert. Both cases keep the PinYu brand
 * mark, but a user who owns no expert is pointed at creating one instead of at
 * a switcher that has nothing to pick.
 */
describe("CronJobsPage with no task scope", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("invites creating a first expert when the user owns none", () => {
    mockAgents([]);
    renderPage();

    expect(document.querySelector('img[src="/logo_mark.svg"]')).not.toBeNull();
    expect(screen.getByText("cronJobs.noExpertTitle")).toBeInTheDocument();
    expect(screen.getByText("cronJobs.noExpertDesc")).toBeInTheDocument();
    expect(screen.queryByText("cronJobs.noAgentSelected")).toBeNull();
  });

  it("navigates to the experts page from the create-expert action", () => {
    mockAgents([]);
    renderPage();

    fireEvent.click(
      screen.getByRole("button", { name: "cronJobs.createExpert" }),
    );

    expect(navigate).toHaveBeenCalledWith("/experts");
  });

  it("keeps the pick-an-expert copy when the user already owns experts", () => {
    mockAgents([{ agent_id: "agent-1", is_owner: true }]);
    renderPage();

    expect(document.querySelector('img[src="/logo_mark.svg"]')).not.toBeNull();
    expect(screen.getByText("cronJobs.pickAgentTitle")).toBeInTheDocument();
    expect(screen.getByText("cronJobs.noAgentSelected")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "cronJobs.createExpert" }),
    ).toBeNull();
  });
});
