import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../hooks/useCurrentUser", () => ({ useCurrentUser: () => null }));
vi.mock("./WelcomeQuickCards", () => ({
  default: () => null,
  WelcomeQuickCardProbe: () => null,
}));

import WelcomeScreen from "./WelcomeScreen";
import type { ChatAgentOption } from "./ExpertPickerPopover";

const agents: ChatAgentOption[] = [
  { agent_id: "a1", name: "杨振天", color: "#e70013" },
  { agent_id: "a2", name: "左宾", color: "#f59e0b" },
  { agent_id: "a3", name: "运维工程师 Ops", color: "#10b981" },
];

function renderWelcome(
  overrides: Partial<React.ComponentProps<typeof WelcomeScreen>> = {},
) {
  render(
    <MemoryRouter>
      <WelcomeScreen
        agentName="杨振天"
        quickCards={[]}
        onPromptClick={() => undefined}
        switchableAgents={agents}
        activeAgentId="a1"
        onSwitchAgent={() => undefined}
        {...overrides}
      />
    </MemoryRouter>,
  );
}

describe("WelcomeScreen expert switcher", () => {
  it("opens the expert list from the @name chip and switches expert", async () => {
    const user = userEvent.setup();
    const onSwitchAgent = vi.fn();
    renderWelcome({ onSwitchAgent });

    await user.click(screen.getByRole("button", { name: "切换专家" }));
    expect(await screen.findByText("左宾")).toBeInTheDocument();

    await user.click(screen.getByText("左宾"));
    expect(onSwitchAgent).toHaveBeenCalledWith("a2");
  });

  it("keeps the chip static when there is nowhere to switch", () => {
    renderWelcome({ switchableAgents: [] });
    expect(
      screen.queryByRole("button", { name: "切换专家" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("@杨振天")).toBeInTheDocument();
  });
});
