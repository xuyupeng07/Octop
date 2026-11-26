import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Button,
  Collapse,
  Drawer,
  Empty,
  Skeleton,
  Tooltip,
} from "antd";
import { ArrowUp, Clock3, Download, Wrench } from "lucide-react";
import { useTranslation } from "react-i18next";
import cx from "classnames";
import {
  adminConversationsApi,
  type AdminConversationDetail,
  type AdminConversationFacetAgent,
  type AdminConversationFacetUser,
  type AdminConversationMessage,
  type AdminConversationTurn,
  type AdminMessageBlock,
} from "../../../api/modules/adminConversations";
import LazyMarkdown from "../../../components/Markdown/LazyMarkdown";
import { useIsMobile } from "../../../hooks/useIsMobile";
import { useServerTimezone } from "../../../hooks/useServerTimezone";
import { message } from "../../../utils/antdMessage";
import {
  formatMessageTime,
  formatServerDateTime,
} from "../../../utils/formatMessageTime";
import { saveBlobAsFile } from "../../../utils/saveBlobAsFile";
import { statusLabelKey } from "./status";
import {
  ChannelPill,
  ExpertAvatar,
  StatusDot,
  UserAvatar,
  formatCompact,
  formatDuration,
  formatExact,
} from "./visual";
import styles from "./index.module.less";

const DETAIL_PAGE_SIZE = 50;
const TOOL_PREVIEW_CHARS = 1_200;
const TOOL_RESULT_CHARS = 4_000;

interface Props {
  threadId: string | null;
  open: boolean;
  user?: AdminConversationFacetUser | null;
  expert?: AdminConversationFacetAgent | null;
  onClose: () => void;
}

interface TurnGroup {
  key: string;
  index: number;
  turn: AdminConversationTurn | null;
  entries: AdminConversationMessage[];
}

function clipText(value: unknown, limit: number): string {
  const text =
    typeof value === "string"
      ? value
      : value === undefined || value === null
      ? ""
      : JSON.stringify(value, null, 2);
  if (text.length <= limit) return text;
  return `${text.slice(0, limit)}…`;
}

