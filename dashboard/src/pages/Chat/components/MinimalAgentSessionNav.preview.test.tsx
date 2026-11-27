import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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
import MinimalAgentSessionNav from "./MinimalAgentSessionNav";
import { MINIMAL_AGENT_SESSION_PREVIEW } from "./MinimalAgentSessionNav";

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

function threadRow(index: number) {
  return {
    thread_id: `t${index}`,
    title: `会话 ${index}`,
    last_active: 1_700_000_000 - index,
    created_at: 1_600_000_000,
    channel_type: "dashboard",
    has_messages: true,
  };
}

const rows = Array.from({ length: 25 }, (_, i) => threadRow(i + 1));

function renderNav() {
  render(
    <MemoryRouter>
      <MinimalAgentSessionNav
        agents={[agent]}
        activeId={null}
        activeAgentId="local-expert"
        activeSessions={[]}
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

describe("MinimalAgentSessionNav conversation paging", () => {
  beforeEach(() => {
    // Some jsdom setups do not expose localStorage; clearing is best-effort.
    window.localStorage?.clear();
    vi.spyOn(octopThreadsApi, "list").mockImplementation(
      async (_agentId: string, limit = MINIMAL_AGENT_SESSION_PREVIEW) =>
        rows.slice(0, limit) as never,
    );
  });

  it("previews ten conversations, pages with 查看更多, and collapses again", async () => {
    const user = userEvent.setup();
    renderNav();

    await screen.findAllByText("会话 1");
    // Expert folders start collapsed; open this one before reading its rows.
    await user.click(screen.getByRole("button", { name: "nav.expandSidebar" }));
    // The panel also lists the newest conversations under 最近对话, so assert
    // on names only the expert's own folder can add.
    expect(screen.getByText("会话 10")).toBeInTheDocument();
    expect(screen.queryByText("会话 11")).not.toBeInTheDocument();

    // The 最近对话 footer reads "查看更多 (N)"; the folder's is the plain one.
    await user.click(screen.getByRole("button", { name: "查看更多" }));
    expect(await screen.findByText("会话 20")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "收起" }));
    await waitFor(() =>
      expect(screen.queryByText("会话 11")).not.toBeInTheDocument(),
    );
  });

  it("collapses every expert folder from the 专家分组 header action", async () => {
    const user = userEvent.setup();
    renderNav();

    await screen.findAllByText("会话 1");
    await user.click(screen.getByRole("button", { name: "nav.expandSidebar" }));
    // 会话 10 lives only in the expert folder; 最近对话 previews 8 rows.
    expect(screen.getByText("会话 10")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "折叠所有分组" }));
    expect(screen.queryByText("会话 10")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "展开所有分组" }),
    ).toBeInTheDocument();

    // Collapsing the section first must not swallow the expand-all action:
    // expanding every folder also reopens the section body.
    await user.click(screen.getByRole("button", { name: "专家分组" }));
    expect(screen.getByRole("button", { name: "专家分组" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );

    await user.click(screen.getByRole("button", { name: "展开所有分组" }));
    expect(screen.getByRole("button", { name: "专家分组" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(await screen.findByText("会话 10")).toBeInTheDocument();
  });
});
