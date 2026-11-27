import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Brain, ChevronRight, Scale } from "lucide-react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import cx from "classnames";
import Markdown from "../../../components/Markdown/LazyMarkdown";
import SmoothCollapse from "../../../components/SmoothCollapse";
import type { DecisionNotice } from "../hooks/useChat";
import type {
  AssistantTurnSplit,
  ThinkingProcessItem,
} from "../utils/messageContent";
import { countProcessStats } from "../utils/messageContent";
import { ToolDetailsInline } from "./MessageBubble";
import { useCollapseThinking } from "../hooks/useCollapseThinking";
import styles from "../index.module.less";

function decisionTitle(notice: DecisionNotice, t: TFunction): string {
  if (notice.error === "request_failed") {
    return notice.model.trim()
      ? t("chat.decisionRequestFailedBadgeNamed", {
          model: notice.model.trim(),
          defaultValue: "决策模型 {{model}} 请求失败",
        })
      : t("chat.decisionRequestFailedBadge", {
          defaultValue: "决策请求失败",
        });
  }
  return notice.model.trim()
    ? t("chat.decisionBadgeNamed", {
        model: notice.model.trim(),
        defaultValue: "决策模型 {{model}} 已介入",
      })
    : t("chat.decisionBadge", { defaultValue: "决策模型已介入" });
}

function decisionPartLabel(
  kind: DecisionNotice["parts"][number]["kind"],
  t: TFunction,
): string {
  return t(
    kind === "skill"
      ? "chat.decisionSkill"
      : kind === "tool"
      ? "chat.decisionTool"
      : kind === "member"
      ? "chat.decisionMember"
      : "chat.decisionResult",
    {
      defaultValue:
        kind === "skill"
          ? "技能"
          : kind === "tool"
          ? "工具"
          : kind === "member"
          ? "成员"
          : "结果评估",
    },
  );
}

function decisionPartBody(
  part: DecisionNotice["parts"][number],
  t: TFunction,
): string {
  if (part.kept == null) {
    return t("chat.decisionPartUnchanged", {
      label: "",
      defaultValue: "保持原样",
    }).trim();
  }
  if (part.kept.length === 0) {
    if (part.kind === "tool") {
      return t("chat.decisionToolsBasic", { defaultValue: "只保留基本工具" });
    }
    if (part.kind === "member") {
      return t("chat.decisionMembersNone", { defaultValue: "不再派工" });
    }
    return t("chat.decisionPartUnchanged", {
      label: "",
      defaultValue: "保持原样",
    }).trim();
  }
  return part.kept
    .map((item) =>
      typeof item.score === "number"
        ? `${item.name}  ${item.score.toFixed(2)}`
        : item.name,
    )
    .join("\n");
}

/** Same chrome as a built-in tool row, for one decision-model pass. */
export function DecisionToolRow({ notice }: { notice: DecisionNotice }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const title = decisionTitle(notice, t);
  const parts = notice.empty ? [] : notice.parts;
  return (
    <div className={styles.inlineToolBlock}>
      <button
        type="button"
        className={styles.inlineToolSummary}
        onClick={() => setExpanded((open) => !open)}
        aria-expanded={expanded}
      >
        <span
          className={styles.inlineToolIcon}
          aria-label={t("chat.decisionBadge", {
            defaultValue: "决策模型已介入",
          })}
        >
          <Scale size={14} strokeWidth={2.2} aria-hidden />
        </span>
        <span className={styles.inlineToolName}>{title}</span>
        <span className={styles.inlineToolStatus}>
          {notice.error === "request_failed"
            ? t("chat.decisionRequestFailedStatus", { defaultValue: "失败" })
            : t("common.done", { defaultValue: "完成" })}
        </span>
        <ChevronRight
          size={14}
          className={cx(
            styles.inlineToolChevron,
            expanded && styles.inlineToolChevronOpen,
          )}
        />
      </button>
      <SmoothCollapse open={expanded} unmountOnClose>
        <div className={styles.inlineToolDetails}>
          {notice.empty ? (
            <div className={styles.inlineToolSection}>
              <pre className={styles.inlineToolCode}>
                {notice.error === "request_failed"
                  ? t("chat.decisionRequestFailed", {
                      detail: notice.errorDetail || "unknown error",
                      defaultValue:
                        "决策服务多次请求失败（{{detail}}），本轮保持原样",
                    })
                  : t("chat.decisionEmpty", { defaultValue: "本轮保持原样" })}
              </pre>
            </div>
          ) : (
            parts.map((part) => (
              <div key={part.kind} className={styles.inlineToolSection}>
                <span className={styles.inlineToolSectionLabel}>
                  {decisionPartLabel(part.kind, t)}
                </span>
                <pre className={styles.inlineToolCode}>
                  {decisionPartBody(part, t)}
                </pre>
              </div>
            ))
          )}
        </div>
      </SmoothCollapse>
    </div>
  );
}