function safeFilename(value: string): string {
  return value
    .replace(/[\\/:*?"<>|]+/g, "_")
    .trim()
    .slice(0, 60);
}

function roleKind(role: string): "user" | "assistant" | "tool" {
  if (role === "assistant" || role === "ai") return "assistant";
  if (role === "tool") return "tool";
  return "user";
}

function mergeTurns(
  older: AdminConversationTurn[],
  current: AdminConversationTurn[],
): AdminConversationTurn[] {
  const byIndex = new Map<number, AdminConversationTurn>();
  for (const turn of [...older, ...current]) {
    byIndex.set(turn.turn_index, turn);
  }
  return [...byIndex.values()].sort((a, b) => a.turn_index - b.turn_index);
}

function groupMessages(
  messages: AdminConversationMessage[],
  turnsById: Map<number, AdminConversationTurn>,
): TurnGroup[] {
  const groups: TurnGroup[] = [];
  let current: TurnGroup | null = null;
  for (const entry of messages) {
    if (current === null || current.index !== entry.turn_index) {
      current = {
        key: `turn-${entry.turn_index}-${entry.seq}`,
        index: entry.turn_index,
        turn: turnsById.get(entry.turn_index) ?? null,
        entries: [],
      };
      groups.push(current);
    }
    current.entries.push(entry);
  }
  return groups;
}

function MessageBlocks({ blocks }: { blocks: AdminMessageBlock[] }) {
  const { t } = useTranslation();
  return (
    <>
      {blocks.map((block, index) => {
        if (block.type === "text") {
          return (
            <div key={`text-${index}`} className={styles.textBlock}>
              <LazyMarkdown content={block.text ?? ""} />
            </div>
          );
        }
        if (block.type === "thinking") {
          return (
            <Collapse
              key={`thinking-${index}`}
              ghost
              size="small"
              className={styles.collapse}
              items={[
                {
                  key: "thinking",
                  label: (
                    <span className={styles.collapseLabel}>
                      {t("adminUsage.thinking")}
                    </span>
                  ),
                  children: (
                    <pre className={styles.pre}>{block.thinking ?? ""}</pre>
                  ),
                },
              ]}
            />
          );
        }
        if (block.type === "tool_use") {
          const preview = clipText(block.input ?? {}, TOOL_PREVIEW_CHARS);
          return (
            <div key={`tool-use-${index}`} className={styles.toolUseRow}>
              <span className={styles.toolIcon}>
                <Wrench size={12} />
              </span>
              <span className={styles.toolName}>{block.name || "tool"}</span>
              <Tooltip title={<pre className={styles.toolTip}>{preview}</pre>}>
                <code className={styles.toolCode}>{preview}</code>
              </Tooltip>
            </div>
          );
        }
        if (block.type === "tool_result") {
          return (
            <Collapse
              key={`tool-result-${index}`}
              ghost
              size="small"
              className={styles.collapse}
              items={[
                {
                  key: "result",
                  label: (
                    <span className={styles.collapseLabel}>
                      {t("adminUsage.toolResult")}
                      {block.name ? ` · ${String(block.name)}` : ""}
                    </span>
                  ),
                  children: (
                    <pre className={styles.pre}>
                      {clipText(block.output ?? "", TOOL_RESULT_CHARS)}
                    </pre>
                  ),
                },
              ]}
            />
          );
        }
        return null;
      })}
    </>
  );
}

function MessageRow({
  entry,
  timeZone,
  user,
  expert,
  userName,
  agentName,
}: {
  entry: AdminConversationMessage;
  timeZone: string;
  user?: AdminConversationFacetUser | null;
  expert?: AdminConversationFacetAgent | null;
  userName?: string;
  agentName?: string;
}) {
  const { t } = useTranslation();
  const kind = roleKind(entry.role);
  const speaker =
    kind === "user"
      ? userName || t("adminUsage.roleUser")
      : kind === "assistant"
      ? agentName || t("adminUsage.roleAssistant")
      : t("adminUsage.roleTool");
  const attachments = Array.isArray(entry.inbound_attachments)
    ? entry.inbound_attachments
    : [];
  return (
    <div className={cx(styles.msg, styles[`msg_${kind}`])}>
      {kind === "user" ? (
        <UserAvatar user={user} size="small" />
      ) : kind === "assistant" ? (
        <ExpertAvatar agent={expert} size={28} />
      ) : (
        <span className={cx(styles.msgAvatar, styles.msgAvatar_tool)}>
          <Wrench size={14} />
        </span>
      )}
      <div className={styles.msgBody}>
        <div className={styles.msgHead}>
          <span className={styles.msgName}>{speaker}</span>
          <span className={styles.msgTime}>
            {formatMessageTime(entry.timestamp ?? 0, timeZone)}
          </span>
          {kind === "assistant" && entry.duration_ms !== undefined ? (
            <span className={styles.msgChip}>
              <Clock3 size={11} />
              {formatDuration(entry.duration_ms)}
            </span>
          ) : null}
          {entry.status === "error" ? (
            <span className={cx(styles.msgChip, styles.msgChipError)}>
              {entry.error_code || t("adminUsage.error")}
            </span>
          ) : null}
        </div>
        <div className={styles.msgContent}>
          <MessageBlocks blocks={entry.content || []} />
        </div>
        {attachments.length > 0 ? (
          <div className={styles.attachmentRow}>
            {attachments.map((attachment, index) => (
              <span key={`attachment-${index}`} className={styles.attachment}>
                {attachment.filename ||
                  attachment.workspace_path ||
                  t("adminUsage.attachment")}
              </span>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function TurnCard({
  group,
  timeZone,
  language,
  user,
  expert,
  userName,
  agentName,
}: {
  group: TurnGroup;
  timeZone: string;
  language: string;
  user?: AdminConversationFacetUser | null;
  expert?: AdminConversationFacetAgent | null;
  userName?: string;
  agentName?: string;
}) {
  const { t } = useTranslation();
  const turn = group.turn;
  return (
    <section className={styles.turnCard}>
      <header className={styles.turnHead}>
        <span className={styles.turnIndex}>
          {t("adminUsage.turn", { index: group.index })}
        </span>
        {turn ? (
          <>
            {turn.duration_ms !== null ? (
              <span className={styles.turnChip}>
                <Clock3 size={11} />
                {formatDuration(turn.duration_ms)}
              </span>
            ) : null}
            <span className={styles.turnChip}>
              {t("adminUsage.inputTokens")}
              <b>{formatCompact(turn.input_tokens, language)}</b>
            </span>
            <span className={styles.turnChip}>
              {t("adminUsage.outputTokens")}
              <b>{formatCompact(turn.output_tokens, language)}</b>
            </span>
            {turn.models.map((model) => (
              <span key={model} className={styles.modelChip}>
                {model}
              </span>
            ))}
            {turn.tool_call_count > 0 ? (
              <span className={styles.turnChip}>
                <Wrench size={11} />
                {turn.tool_call_count}
              </span>
            ) : null}
            <span
              className={cx(
                styles.turnState,
                turn.status === "error"
                  ? styles.turnStateError
                  : styles.turnStateOk,
              )}
            >
              {turn.status === "error"
                ? turn.error_code || t("adminUsage.turnStatusError")
                : t("adminUsage.turnStatusOk")}
            </span>
          </>
        ) : null}
      </header>
      <div className={styles.turnBody}>
        {group.entries.map((entry) => (
          <MessageRow
            key={`message-${entry.seq}-${entry.role}`}
            entry={entry}
            timeZone={timeZone}
            user={user}
            expert={expert}
            userName={userName}
            agentName={agentName}
          />
        ))}
      </div>
    </section>
  );
}

export default function ConversationDrawer({
  threadId,
  open,
  user,
  expert,
  onClose,
}: Props) {
  const { t, i18n } = useTranslation();
  const language = i18n.language || "en";
  const isMobile = useIsMobile();
  const timeZone = useServerTimezone();
  const [detail, setDetail] = useState<AdminConversationDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !threadId) return;
    let cancelled = false;
    setDetail(null);
    setError(null);
    setLoading(true);
    adminConversationsApi
      .detail(threadId, null, DETAIL_PAGE_SIZE)
      .then((data) => {
        if (!cancelled) setDetail(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, threadId]);

  const turnsById = useMemo(() => {
    const map = new Map<number, AdminConversationTurn>();
    for (const turn of detail?.turns ?? []) map.set(turn.turn_index, turn);
    return map;
  }, [detail]);

  const groups = useMemo(
    () => groupMessages(detail?.messages ?? [], turnsById),
    [detail, turnsById],
  );

  const expertName = detail?.thread.agent_name;

  const models = useMemo(() => {
    const seen: string[] = [];
    for (const turn of detail?.turns ?? []) {
      for (const model of turn.models) {
        if (model && !seen.includes(model)) seen.push(model);
      }
    }
    return seen;
  }, [detail]);

  const loadEarlier = useCallback(async () => {
    if (!detail || detail.next_before_seq === null) return;
    setLoadingEarlier(true);
    try {
      const older = await adminConversationsApi.detail(
        detail.thread.thread_id,
        detail.next_before_seq,
        DETAIL_PAGE_SIZE,
      );
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              messages: [...older.messages, ...prev.messages],
              turns: mergeTurns(older.turns, prev.turns),
              has_more: older.has_more,
              next_before_seq: older.next_before_seq,
            }
          : older,
      );
    } catch {
      message.error(t("adminUsage.loadFailed"));
    } finally {
      setLoadingEarlier(false);
    }
  }, [detail, t]);

  const handleExport = useCallback(async () => {
    if (!detail) return;
    setExporting(true);
    try {
      const blob = await adminConversationsApi.exportDetail(
        detail.thread.thread_id,
      );
      const name =
        safeFilename(detail.thread.title || "") || detail.thread.thread_id;
      await saveBlobAsFile(blob, `${name}.xlsx`);
    } catch {
      message.error(t("adminUsage.exportFailed"));
    } finally {
      setExporting(false);
    }
  }, [detail, t]);

  const title = detail?.thread.title || t("adminUsage.detailTitle");
  const displayName = detail
    ? detail.thread.display_name?.trim() || detail.thread.username
    : "";

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width={isMobile ? "100%" : 960}
      className={styles.drawer}
      title={
        <div className={styles.drawerTitle}>
          <span className={styles.drawerTitleText}>{title}</span>
          {detail ? (
            <StatusDot
              status={detail.thread.projection_status}
              label={t(statusLabelKey(detail.thread.projection_status))}
            />
          ) : null}
        </div>
      }
      extra={
        detail ? (
          <Button
            size="small"
            icon={<Download size={14} />}
            loading={exporting}
            onClick={() => void handleExport()}
          >
            {t("adminUsage.exportConversation")}
          </Button>
        ) : null
      }
    >
      {loading ? (
        <div className={styles.drawerLoading}>
          <Skeleton active paragraph={{ rows: 6 }} />
        </div>
      ) : error ? (
        <Alert type="error" showIcon message={error} />
      ) : detail ? (
        <div className={styles.detail}>
          <section className={styles.detailHero}>
            <div className={styles.detailIdentity}>
              <UserAvatar user={user} size="large" />
              <div className={styles.detailIdentityText}>
                <div className={styles.detailUser}>{displayName}</div>
                <div className={styles.detailMeta}>
                  <span>@{detail.thread.username}</span>
                  <span className={styles.metaDot} />
                  <span>{detail.thread.agent_name}</span>
                  <span className={styles.metaDot} />
                  <ChannelPill value={detail.thread.channel_type} />
                </div>
                <div className={styles.detailTimes}>
                  {t("adminUsage.createdAt")}{" "}
                  {formatServerDateTime(detail.thread.created_at, timeZone)}
                  <span className={styles.metaDot} />
                  {t("adminUsage.lastActive")}{" "}
                  {formatServerDateTime(detail.thread.last_active, timeZone)}
                </div>
              </div>
            </div>
            <div className={styles.detailKpis}>
              {[
                [
                  t("adminUsage.turns"),
                  formatExact(detail.totals.turns, language),
                ],
                [
                  t("adminUsage.modelCalls"),
                  formatExact(detail.totals.model_calls, language),
                ],
                [
                  t("adminUsage.inputTokens"),
                  formatCompact(detail.totals.input_tokens, language),
                ],
                [
                  t("adminUsage.outputTokens"),
                  formatCompact(detail.totals.output_tokens, language),
                ],
                [
                  t("adminUsage.summaryTokens"),
                  formatCompact(detail.totals.total_tokens, language),
                ],
              ].map(([label, value]) => (
                <div key={label} className={styles.miniKpi}>
                  <span className={styles.miniKpiLabel}>{label}</span>
                  <span className={styles.miniKpiValue}>{value}</span>
                </div>
              ))}
            </div>
            {models.length > 0 ? (
              <div className={styles.modelRow}>
                {models.map((model) => (
                  <span key={model} className={styles.modelChip}>
                    {model}
                  </span>
                ))}
              </div>
            ) : null}
          </section>

          <div className={styles.transcriptToolbar}>
            <span className={styles.transcriptTitle}>
              {t("adminUsage.transcript")}
              <span className={styles.transcriptCount}>
                {t("adminUsage.messageCount", {
                  count: detail.message_total,
                })}
              </span>
            </span>
            {detail.has_more ? (
              <Button
                type="text"
                size="small"
                icon={<ArrowUp size={14} />}
                loading={loadingEarlier}
                onClick={() => void loadEarlier()}
              >
                {t("adminUsage.loadEarlier")}
              </Button>
            ) : null}
          </div>

          {detail.thread.projection_status !== "ready" &&
          groups.length === 0 ? (
            <Alert
              type="warning"
              showIcon
              message={t("adminUsage.notProjected")}
            />
          ) : null}

          {groups.length === 0 ? (
            <Empty description={t("adminUsage.noMessages")} />
          ) : (
            <div className={styles.turns}>
              {groups.map((group) =>
                group.index > 0 && group.turn ? (
                  <TurnCard
                    key={group.key}
                    group={group}
                    timeZone={timeZone}
                    language={language}
                    user={user}
                    expert={expert}
                    userName={displayName}
                    agentName={expertName}
                  />
                ) : (
                  <div key={group.key} className={styles.looseMessages}>
                    {group.entries.map((entry) => (
                      <MessageRow
                        key={`message-${entry.seq}-${entry.role}`}
                        entry={entry}
                        timeZone={timeZone}
                        user={user}
                        expert={expert}
                        userName={displayName}
                        agentName={expertName}
                      />
                    ))}
                  </div>
                ),
              )}
            </div>
          )}
        </div>
      ) : null}
    </Drawer>
  );
}
