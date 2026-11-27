import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../Experts/components/EditAgentDrawer", () => ({
  default: () => null,
}));
vi.mock("../../Experts/components/TeamDrawer", () => ({
  default: () => null,
}));
vi.mock("../../Experts/components/CreateFromExpertDrawer", () => ({
  default: () => null,
}));
vi.mock("../../Settings/AdvancedSettings/BridgeSettings", () => ({
  default: () => null,
}));

import type { OctopAgent } from "../../../context/AgentContext";
import { octopThreadsApi } from "../../../api/modules/octopThreads";
import SessionList from "./SessionList";

function agent(
  partial: Pick<OctopAgent, "agent_id" | "name"> & Partial<OctopAgent>,
): OctopAgent {
  return {
    description: null,
    persona_mbti: null,
    default_model: null,
    system_prompt: null,
    template_name: null,
    state: "running",
    last_error: null,
    icon: null,
    icon_name: null,
    icon_url: null,
    color: null,
    config: {},
    ...partial,
  } as OctopAgent;
}

function renderList(
  agents: OctopAgent[],
  handlers: {
    onOpenProfile?: (agentId: string) => void;
    onAgentSelect?: (agentId: string) => void;
  } = {},
) {
  render(
    <MemoryRouter>
      <SessionList
        agents={agents}
        sessions={[]}
        activeId={null}
        activeAgentId="local-expert"
        hasMore={false}
        loadingMore={false}
        onLoadMore={() => undefined}
        onFetchAllSessions={() => undefined}
        onSelect={() => undefined}
        onAgentSelect={handlers.onAgentSelect ?? (() => undefined)}
        onNewChat={() => undefined}
        onOpenProfile={handlers.onOpenProfile}
        onDelete={() => undefined}
        onRename={() => undefined}
        onPin={() => undefined}
        onFork={() => undefined}
      />
    </MemoryRouter>,
  );
}

const experts = [
  agent({ agent_id: "local-expert", name: "本地专家" }),
  agent({ agent_id: "idle-expert", name: "闲置专家" }),
];

/**
 * The selected expert's avatar used to swallow the click (the card itself is
 * not clickable), so “view details” felt dead. The avatar is now its own
 * affordance and must not switch the open chat.
 */
describe("SessionList expert avatars", () => {
  beforeEach(() => {
    // Some jsdom setups do not expose localStorage; clearing is best-effort.
    window.localStorage?.clear();
    vi.spyOn(octopThreadsApi, "list").mockResolvedValue([]);
  });

  it("opens the profile from the selected expert's avatar", async () => {
    const user = userEvent.setup();
    const onOpenProfile = vi.fn();
    const onAgentSelect = vi.fn();
    renderList(experts, { onOpenProfile, onAgentSelect });

    const avatars = screen.getAllByRole("button", {
      name: "chat.agentProfile.open",
    });
    await user.click(avatars[0]);

    expect(onOpenProfile).toHaveBeenCalledWith("local-expert");
    expect(onAgentSelect).not.toHaveBeenCalled();
  });

  it("opens another expert's profile without switching the chat", async () => {
    const user = userEvent.setup();
    const onOpenProfile = vi.fn();
    const onAgentSelect = vi.fn();
    renderList(experts, { onOpenProfile, onAgentSelect });

    const avatars = screen.getAllByRole("button", {
      name: "chat.agentProfile.open",
    });
    await user.click(avatars[1]);

    expect(onOpenProfile).toHaveBeenCalledWith("idle-expert");
    expect(onAgentSelect).not.toHaveBeenCalled();
  });

  it("toggles the expert's folder from the rest of the row", async () => {
    const user = userEvent.setup();
    const onOpenProfile = vi.fn();
    const onAgentSelect = vi.fn();
    renderList(experts, { onOpenProfile, onAgentSelect });

    const toggles = screen.getAllByRole("button", {
      name: /nav\.(expand|collapse)Sidebar/,
    });
    expect(toggles[1]).toHaveAttribute("aria-expanded", "false");

    // Clicking the row toggles the folder without hijacking the open chat.
    await user.click(screen.getByText("闲置专家"));
    expect(toggles[1]).toHaveAttribute("aria-expanded", "true");
    expect(onAgentSelect).not.toHaveBeenCalled();
    expect(onOpenProfile).not.toHaveBeenCalled();
  });

  it("opens the read-only profile for share-only viewers too", async () => {
    const user = userEvent.setup();
    const onOpenProfile = vi.fn();
    renderList(
      [
        ...experts,
        agent({
          agent_id: "shared-expert",
          name: "共享专家",
          is_shared: true,
          is_owner: false,
        }),
      ],
      { onOpenProfile },
    );

    const avatars = screen.getAllByRole("button", {
      name: "chat.agentProfile.open",
    });
    expect(avatars).toHaveLength(3);

    await user.click(avatars[2]);
    expect(onOpenProfile).toHaveBeenCalledWith("shared-expert");
  });
});
