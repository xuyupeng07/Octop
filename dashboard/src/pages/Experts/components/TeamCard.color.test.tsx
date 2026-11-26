import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../Agent/Workspace/components/WorkspaceDrawer", () => ({
  default: () => null,
}));
vi.mock("./ChannelCatalogDrawer", () => ({ default: () => null }));
vi.mock("./MemoryCatalogDrawer", () => ({ default: () => null }));

import type { OctopAgent } from "../../../context/AgentContext";
import { TeamCard } from "./TeamCard";

function team(partial: Partial<OctopAgent>): OctopAgent {
  return {
    agent_id: "team-1",
    name: "品誉首席专家团",
    description: null,
    state: "running",
    last_error: null,
    icon: null,
    icon_name: "users",
    icon_url: null,
    color: null,
    config: {},
    member_ids: [],
    ...partial,
  } as OctopAgent;
}

function renderCard(agent: OctopAgent) {
  return render(
    <MemoryRouter>
      <TeamCard
        agent={agent}
        experts={[]}
        onEdit={() => undefined}
        onDeleted={() => undefined}
        onStateChange={() => undefined}
      />
    </MemoryRouter>,
  );
}

describe("TeamCard color", () => {
  it("uses the configured team color as the card accent", () => {
    const { container } = renderCard(team({ color: "#10B981" }));
    const card = container.querySelector<HTMLElement>(
      '[style*="--agent-accent"]',
    );
    expect(card?.style.getPropertyValue("--agent-accent")).toBe("#10B981");
  });

  it("falls back to the original blue-purple accent", () => {
    const { container } = renderCard(team({ color: null }));
    const card = container.querySelector<HTMLElement>(
      '[style*="--agent-accent"]',
    );
    expect(card?.style.getPropertyValue("--agent-accent")).toBe("#6366f1");
  });
});
