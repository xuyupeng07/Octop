import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../config/features", () => ({
  MBTI_UI_ENABLED: false,
  AGENT_MEMORY_UI_ENABLED: false,
  UPDATE_UI_ENABLED: false,
  CLOUD_COLLAB_UI_ENABLED: true,
  MANAGED_EXPERT_UI_ENABLED: true,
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
import SessionList from "./SessionList";
import type { Session } from "../hooks/useSessions";

/** 2026-11-26 22:55 in Asia/Shanghai (14:55 UTC) — the server timezone in tests is UTC. */
const NOW_MS = Date.parse("2026-11-26T14:55:00Z");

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

function session(index: number, minutesAgo: number): Session {
  return {
    id: `s${index}`,
    name: `会话 ${index}`,
    threadId: `s${index}`,
    updatedAt: new Date(NOW_MS - minutesAgo * 60_000).toISOString(),
    channelType: "dashboard",
    hasMessages: true,
  };
}

const sessions = [
  session(1, 2),
  session(2, 20),
  session(3, 90),
  session(4, 1440),
  session(5, 4320),
  session(6, 5000),
  session(7, 6000),
  session(8, 7000),
];

function renderList(
  rows: Session[] = sessions,
  overrides: {
    hasMore?: boolean;
    loadingMore?: boolean;
    onLoadMore?: () => void;
  } = {},
) {
  render(
    <MemoryRouter>
      <SessionList
        agents={[agent]}
        sessions={rows}
        activeId="s1"
        activeAgentId="local-expert"
        hasMore={overrides.hasMore ?? false}
        loadingMore={overrides.loadingMore ?? false}
        onLoadMore={overrides.onLoadMore ?? (() => undefined)}
        onFetchAllSessions={() => undefined}
        onSelect={() => undefined}
        onAgentSelect={() => undefined}
        onNewChat={() => undefined}
        onDelete={() => undefined}
        onRename={() => undefined}
        onPin={() => undefined}
        onFork={() => undefined}
      />
    </MemoryRouter>,
  );
}

/** The flat 最近对话 section (the expert folders repeat the same rows). */
function recentSection(): HTMLElement {
  const section = screen.getByText("最近对话").closest("section");
  if (!section) throw new Error("recent section not rendered");
  return section;
}

/** The 专家分组 section that holds the active expert's conversation card. */
function expertGroup(): HTMLElement {
  const section = screen.getByText("专家分组").closest("section");
  if (!section) throw new Error("expert group section not rendered");
  return section;
}

