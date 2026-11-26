import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  Alert,
  Button,
  DatePicker,
  Input,
  Select,
  Skeleton,
  Space,
  Tooltip,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import dayjs, { type Dayjs } from "dayjs";
import {
  Coins,
  Download,
  MessageSquareText,
  MessagesSquare,
  RefreshCw,
  Repeat2,
  SlidersHorizontal,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  adminConversationsApi,
  type AdminConversationFacetAgent,
  type AdminConversationFacetUser,
  type AdminConversationFacets,
  type AdminConversationFilters,
  type AdminConversationItem,
  type AdminConversationPage,
  type AdminConversationSummary,
} from "../../../api/modules/adminConversations";
import type { OctopUser } from "../../../api/modules/auth";
import { request } from "../../../api/request";
import type { OctopAgent } from "../../../context/AgentContext";
import PageShell from "../../../layouts/PageShell";
import { EmptyState } from "../../../components/EmptyState";
import { ResizableTable } from "../../../components/ResizableTable";
import { useIsMobile } from "../../../hooks/useIsMobile";
import { useServerTimezone } from "../../../hooks/useServerTimezone";
import { message } from "../../../utils/antdMessage";
import { formatServerDateTime } from "../../../utils/formatMessageTime";
import { saveBlobAsFile } from "../../../utils/saveBlobAsFile";
import ConversationDrawer from "./ConversationDrawer";
import {
  ChannelPill,
  ExpertAvatar,
  Metric,
  UserAvatar,
  formatCompact,
  formatExact,
  relativeTime,
} from "./visual";
import styles from "./index.module.less";

const { RangePicker } = DatePicker;
const DEFAULT_PAGE_SIZE = 20;

function defaultLast30dRange(): [Dayjs, Dayjs] {
  return [dayjs().add(-29, "day").startOf("day"), dayjs().endOf("day")];
}

function rangeToWindowKey(range: [Dayjs, Dayjs] | null): string {
  if (range === null) return "all";
  const [start, end] = range;
  return `range:${start.format("YYYY-MM-DD")}:${end.format("YYYY-MM-DD")}`;
}

async function loadSummaryFallback(
  filters: AdminConversationFilters,
): Promise<AdminConversationSummary | null> {
  // Older servers omit the server-side roll-up; derive it from the list so the
  // KPI strip still renders. Capped to keep the fallback bounded.
  const pageSize = 100;
  const maxRows = 1_000;
  const first = await adminConversationsApi.list(filters, 1, pageSize);
  if (first.total > maxRows) return null;
  const items = [...first.items];
  const pages = Math.ceil(first.total / pageSize);
  for (let page = 2; page <= pages; page += 1) {
    const next = await adminConversationsApi.list(filters, page, pageSize);
    items.push(...next.items);
  }
  const userIds = new Set<number>();
  const agentIds = new Set<string>();
  const summary: AdminConversationSummary = {
    conversations: items.length,
    active_users: 0,
    experts: 0,
    messages: 0,
    user_messages: 0,
    assistant_messages: 0,
    input_tokens: 0,
    output_tokens: 0,
    total_tokens: 0,
    model_calls: 0,
    turns: 0,
  };
  for (const item of items) {
    userIds.add(item.user_id);
    agentIds.add(item.agent_id);
    summary.messages += item.message_count;
    summary.user_messages += item.user_message_count;
    summary.assistant_messages += item.assistant_message_count;
    summary.input_tokens += item.input_tokens;
    summary.output_tokens += item.output_tokens;
    summary.total_tokens += item.total_tokens;
    summary.model_calls += item.model_calls;
    summary.turns += item.turns;
  }
  summary.active_users = userIds.size;
  summary.experts = agentIds.size;
  return summary;
}

function KpiCard({
  label,
  value,
  sub,
  icon,
}: {
  label: string;
  value: ReactNode;
  sub: ReactNode;
  icon: ReactNode;
}) {
  return (
    <div className={styles.kpi}>
      <span className={styles.kpiIcon}>{icon}</span>
      <span className={styles.kpiBody}>
        <span className={styles.kpiLabel}>{label}</span>
        <span className={styles.kpiValue}>{value}</span>
        <span className={styles.kpiSub}>{sub}</span>
      </span>
    </div>
  );
}