/**
 * One thinking burst. It streams open, then folds itself to a single row once
 * the model moves on, so a finished turn reads as a compact event list.
 */
function ProcessThinkingBlock({
  item,
  isTurnStreaming,
}: {
  item: ThinkingProcessItem;
  isTurnStreaming: boolean;
}) {
  const { t } = useTranslation();
  const live = !!item.isStreaming && isTurnStreaming;
  const [open, setOpen] = useState(live);
  const prevLive = useRef(live);
  const userToggled = useRef(false);

  // Auto-open while this burst streams, auto-close when it finishes. A manual
  // toggle wins for the rest of the turn so we never fight the user.
  useEffect(() => {
    if (prevLive.current === live) return;
    prevLive.current = live;
    if (!userToggled.current) setOpen(live);
  }, [live]);

  const label = t("chat.thinkingRow", { defaultValue: "思考" });

  return (
    <div className={styles.processThinkingBlock}>
      <button
        type="button"
        className={styles.inlineToolSummary}
        onClick={() => {
          userToggled.current = true;
          setOpen((value) => !value);
        }}
        aria-expanded={open}
      >
        <span className={styles.inlineToolIcon} aria-hidden>
          <Brain size={14} strokeWidth={2.2} />
        </span>
        <span className={styles.inlineToolName}>{label}</span>
        {live ? (
          <span className={styles.inlineToolLiveDots} aria-hidden>
            <span className={styles.thinkingDot} />
            <span className={styles.thinkingDot} />
            <span className={styles.thinkingDot} />
          </span>
        ) : null}
        <span className={styles.processThinkingSpacer} aria-hidden />
        <ChevronRight
          size={14}
          aria-hidden
          className={cx(
            styles.inlineToolChevron,
            open && styles.inlineToolChevronOpen,
          )}
        />
      </button>
      <SmoothCollapse open={open} unmountOnClose>
        <div className={styles.processThinkingItem}>
          <Markdown
            content={item.content}
            className={styles.processThinkingMarkdown}
            isStreaming={live}
          />
        </div>
      </SmoothCollapse>
    </div>
  );
}

/** px of slack from the bottom that still counts as "reading the newest step" */
const FOLLOW_BOTTOM_SLACK_PX = 24;

interface AssistantProcessSummaryProps {
  /** Fold body: thinking + plain tools (pinned rich-UI tools excluded). */
  split: AssistantTurnSplit;
  /**
   * Full turn used for the summary counts. Pinned plugin UIs are siblings of
   * this fold, but they still count as tool calls in the headline.
   */
  statsSplit?: AssistantTurnSplit;
  isStreaming?: boolean;
  /** Team rooms default to collapsed thinking; solo stays expanded. */
  isTeam?: boolean;
  onAcpPermissionSelect?: (message: string) => void;
  hideToolMedia?: boolean;
  agentId?: string | null;
}