describe("SessionList conversation preview", () => {
  beforeEach(() => {
    vi.spyOn(octopThreadsApi, "list").mockResolvedValue([]);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("caps an expert's conversations and can expand / collapse them", async () => {
    const user = userEvent.setup();
    renderList();
    // The rail also lists these conversations under 最近对话; assert on the
    // expert's own group.
    const group = within(expertGroup());

    // Expert folders start collapsed.
    expect(group.queryByText("会话 1")).not.toBeInTheDocument();
    await user.click(group.getByRole("button", { name: "nav.expandSidebar" }));

    // Five preview rows; the last three stay behind "查看更多 (3)".
    expect(group.getByText("会话 1")).toBeInTheDocument();
    expect(group.getByText("会话 5")).toBeInTheDocument();
    expect(group.queryByText("会话 6")).not.toBeInTheDocument();

    await user.click(group.getByRole("button", { name: "查看更多 (3)" }));
    expect(group.getByText("会话 8")).toBeInTheDocument();

    await user.click(group.getByRole("button", { name: "收起" }));
    expect(group.queryByText("会话 6")).not.toBeInTheDocument();
    expect(group.getByText("会话 5")).toBeInTheDocument();
  });

  it("toggles the folder from anywhere on the expert row", async () => {
    const user = userEvent.setup();
    renderList();
    const group = within(expertGroup());

    expect(group.queryByText("会话 1")).not.toBeInTheDocument();
    await user.click(group.getByText("本地专家"));
    expect(await group.findByText("会话 1")).toBeInTheDocument();

    await user.click(group.getByText("本地专家"));
    await waitFor(() =>
      expect(group.queryByText("会话 1")).not.toBeInTheDocument(),
    );
  });

  it("shows a relative last-active time on each conversation", () => {
    vi.useFakeTimers({ now: NOW_MS });
    renderList();
    const group = within(expertGroup());
    fireEvent.click(group.getByRole("button", { name: "nav.expandSidebar" }));

    expect(group.getByText("2 分钟前")).toBeInTheDocument();
    expect(group.getByText("1 小时前")).toBeInTheDocument();
    expect(group.getByText("3 天前")).toBeInTheDocument();
  });

  it("shows the open conversation in 最近对话 before it gets a timestamp", () => {
    const open: Session = {
      id: "open",
      name: "身份询问",
      threadId: "open",
      updatedAt: null,
      channelType: "dashboard",
      hasMessages: true,
    };
    const older = Array.from({ length: 10 }, (_, index) =>
      session(100 + index, 60 * (index + 1)),
    );
    render(
      <MemoryRouter>
        <SessionList
          agents={[agent]}
          sessions={[open, ...older]}
          activeId="open"
          activeAgentId="local-expert"
          hasMore={false}
          loadingMore={false}
          onLoadMore={() => undefined}
          onFetchAllSessions={() => undefined}
          onSelect={() => undefined}
          onAgentSelect={() => undefined}
          onNewChat={() => undefined}
          onDelete={() => undefined}
          onRename={() => undefined}
          onPin={() => undefined}
          onFork={() => undefined}
        />
      </MemoryRouter>,
    );

    const recent = screen.getByText("最近对话").closest("section")!;
    expect(within(recent).getByText("身份询问")).toBeInTheDocument();
    expect(within(recent).getByText("刚刚")).toBeInTheDocument();
  });

  it("pages 最近对话 in batches and keeps 收起 after expanding", async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 20 }, (_, index) =>
      session(index + 1, index + 1),
    );
    renderList(many);
    const recent = within(recentSection());

    // Preview of eight; the rest hides behind a counted "查看更多".
    expect(recent.getByText("会话 8")).toBeInTheDocument();
    expect(recent.queryByText("会话 9")).not.toBeInTheDocument();
    await user.click(recent.getByRole("button", { name: "查看更多 (12)" }));
    expect(recent.getByText("会话 16")).toBeInTheDocument();
    expect(recent.queryByText("会话 17")).not.toBeInTheDocument();

    // Still paging: both controls stay in the footer (this used to vanish).
    expect(
      recent.getByRole("button", { name: "查看更多 (4)" }),
    ).toBeInTheDocument();
    await user.click(recent.getByRole("button", { name: "收起" }));
    expect(recent.queryByText("会话 9")).not.toBeInTheDocument();
    expect(
      recent.getByRole("button", { name: "查看更多 (12)" }),
    ).toBeInTheDocument();
  });

  it("keeps 收起 reachable once every recent conversation is shown", async () => {
    const user = userEvent.setup();
    const twelve = Array.from({ length: 12 }, (_, index) =>
      session(index + 1, index + 1),
    );
    renderList(twelve);
    const recent = within(recentSection());

    await user.click(recent.getByRole("button", { name: "查看更多 (4)" }));
    expect(recent.getByText("会话 12")).toBeInTheDocument();
    expect(
      recent.queryByRole("button", { name: /查看更多/ }),
    ).not.toBeInTheDocument();
    await user.click(recent.getByRole("button", { name: "收起" }));
    expect(recent.queryByText("会话 9")).not.toBeInTheDocument();
  });

  it("offers 查看更多 for server pages even when the preview is complete", async () => {
    const user = userEvent.setup();
    const onLoadMore = vi.fn();
    renderList(sessions, { hasMore: true, onLoadMore });
    const recent = within(recentSection());

    // All eight preview rows fit, but the open expert has older threads.
    await user.click(recent.getByRole("button", { name: "查看更多" }));
    expect(onLoadMore).toHaveBeenCalledTimes(1);
    // Nothing is hidden yet, so there is nothing to collapse back from.
    expect(
      recent.queryByRole("button", { name: "收起" }),
    ).not.toBeInTheDocument();
  });
});
