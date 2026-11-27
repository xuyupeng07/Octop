import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../config/features", () => ({
  MBTI_UI_ENABLED: false,
  AGENT_MEMORY_UI_ENABLED: false,
  UPDATE_UI_ENABLED: false,
  CLOUD_COLLAB_UI_ENABLED: false,
  MANAGED_EXPERT_UI_ENABLED: false,
}));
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
import type { Session } from "../hooks/useSessions";
import MinimalAgentSessionNav from "./MinimalAgentSessionNav";

const agent: OctopAgent = {
  agent_id: "local-expert",
  name: "本地专家",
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
};

const openSession: Session = {
  id: "live-1",
  name: "身份询问",
  threadId: "live-1",
  updatedAt: null,
  channelType: "dashboard",
  hasMessages: true,
};

function renderNav() {
  render(
    <MemoryRouter>
      <MinimalAgentSessionNav
        agents={[agent]}
        activeId="live-1"
        activeAgentId="local-expert"
        activeSessions={[openSession]}
        onSelect={() => undefined}
        onAgentSelect={() => undefined}
        onNewChat={() => undefined}
        onDeleteActive={() => undefined}
        onRenameActive={() => undefined}
        onPinActive={() => undefined}
        onFork={() => undefined}
      />
    </MemoryRouter>,
  );
}

describe("MinimalAgentSessionNav recent sync", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(octopThreadsApi, "list").mockResolvedValue([
      {
        thread_id: "old-1",
        title: "旧会话",
        last_active: 1_700_000_000,
        created_at: 1_600_000_000,
        channel_type: "dashboard",
        has_messages: true,
      } as never,
    ]);
  });

  it("shows a live open conversation in 最近对话 before it has a timestamp", async () => {
    renderNav();

    const recent = (await screen.findByText("最近对话")).closest("section")!;
    expect(within(recent).getByText("身份询问")).toBeInTheDocument();
    expect(within(recent).getByText("刚刚")).toBeInTheDocument();
  });
});