function resolveLiveProcessHint(
  split: AssistantTurnSplit,
  isStreaming: boolean,
  t: (key: string, opts?: Record<string, unknown>) => string,
): string | null {
  if (!isStreaming) return null;

  const runningTool = split.processSteps.find(
    (step) =>
      step.kind === "tool" &&
      step.message.status === "streaming" &&
      !step.message.toolData?.output,
  );
  if (runningTool && runningTool.kind === "tool") {
    return t("chat.processRunningTools", {
      defaultValue: "正在调用工具",
    });
  }

  const thinkingLive = split.processSteps.some(
    (step) => step.kind === "thinking" && step.item.isStreaming,
  );
  if (thinkingLive) {
    return t("chat.processThinkingLive", { defaultValue: "深度思考中" });
  }

  // Tool finished, next tokens not yet — keep the fold "alive" so it does
  // not look stuck on a static count between ReAct rounds. Once the answer
  // text is on screen, the count is the status; don't keep saying we're
  // still organizing.
  const hasProcess =
    split.tools.length > 0 ||
    split.thinkings.length > 0 ||
    split.processSteps.length > 0;
  const answerText = (split.answerMessage?.content || "").trim();
  if (hasProcess && !answerText) {
    return t("chat.processOrganizing", { defaultValue: "整理结果中" });
  }

  return null;
}

/**
 * Human duration for the fold header — "10 分 53 秒" / "10m 53s". Minutes are
 * kept even past an hour; agent turns are far shorter than that in practice.
 */