export default function AdminUsagePage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language || "en";
  const timeZone = useServerTimezone();
  const isMobile = useIsMobile();

  const [dateRange, setDateRange] = useState<[Dayjs, Dayjs] | null>(() =>
    defaultLast30dRange(),
  );
  const [userId, setUserId] = useState<number | "all">("all");
  const [agentId, setAgentId] = useState<string | "all">("all");
  const [channelType, setChannelType] = useState<string | "all">("all");
  const [keywordInput, setKeywordInput] = useState("");
  const [keyword, setKeyword] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

  const [facets, setFacets] = useState<AdminConversationFacets | null>(null);
  const [directoryUsers, setDirectoryUsers] = useState<OctopUser[]>([]);
  const [directoryAgents, setDirectoryAgents] = useState<OctopAgent[]>([]);
  const [data, setData] = useState<AdminConversationPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drawerThreadId, setDrawerThreadId] = useState<string | null>(null);

  const windowKey = useMemo(() => rangeToWindowKey(dateRange), [dateRange]);

  const userById = useMemo(() => {
    const map = new Map<number, AdminConversationFacetUser>();
    for (const user of facets?.users ?? []) map.set(user.id, user);
    for (const user of directoryUsers) {
      map.set(user.id, {
        id: user.id,
        username: user.username,
        display_name: user.display_name,
        avatar_icon: user.avatar_icon ?? null,
        avatar_url: user.avatar_url ?? null,
      });
    }
    return map;
  }, [directoryUsers, facets]);
  const agentById = useMemo(() => {
    const map = new Map<string, AdminConversationFacetAgent>();
    for (const agent of facets?.agents ?? []) map.set(agent.agent_id, agent);
    for (const agent of directoryAgents) {
      map.set(agent.agent_id, {
        agent_id: agent.agent_id,
        name: agent.name,
        icon_name: agent.icon_name,
        icon_url: agent.icon_url,
        color: agent.color,
      });
    }
    return map;
  }, [directoryAgents, facets]);
  const selectedItem = useMemo(
    () => data?.items.find((item) => item.thread_id === drawerThreadId) ?? null,
    [data, drawerThreadId],
  );

  const filters: AdminConversationFilters = useMemo(
    () => ({
      window: windowKey,
      user_id: userId === "all" ? undefined : userId,
      agent_id: agentId === "all" ? undefined : agentId,
      channel_type: channelType === "all" ? undefined : channelType,
      keyword: keyword || undefined,
    }),
    [windowKey, userId, agentId, channelType, keyword],
  );

  useEffect(() => {
    let cancelled = false;
    adminConversationsApi
      .facets()
      .then((payload) => {
        if (!cancelled) setFacets(payload);
      })
      .catch(() => {
        if (!cancelled) setFacets(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void request<OctopUser[]>("/users")
      .then((rows) => {
        if (!cancelled) setDirectoryUsers(rows);
      })
      .catch(() => undefined);
    void request<OctopAgent[]>("/agents?scope=all")
      .then((rows) => {
        if (!cancelled) setDirectoryAgents(rows);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let payload = await adminConversationsApi.list(filters, page, pageSize);
      if (!payload.summary) {
        const summary = await loadSummaryFallback(filters).catch(() => null);
        if (summary) payload = { ...payload, summary };
      }
      setData(payload);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [filters, page, pageSize]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const resetPage = () => setPage(1);

  const handleExport = useCallback(async () => {
    setExporting(true);
    try {
      const blob = await adminConversationsApi.exportList(filters);
      await saveBlobAsFile(blob, `${t("adminUsage.exportFilename")}.xlsx`);
    } catch {
      message.error(t("adminUsage.exportFailed"));
    } finally {
      setExporting(false);
    }
  }, [filters, t]);

  const hasFilters = useMemo(
    () =>
      userId !== "all" ||
      agentId !== "all" ||
      channelType !== "all" ||
      keyword !== "" ||
      windowKey !== rangeToWindowKey(defaultLast30dRange()),
    [userId, agentId, channelType, keyword, windowKey],
  );

  const clearFilters = useCallback(() => {
    setDateRange(defaultLast30dRange());
    setUserId("all");
    setAgentId("all");
    setChannelType("all");
    setKeyword("");
    setKeywordInput("");
    setPage(1);
  }, []);

  const userOptions = useMemo(
    () => [
      { value: "all" as const, label: t("adminUsage.allUsers") },
      ...(facets?.users ?? []).map((user) => ({
        value: user.id,
        label: user.display_name?.trim() || user.username,
      })),
    ],
    [facets, t],
  );

  const agentOptions = useMemo(
    () => [
      { value: "all" as const, label: t("adminUsage.allExperts") },
      ...(facets?.agents ?? []).map((agent) => ({
        value: agent.agent_id,
        label: agent.name,
      })),
    ],
    [facets, t],
  );

  const channelOptions = useMemo(
    () => [
      { value: "all" as const, label: t("adminUsage.allChannels") },
      ...(facets?.channel_types ?? []).map((channel) => ({
        value: channel,
        label: channel,
      })),
    ],
    [facets, t],
  );

  const rangePresets = useMemo(
    () => [
      {
        label: t("adminUsage.today"),
        value: [dayjs().startOf("day"), dayjs().endOf("day")] as [Dayjs, Dayjs],
      },
      {
        label: t("adminUsage.yesterday"),
        value: [
          dayjs().add(-1, "day").startOf("day"),
          dayjs().add(-1, "day").endOf("day"),
        ] as [Dayjs, Dayjs],
      },
      {
        label: t("adminUsage.last7d"),
        value: [
          dayjs().add(-6, "day").startOf("day"),
          dayjs().endOf("day"),
        ] as [Dayjs, Dayjs],
      },
      {
        label: t("adminUsage.last30d"),
        value: defaultLast30dRange(),
      },
      {
        label: t("adminUsage.thisMonth"),
        value: [dayjs().startOf("month"), dayjs().endOf("day")] as [
          Dayjs,
          Dayjs,
        ],
      },
    ],
    [t],
  );

  const tableColumns: ColumnsType<AdminConversationItem> = useMemo(
    () => [
      {
        title: t("adminUsage.user"),
        dataIndex: "username",
        width: 200,
        render: (_, item) => {
          const display = item.display_name?.trim() || item.username;
          return (
            <div className={styles.identityCell}>
              <UserAvatar user={userById.get(item.user_id)} />
              <span className={styles.identityText}>
                <span className={styles.identityName}>{display}</span>
                <span className={styles.identitySub}>@{item.username}</span>
              </span>
            </div>
          );
        },
      },
      {
        title: t("adminUsage.expert"),
        dataIndex: "agent_name",
        width: 210,
        ellipsis: true,
        render: (value: string, item) => (
          <div className={styles.expertCell}>
            <ExpertAvatar agent={agentById.get(item.agent_id)} size={28} />
            <span className={styles.expertName} title={value}>
              {value}
            </span>
          </div>
        ),
      },
      {
        title: t("adminUsage.conversationTitle"),
        dataIndex: "title",
        width: 300,
        render: (_, item) => (
          <div className={styles.titleCell}>
            <span className={styles.titleText}>
              {item.title || t("adminUsage.untitled")}
            </span>
            <span className={styles.titleMeta}>
              <ChannelPill value={item.channel_type} />
              {item.last_message_preview ? (
                <span
                  className={styles.previewText}
                  title={item.last_message_preview}
                >
                  {item.last_message_preview}
                </span>
              ) : null}
            </span>
          </div>
        ),
      },
      {
        title: t("adminUsage.messageTurns"),
        dataIndex: "message_count",
        width: 130,
        render: (_, item) => (
          <Metric
            main={formatExact(item.message_count, language)}
            sub={t("adminUsage.turnsCount", { count: item.turns })}
          />
        ),
      },
      {
        title: t("adminUsage.summaryTokens"),
        dataIndex: "total_tokens",
        width: 140,
        render: (_, item) => (
          <Tooltip
            title={t("adminUsage.summarySubTokens", {
              input: formatExact(item.input_tokens, language),
              output: formatExact(item.output_tokens, language),
            })}
          >
            <span>
              <Metric
                main={formatCompact(item.total_tokens, language)}
                sub={t("adminUsage.modelCallsShort", {
                  count: item.model_calls,
                })}
              />
            </span>
          </Tooltip>
        ),
      },
      {
        title: t("adminUsage.lastActive"),
        dataIndex: "last_active",
        width: 170,
        render: (value: number) => (
          <span className={styles.timeCell}>
            <span className={styles.timeMain}>
              {relativeTime(value, language)}
            </span>
            <span className={styles.timeSub}>
              {formatServerDateTime(value, timeZone)}
            </span>
          </span>
        ),
      },
    ],
    [agentById, language, t, timeZone, userById],
  );

  return (
    <PageShell
      title={t("adminUsage.title")}
      subtitle={t("adminUsage.subtitle")}
      actions={
        <Space size={8}>
          <Tooltip title={t("adminUsage.refresh")}>
            <Button
              icon={<RefreshCw size={15} />}
              onClick={() => void refresh()}
              loading={loading}
            />
          </Tooltip>
          <Button
            type="primary"
            icon={<Download size={15} />}
            onClick={() => void handleExport()}
            loading={exporting}
          >
            {t("adminUsage.exportExcel")}
          </Button>
        </Space>
      }
    >
      <div className={styles.page}>
        <section className={styles.summaryCard}>
          {loading && !data ? (
            <div className={styles.kpiGrid}>
              {[0, 1, 2, 3].map((index) => (
                <div key={index} className={styles.kpi}>
                  <Skeleton active paragraph={false} title={{ width: "70%" }} />
                </div>
              ))}
            </div>
          ) : (
            <div className={styles.kpiGrid}>
              <KpiCard
                label={t("adminUsage.summaryConversations")}
                value={
                  data?.summary
                    ? formatExact(data.summary.conversations, language)
                    : "—"
                }
                sub={
                  data?.summary
                    ? t("adminUsage.summarySubActiveUsers", {
                        count: data.summary.active_users,
                      })
                    : ""
                }
                icon={<MessagesSquare size={17} />}
              />
              <KpiCard
                label={t("adminUsage.summaryMessages")}
                value={
                  data?.summary
                    ? formatExact(data.summary.messages, language)
                    : "—"
                }
                sub={
                  data?.summary
                    ? t("adminUsage.summarySubAssistant", {
                        count: data.summary.assistant_messages,
                      })
                    : ""
                }
                icon={<MessageSquareText size={17} />}
              />
              <KpiCard
                label={t("adminUsage.summaryTurns")}
                value={
                  data?.summary
                    ? formatExact(data.summary.turns, language)
                    : "—"
                }
                sub={
                  data?.summary
                    ? t("adminUsage.summarySubModelCalls", {
                        count: data.summary.model_calls,
                      })
                    : ""
                }
                icon={<Repeat2 size={17} />}
              />
              <KpiCard
                label={t("adminUsage.summaryTokens")}
                value={
                  data?.summary
                    ? formatCompact(data.summary.total_tokens, language)
                    : "—"
                }
                sub={
                  data?.summary
                    ? t("adminUsage.summarySubTokens", {
                        input: formatCompact(
                          data.summary.input_tokens,
                          language,
                        ),
                        output: formatCompact(
                          data.summary.output_tokens,
                          language,
                        ),
                      })
                    : ""
                }
                icon={<Coins size={17} />}
              />
            </div>
          )}
        </section>

        <section className={styles.toolbar}>
          <span className={styles.filterLabel}>
            <SlidersHorizontal size={13} />
            {t("adminUsage.activityWindow")}
          </span>
          <RangePicker
            value={dateRange}
            presets={rangePresets}
            allowClear
            variant="filled"
            className={styles.rangePicker}
            placeholder={[t("adminUsage.startDate"), t("adminUsage.endDate")]}
            onChange={(range) => {
              setDateRange(range as [Dayjs, Dayjs] | null);
              resetPage();
            }}
          />
          <Select
            className={styles.filterSelect}
            value={userId}
            options={userOptions}
            variant="filled"
            onChange={(value) => {
              setUserId(value);
              resetPage();
            }}
            showSearch
            optionFilterProp="label"
          />
          <Select
            className={styles.filterSelect}
            value={agentId}
            options={agentOptions}
            variant="filled"
            onChange={(value) => {
              setAgentId(value);
              resetPage();
            }}
            showSearch
            optionFilterProp="label"
          />
          <Select
            className={styles.filterChannel}
            value={channelType}
            options={channelOptions}
            variant="filled"
            onChange={(value) => {
              setChannelType(value);
              resetPage();
            }}
          />
          <Input.Search
            className={styles.keyword}
            allowClear
            variant="filled"
            placeholder={t("adminUsage.keywordPlaceholder")}
            value={keywordInput}
            onChange={(event) => setKeywordInput(event.target.value)}
            onSearch={(value) => {
              setKeyword(value.trim());
              setKeywordInput(value);
              resetPage();
            }}
          />
          {hasFilters ? (
            <Button type="link" size="small" onClick={clearFilters}>
              {t("adminUsage.clearFilters")}
            </Button>
          ) : null}
        </section>

        {error ? (
          <Alert
            type="error"
            showIcon
            message={t("adminUsage.loadFailed")}
            description={error}
            action={
              <Button size="small" onClick={() => void refresh()}>
                {t("adminUsage.retry")}
              </Button>
            }
          />
        ) : null}

        <section className={styles.tableCard}>
          <div className={styles.tableHeader}>
            <div className={styles.tableTitleRow}>
              <span className={styles.tableTitle}>
                {t("adminUsage.records")}
              </span>
              <span className={styles.countPill}>
                {t("adminUsage.conversationCount", {
                  count: data?.total ?? 0,
                })}
              </span>
            </div>
            <span className={styles.tableHint}>
              {t("adminUsage.sortedByLastActive")}
            </span>
          </div>
          <ResizableTable<AdminConversationItem>
            className={styles.table}
            storageKey="admin-usage-conversations-v1"
            rowKey="thread_id"
            size="middle"
            loading={loading}
            columns={tableColumns}
            dataSource={data?.items ?? []}
            rowClassName={styles.clickableRow}
            scroll={isMobile ? { x: 900 } : undefined}
            onRow={(item) => ({
              onClick: () => setDrawerThreadId(item.thread_id),
            })}
            locale={{
              emptyText: (
                <EmptyState
                  title={t("adminUsage.empty")}
                  description={t("adminUsage.emptyHint")}
                  actionLabel={
                    hasFilters ? t("adminUsage.clearFilters") : undefined
                  }
                  onAction={hasFilters ? clearFilters : undefined}
                />
              ),
            }}
            pagination={{
              current: page,
              pageSize,
              total: data?.total ?? 0,
              showSizeChanger: true,
              pageSizeOptions: [10, 20, 50, 100],
              showTotal: (total) =>
                t("adminUsage.conversationCount", { count: total }),
              onChange: (nextPage, nextPageSize) => {
                setPage(nextPage);
                setPageSize(nextPageSize);
              },
            }}
          />
        </section>
      </div>

      <ConversationDrawer
        threadId={drawerThreadId}
        open={drawerThreadId !== null}
        user={selectedItem ? userById.get(selectedItem.user_id) : undefined}
        expert={selectedItem ? agentById.get(selectedItem.agent_id) : undefined}
        onClose={() => setDrawerThreadId(null)}
      />
    </PageShell>
  );
}