function formatProcessDuration(
  durationMs: number | undefined,
  t: TFunction,
): string | null {
  if (
    typeof durationMs !== "number" ||
    !Number.isFinite(durationMs) ||
    durationMs < 0
  ) {
    return null;
  }
  const totalSeconds = Math.max(0, Math.round(durationMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const parts: string[] = [];
  if (minutes > 0) {
    parts.push(
      t("chat.durationMinutes", { minutes, defaultValue: "{{minutes}} 分" }),
    );
  }
  if (seconds > 0 || minutes === 0) {
    parts.push(
      t("chat.durationSeconds", { seconds, defaultValue: "{{seconds}} 秒" }),
    );
  }
  return parts.join(" ");
}

/** Foldable thinking + plain tools only (no rich plugin UI). */
function AssistantProcessSummary({
  split,
  statsSplit,
  isStreaming = false,
  isTeam = false,
  onAcpPermissionSelect,
  hideToolMedia = false,
  agentId = null,
}: AssistantProcessSummaryProps) {
  const { t } = useTranslation();
  const [collapseThinking] = useCollapseThinking(isTeam);
  // The answer message only exists once its first visible character lands, so
  // it doubles as "the reply has started".
  const answerStarted = split.answerMessage != null;
  const [expanded, setExpanded] = useState(
    isStreaming && !collapseThinking && !answerStarted,
  );
  const prevStreaming = useRef(isStreaming);
  const prevCollapseThinking = useRef(collapseThinking);
  const { toolCount, thinkingCount } = useMemo(
    () => countProcessStats(statsSplit ?? split),
    [statsSplit, split],
  );
  const liveHint = useMemo(
    () => resolveLiveProcessHint(split, isStreaming, t),
    [split, isStreaming, t],
  );
  // The headline is the outcome, not a call tally: live activity while the
  // process runs, then「已完成，用时 …」once the turn settles.
  const summaryText = useMemo(() => {
    if (liveHint) return null;
    if (isStreaming) {
      return t("chat.processInProgress", { defaultValue: "执行中" });
    }
    const duration = formatProcessDuration(split.answerMessage?.durationMs, t);
    return duration
      ? t("chat.processDoneWithDuration", {
          duration,
          defaultValue: "已完成，用时 {{duration}}",
        })
      : t("chat.processDone", { defaultValue: "已完成" });
  }, [liveHint, isStreaming, split.answerMessage, t]);
  const decisionOnly =
    toolCount === 0 && thinkingCount === 0
      ? split.processSteps.find((step) => step.kind === "decision")
      : undefined;

  // Manual toggles hold until streaming or the display preference changes.
  // History stays collapsed, and generation respects the saved preference.
  // Only collapse when streaming ends — never flicker closed between tool rounds.
  useEffect(() => {
    if (
      prevStreaming.current === isStreaming &&
      prevCollapseThinking.current === collapseThinking
    )
      return;
    const wasStreaming = prevStreaming.current;
    prevStreaming.current = isStreaming;
    prevCollapseThinking.current = collapseThinking;
    if (isStreaming) {
      setExpanded(!collapseThinking);
      return;
    }
    if (wasStreaming) {
      setExpanded(false);
    } else if (collapseThinking) {
      setExpanded(false);
    }
  }, [isStreaming, collapseThinking]);

  // Fold the instant the reply's first character lands — waiting for the whole
  // stream leaves a wall of tool rows above the answer while it types out.
  // One-shot: a user who reopens the fold mid-stream keeps it open.
  const prevAnswerStarted = useRef(answerStarted);
  useEffect(() => {
    if (prevAnswerStarted.current === answerStarted) return;
    prevAnswerStarted.current = answerStarted;
    if (answerStarted && isStreaming) setExpanded(false);
  }, [answerStarted, isStreaming]);

  // The fold body is a capped scroll window (see .processSummaryBody), so new
  // events no longer grow the transcript. Keep the newest row in view while
  // the turn streams, but never fight a user who scrolled up inside the fold.
  const bodyRef = useRef<HTMLDivElement>(null);
  const followNewest = useRef(true);
  useEffect(() => {
    const body = bodyRef.current;
    if (!body || !expanded || !isStreaming || !followNewest.current) return;
    body.scrollTop = body.scrollHeight;
  }, [expanded, isStreaming, split]);

  if (toolCount === 0 && thinkingCount === 0) {
    // While the reply is still coming in, a lone decision would paint its own
    // line and then jump into the tool fold. Wait until the turn settles.
    if (isStreaming) return null;
    return decisionOnly?.kind === "decision" ? (
      <DecisionToolRow notice={decisionOnly.notice} />
    ) : null;
  }

  return (
    <div className={styles.processSummary}>
      <button
        type="button"
        className={cx(
          styles.processSummaryToggle,
          liveHint && styles.processSummaryToggleLive,
        )}
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        aria-busy={liveHint ? true : undefined}
        data-testid="process-summary-toggle"
      >
        <span className={styles.processSummaryText}>
          {liveHint ? (
            <span className={styles.processLiveHint} aria-live="polite">
              <span className={styles.processLiveLabel}>{liveHint}</span>
              <span className={styles.processLiveDots} aria-hidden="true">
                <span className={styles.thinkingDot} />
                <span className={styles.thinkingDot} />
                <span className={styles.thinkingDot} />
              </span>
            </span>
          ) : (
            summaryText
          )}
        </span>
        <ChevronRight
          size={14}
          className={cx(
            styles.processSummaryChevron,
            expanded && styles.processSummaryChevronOpen,
          )}
        />
      </button>
      <SmoothCollapse open={expanded} unmountOnClose>
        <div
          ref={bodyRef}
          className={styles.processSummaryBody}
          data-testid="process-summary-body"
          onScroll={() => {
            const body = bodyRef.current;
            if (!body) return;
            followNewest.current =
              body.scrollHeight - body.scrollTop - body.clientHeight <=
              FOLLOW_BOTTOM_SLACK_PX;
          }}
        >
          {split.processSteps.map((step, idx) =>
            step.kind === "decision" ? (
              <DecisionToolRow key="decision" notice={step.notice} />
            ) : step.kind === "thinking" ? (
              <ProcessThinkingBlock
                key={`${step.item.messageId}-thinking-${idx}`}
                item={step.item}
                isTurnStreaming={isStreaming}
              />
            ) : (
              <div key={step.message.id} className={styles.processToolItem}>
                {step.message.toolData && (
                  <ToolDetailsInline
                    toolData={step.message.toolData}
                    isStreaming={
                      step.message.status === "streaming" && isStreaming
                    }
                    onAcpPermissionSelect={onAcpPermissionSelect}
                    hideMediaPreview={hideToolMedia}
                    agentId={agentId}
                  />
                )}
              </div>
            ),
          )}
        </div>
      </SmoothCollapse>
    </div>
  );
}

export default memo(AssistantProcessSummary);
