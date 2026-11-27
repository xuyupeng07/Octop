import {
  memo,
  useMemo,
  useState,
  useCallback,
  useRef,
  useEffect,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import { Image, Tooltip } from "antd";
import { message as antMessage } from "@/utils/antdMessage";

import Markdown from "../../../components/Markdown/LazyMarkdown";
import {
  Copy,
  Check,
  RotateCcw,
  Pencil,
  Undo2,
  Volume2,
  Settings,
  GitFork,
  PanelRight,
  ThumbsUp,
  ThumbsDown,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import cx from "classnames";
import type { ChatAttachment, ChatMessage } from "../hooks/useChat";
import UserMessageComposerTags, {
  hasUserComposerTags,
  type ComposerTagLookups,
} from "./UserMessageComposerTags";
import { deriveMessageContent } from "../utils/messageContent";
import {
  readMessageFeedback,
  writeMessageFeedback,
  type MessageFeedback,
} from "../utils/messageFeedback";
import { inferKindFromNameAndMime } from "../utils/chatAttachments";
import { ChatMediaPlayer } from "./ChatMediaPlayer";
import { useAuthImageSrc } from "../../../hooks/useAuthImageSrc";
import {
  agentAttachmentAccessUrl,
  isDataUrl,
  workspacePathFromAccessUrl,
} from "../../../utils/toolMediaBlocks";
import { isImeComposing } from "../../../utils/ime";
import { formatMessageTime } from "../../../utils/formatMessageTime";
import { copyText } from "../../../utils/copyText";
import { useServerTimezone } from "../../../hooks/useServerTimezone";
import { useVoiceOutputContext } from "../../../context/VoiceOutputContext";
import { prepareSpeechText } from "../../../utils/plainTextForSpeech";
import {
  chatStreamErrorAction,
  formatChatStreamError,
  isChatStreamError,
} from "../../../utils/chatStreamError";
import { MessageFileCard } from "./MessageFileCard";
import AskQuestionCard from "./AskQuestionCard";
import {
  ConnectorAuthAction,
  isConnectorAuthError,
} from "./ConnectorAuthAction";
import HitlApprovalCard from "./HitlApprovalCard";
import { managedRunnerId } from "../../Experts/components/ManagedAvatarMark";
import { incomingShareProps } from "../../../components/SharedResourceBadge";
import MessageSender, { ExpertMessageAvatar } from "./MessageSender";
import { useCurrentUser } from "../../../hooks/useCurrentUser";
import { useAgent } from "../../../context/AgentContext";
import {
  isTeamAgent,
  isTeamHostSpeaker as isTeamHostSpeakerId,
} from "../../../utils/teamAgent";
import { rewritePeerSpeakerId } from "../../../utils/remoteExpert";
import { accountDisplayName } from "../utils/accountDisplayName";
import { ProfileAvatar } from "../../Admin/Users/ProfileAvatar";
import {
  extractAskQuestions,
  isAskHitl,
  type HitlDecisionHandler,
} from "../../../api/types/hitl";
import styles from "../index.module.less";
import {
  DefaultToolRenderer,
  builtinPluginHost,
  createPluginUiHost,
  parseOctopToolOutput,
  resolvePluginUiData,
  resolveToolRenderer,
  useToolRendererVersion,
  type ToolRenderProps,
  type ToolRenderStatus,
} from "../../../plugins/toolRenderers";
import { BuiltinOctopUiFallback } from "../../../plugins/toolRenderers/builtin/BuiltinOctopUiFallback";
import { ToolUiErrorBoundary } from "../../../plugins/toolRenderers/ToolUiErrorBoundary";
import { remotePluginUiUnavailable } from "../../../plugins/toolRenderers/remotePluginUi";
import {
  lookupPluginIdForTool,
  useToolPluginIndexVersion,
} from "../../../plugins/toolRenderers/toolPluginIndex";
import { useChatToolDock } from "../ChatToolDockContext";
import { useChatFilePreview } from "../ChatFilePreviewContext";
import { useToolUiDockButtonStyle } from "../hooks/useToolUiDockButtonStyle";
import type { ParsedToolOutput } from "../../../plugins/toolRenderers/types";
import type { ToolRendererRegistration } from "../../../plugins/toolRenderers/types";

interface MessageBubbleProps {
  message: ChatMessage;
  agentId?: string | null;
  composerLookups?: ComposerTagLookups;
  onRegenerate?: (messageId: string) => void;
  /** Turn off streamed token usage then retry (invalid_request / MindIE). */
  onDisableStreamUsage?: () => Promise<boolean>;
  onEditUserMessage?: (messageId: string, newText: string) => void;
  onWithdrawSteer?: (messageId: string) => void;
  onForkAssistantMessage?: (messageId: string) => void;
  forkDisabled?: boolean;
  forkDisabledHint?: string;
  onHitlDecision?: HitlDecisionHandler;

  /** When true, the outer bubble uses reduced spacing (part of a group). */
  compact?: boolean;
  /** Position within an assistant group — controls border-radius & meta visibility. */
  groupPosition?: "first" | "middle" | "last" | "only";
  /** Assistant avatar. Hide when the turn already shows one on the process row. */
  showAvatar?: boolean;
  onRunShellCommand?: (code: string) => void;
  shellCommandDisabled?: boolean;
  shellCommandDisabledTitle?: string;
}

function formatElapsedSeconds(durationMs: number | undefined): string | null {
  if (
    typeof durationMs !== "number" ||
    !Number.isFinite(durationMs) ||
    durationMs < 0
  ) {
    return null;
  }
  const seconds = durationMs / 1000;
  return seconds < 10 ? seconds.toFixed(1) : String(Math.round(seconds));
}

function formatErrorDebugTags(errorInfo: ChatMessage["errorInfo"]): string[] {
  if (!errorInfo) return [];

  const parts: string[] = [];
  if (errorInfo.code) {
    parts.push(`code: ${errorInfo.code}`);
  }
  if (errorInfo.source) {
    parts.push(`source: ${errorInfo.source}`);
  }
  if (typeof errorInfo.status_code === "number") {
    parts.push(`HTTP ${errorInfo.status_code}`);
  }
  if (errorInfo.retryable) {
    parts.push("retryable");
  }
  return parts;
}

/**
 * A single image that:
 * - For authenticated API URLs: fetches with auth header and converts to blob URL.
 * - For data URLs: converts to blob URL so preview/download works reliably.
 * - For signed agent file URLs: auto-refreshes on load failure.
 */
function RefreshableImage({
  url,
  filename,
  workspacePath,
  mediaType,
  idx,
  agentId,
}: {
  url: string;
  filename?: string;
  workspacePath?: string;
  mediaType?: string;
  idx: number;
  agentId?: string | null;
}) {
  const { t } = useTranslation();
  const resolvedUrl = useMemo(() => {
    if (url && !url.startsWith("workspace://")) return url;
    const path =
      workspacePath ||
      (url.startsWith("workspace://")
        ? url.slice("workspace://".length).replace(/^\/+/, "")
        : "") ||
      workspacePathFromAccessUrl(url);
    if (path && agentId) {
      return agentAttachmentAccessUrl(agentId, path, mediaType);
    }
    return url;
  }, [url, workspacePath, agentId, mediaType]);
  const { src, loadState, setSrc } = useAuthImageSrc(resolvedUrl, filename);
  const retried = useRef(false);

  const handleError = useCallback(() => {
    if (retried.current) return;
    retried.current = true;

    if (isDataUrl(resolvedUrl)) return;

    const path = workspacePath || workspacePathFromAccessUrl(resolvedUrl);
    if (!path || !agentId) return;

    setSrc(agentAttachmentAccessUrl(agentId, path, mediaType));
  }, [resolvedUrl, agentId, workspacePath, mediaType, setSrc]);

  if (loadState === "loading") {
    return (
      <div
        aria-hidden
        style={{
          width: 300,
          height: 300,
          backgroundColor: "#f0f0f0",
          borderRadius: 8,
        }}
      />
    );
  }

  if (loadState === "error" || !src) {
    return (
      <div
        style={{
          width: 300,
          height: 300,
          backgroundColor: "#fff1f0",
          borderRadius: 8,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "#cf1322",
          fontSize: 12,
        }}
      >
        {t("chat.imageLoadFailed")}
      </div>
    );
  }

  return (
    <Image
      key={`${src}-${idx}`}
      src={src}
      alt={filename || `image-${idx}`}
      className={styles.messageImage}
      width="auto"
      style={{
        maxWidth: 300,
        maxHeight: 300,
        borderRadius: 8,
        objectFit: "contain",
      }}
      onError={handleError}
    />
  );
}

function ImageGallery({
  images,
  agentId,
}: {
  images: Array<{
    url: string;
    filename?: string;
    workspacePath?: string;
    mediaType?: string;
  }>;
  agentId?: string | null;
}) {
  if (!images || images.length === 0) return null;

  return (
    <div className={styles.messageImages}>
      <Image.PreviewGroup>
        {images.map((img, idx) => (
          <RefreshableImage
            key={`${img.url}-${idx}`}
            url={img.url}
            filename={img.filename}
            workspacePath={img.workspacePath}
            mediaType={img.mediaType}
            idx={idx}
            agentId={agentId}
          />
        ))}
      </Image.PreviewGroup>
    </div>
  );
}

function FileAttachmentList({
  files,
  agentId,
}: {
  files: ChatAttachment[];
  agentId?: string | null;
}) {
  if (!files || files.length === 0) return null;

  return (
    <div className={styles.messageFiles}>
      {files.map((file, idx) => (
        <MessageFileCard
          key={`${file.url}-${idx}`}
          url={file.url}
          filename={file.filename}
          agentId={agentId}
          workspacePath={file.workspacePath}
        />
      ))}
    </div>
  );
}

function MsgActionButton({
  label,
  className,
  onClick,
  disabled,
  pressed,
  children,
}: {
  label: string;
  className?: string;
  onClick?: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  disabled?: boolean;
  /** Toggle state for feedback buttons. */
  pressed?: boolean;
  children: ReactNode;
}) {
  return (
    <Tooltip title={label} placement="bottom" mouseEnterDelay={0.3}>
      <span className={styles.msgActionTooltipWrap}>
        <button
          className={className}
          onClick={onClick}
          disabled={disabled}
          type="button"
          aria-label={label}
          aria-pressed={pressed}
        >
          {children}
        </button>
      </span>
    </Tooltip>
  );
}

function CopyButton({
  text,
  iconSize = 14,
}: {
  text: string;
  iconSize?: number;
}) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(async () => {
    if (!text) return;
    const ok = await copyText(text);
    if (!ok) {
      antMessage.error(t("common.copyFailed"));
      return;
    }
    setCopied(true);
    antMessage.success(t("common.copied"));
    setTimeout(() => setCopied(false), 2000);
  }, [text, t]);

  return (
    <MsgActionButton
      label={t("common.copy", "复制")}
      className={styles.msgCopyBtn}
      onClick={handleCopy}
    >
      {copied ? <Check size={iconSize} /> : <Copy size={iconSize} />}
    </MsgActionButton>
  );
}

function FeedbackButtons({ messageId }: { messageId: string }) {
  const { t } = useTranslation();
  const [feedback, setFeedback] = useState<MessageFeedback | null>(() =>
    readMessageFeedback(messageId),
  );

  const vote = useCallback(
    (next: MessageFeedback) => {
      const value = feedback === next ? null : next;
      setFeedback(value);
      writeMessageFeedback(messageId, value);
    },
    [feedback, messageId],
  );

  return (
    <>
      <MsgActionButton
        label={t("chat.like", "有帮助")}
        className={cx(
          styles.msgActionBtn,
          feedback === "up" && styles.msgActionBtnActive,
        )}
        onClick={() => vote("up")}
        pressed={feedback === "up"}
      >
        <ThumbsUp
          size={16}
          fill={feedback === "up" ? "currentColor" : "none"}
        />
      </MsgActionButton>
      <MsgActionButton
        label={t("chat.dislike", "没帮助")}
        className={cx(
          styles.msgActionBtn,
          feedback === "down" && styles.msgActionBtnDanger,
        )}
        onClick={() => vote("down")}
        pressed={feedback === "down"}
      >
        <ThumbsDown
          size={16}
          fill={feedback === "down" ? "currentColor" : "none"}
        />
      </MsgActionButton>
    </>
  );
}

function canDockToolUi(
  registration: ToolRendererRegistration | null,
  parsed: ParsedToolOutput,
): boolean {
  if (parsed.octopUi) return true;
  return (
    registration != null &&
    registration.id !== "default" &&
    registration.pluginId !== "builtin"
  );
}

function toolUiDockLabel(
  toolData: NonNullable<ChatMessage["toolData"]>,
): string {
  return toolData.displayName?.trim() || toolData.name?.trim() || "Tool";
}

export function ToolDetailsInline({
  toolData,
  isStreaming,
  onAcpPermissionSelect,
  hideMediaPreview = false,
  agentId = null,
  forceInline = false,
}: {
  toolData: NonNullable<ChatMessage["toolData"]>;
  isStreaming: boolean;
  onAcpPermissionSelect?: (message: string) => void;
  hideMediaPreview?: boolean;
  agentId?: string | null;
  /** When true, skip dock attach / placeholder (full renderer in side panel). */
  forceInline?: boolean;
}) {
  const { t } = useTranslation();
  const toolDock = useChatToolDock();
  // Plugin UIs load async after mount — bump forces resolve() to re-run.
  const rendererVersion = useToolRendererVersion();
  useToolPluginIndexVersion();
  const parsed = useMemo(
    () => parseOctopToolOutput(toolData.output),
    [toolData.output],
  );
  // Offloaded octop_ui payloads: explicit data wins; data_ref → artifact.
  const resolvedData = useMemo(
    () => resolvePluginUiData(parsed, toolData.artifact, toolData.output),
    [parsed, toolData.artifact, toolData.output],
  );
  const pluginId =
    toolData.pluginId ?? lookupPluginIdForTool(toolData.name) ?? "builtin";

  const registration = useMemo(
    () =>
      resolveToolRenderer({
        toolName: toolData.name,
        pluginId: pluginId === "builtin" ? null : pluginId,
        parsed,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rendererVersion invalidates registry lookups
    [toolData.name, pluginId, parsed, rendererVersion],
  );

  const status: ToolRenderStatus = toolData.errorCode
    ? "error"
    : toolData.output !== undefined
    ? "done"
    : "running";

  let args: unknown = toolData.arguments;
  if (typeof toolData.arguments === "string") {
    try {
      args = JSON.parse(toolData.arguments);
    } catch {
      args = toolData.arguments;
    }
  }

  const props: ToolRenderProps = {
    pluginId: registration?.pluginId ?? pluginId,
    toolName: toolData.name ?? "",
    displayName: toolData.displayName,
    callId: toolData.callId,
    status,
    args,
    data: resolvedData,
    textFallback: parsed.text,
    host:
      registration && registration.pluginId !== "builtin"
        ? createPluginUiHost(registration.pluginId)
        : builtinPluginHost,
    output: toolData.output,
    isStreaming,
    hideMediaPreview,
    onAcpPermissionSelect,
    agentId,
  };

  const dockable = canDockToolUi(registration ?? null, parsed);
  const callId = toolData.callId;
  const isDocked =
    !forceInline &&
    dockable &&
    !!callId &&
    (toolDock?.isToolUiDocked(callId) ?? false);

  const showDockButton =
    !forceInline && !isDocked && dockable && !!callId && !!toolDock;
  const { wrapRef, buttonStyle } = useToolUiDockButtonStyle(showDockButton, [
    toolData.output,
    registration?.id,
    rendererVersion,
  ]);

  const openInDock = useCallback(() => {
    if (!callId || !toolDock) return;
    toolDock.openToolUiPanel({
      callId,
      title: toolUiDockLabel(toolData),
      toolName: toolData.name,
    });
  }, [callId, toolData, toolDock]);

  const dockActions = showDockButton ? (
    <div className={styles.toolUiDockActions} style={buttonStyle}>
      <Tooltip title={t("chat.openToolUiInDock", "Open in side panel")}>
        <button
          type="button"
          className={styles.toolUiDockBtn}
          onClick={openInDock}
          aria-label={t("chat.openToolUiInDock", "Open in side panel")}
        >
          <PanelRight size={14} strokeWidth={2} aria-hidden />
        </button>
      </Tooltip>
    </div>
  ) : null;

  if (isDocked) {
    return (
      <button
        type="button"
        className={styles.toolUiDockPlaceholder}
        onClick={() => toolDock?.focusToolUiPanel(callId!)}
        title={t("chat.toolUiDockedOpen", "Open side panel")}
      >
        <PanelRight size={16} strokeWidth={2} aria-hidden />
        <span className={styles.toolUiDockPlaceholderTitle}>
          {toolUiDockLabel(toolData)}
        </span>
        <span className={styles.toolUiDockPlaceholderHint}>
          {t("chat.toolUiDockedHint", "Moved to side panel")}
        </span>
      </button>
    );
  }

  if (registration && registration.id !== "default") {
    const Comp = registration.component;
    return (
      <div
        ref={wrapRef}
        data-octop-tool-renderer=""
        className={styles.toolUiRendererWrap}
      >
        <ToolUiErrorBoundary propsForFallback={props}>
          <Comp {...props} />
        </ToolUiErrorBoundary>
        {dockActions}
      </div>
    );
  }

  // Structured plugin envelope without a loaded custom renderer — still show a card.
  if (parsed.octopUi) {
    const annotateMissingPlugin = remotePluginUiUnavailable({
      agentId,
      toolName: toolData.name,
      hasOctopUi: true,
    });
    return (
      <div
        ref={wrapRef}
        data-octop-tool-renderer=""
        className={styles.toolUiRendererWrap}
      >
        <BuiltinOctopUiFallback
          {...props}
          annotateMissingPlugin={annotateMissingPlugin}
        />
        {dockActions}
      </div>
    );
  }

  return (
    <div data-octop-tool-renderer="">
      <DefaultToolRenderer {...props} />
    </div>
  );
}

function MessageBubble({
  message,
  agentId = null,
  composerLookups,
  onRegenerate,
  onDisableStreamUsage,
  onEditUserMessage,
  onWithdrawSteer,
  onForkAssistantMessage,
  forkDisabled,
  forkDisabledHint,
  onHitlDecision,
  compact,
  groupPosition = "only",
  showAvatar = true,
  onRunShellCommand,
  shellCommandDisabled,
  shellCommandDisabledTitle,
}: MessageBubbleProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const serverTimezone = useServerTimezone();
  const user = useCurrentUser();
  const isOwnMessage =
    message.author == null ||
    (user != null && message.author.userId === user.id);
  const authorName = accountDisplayName(
    isOwnMessage
      ? user
      : {
          display_name: message.author?.displayName,
          username: message.author?.username,
        },
  );
  const userAvatarUrl = isOwnMessage
    ? user?.avatar_url
    : message.author?.avatarUrl;
  const userAvatarIcon = isOwnMessage
    ? user?.avatar_icon
    : message.author?.avatarIcon;
  const { agents, activeAgent } = useAgent();
  const filePreview = useChatFilePreview();
  const isTeamRoom = isTeamAgent(activeAgent);
  const speakerId =
    rewritePeerSpeakerId(
      activeAgent?.agent_id,
      message.speakerAgentId || agentId,
    ) ||
    message.speakerAgentId ||
    agentId;
  const isTeamHostSpeaker = isTeamHostSpeakerId(
    isTeamRoom,
    speakerId,
    activeAgent?.agent_id,
  );
  const expert = useMemo(
    () =>
      (speakerId && agents.find((item) => item.agent_id === speakerId)) ||
      (isTeamHostSpeaker || !isTeamRoom ? activeAgent : undefined),
    [speakerId, agents, activeAgent, isTeamHostSpeaker, isTeamRoom],
  );
  const avatarTooltip = isTeamHostSpeaker
    ? t("chat.teamHostHover", { name: activeAgent?.name || expert?.name || "" })
    : expert?.name;
  const avatarProfileId = isTeamHostSpeaker ? activeAgent?.agent_id : speakerId;
  const userName = authorName || accountDisplayName(user);

  const [isEditing, setIsEditing] = useState(false);
  const [editText, setEditText] = useState(message.content);
  const editTextareaRef = useRef<HTMLTextAreaElement>(null);

  const { speakingId, speak } = useVoiceOutputContext();

  const handleEditSubmit = useCallback(() => {
    if (onEditUserMessage && editText.trim()) {
      onEditUserMessage(message.id, editText.trim());
    }
    setIsEditing(false);
  }, [onEditUserMessage, message.id, editText]);

  const handleEditCancel = useCallback(() => {
    setEditText(message.content);
    setIsEditing(false);
  }, [message.content]);

  // Grow the edit box with content so short/long messages both feel usable.
  useEffect(() => {
    if (!isEditing) return;
    const el = editTextareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(Math.max(el.scrollHeight, 120), 360)}px`;
  }, [isEditing, editText]);
  // Turn latency only — token/cache counts are deliberately not shown.
  const elapsedText = formatElapsedSeconds(message.durationMs);
  const usageLine = elapsedText
    ? [t("chatUsage.elapsed", { seconds: elapsedText })]
    : [];
  const errorDebugTags = useMemo(
    () => formatErrorDebugTags(message.errorInfo),
    [message.errorInfo],
  );

  const { textContent } = useMemo(
    () => deriveMessageContent(message),
    [message],
  );
  const speechText = useMemo(
    () => prepareSpeechText(textContent),
    [textContent],
  );

  if (message.hitlData) {
    const actions = message.hitlData.action_requests ?? [];
    const hitlStatus = message.hitlData.status ?? "pending";
    if (isAskHitl(actions)) {
      // Recoverable pending questions stay in ChatPage's composer dock.
      // Reconstructed history without pending_id stays in the transcript.
      if (hitlStatus === "pending" && message.hitlData.pending_id) return null;
      const questions = extractAskQuestions(actions);
      return (
        <div
          className={cx(
            styles.messageBubble,
            styles.assistantBubble,
            compact && styles.compactBubble,
          )}
        >
          <div className={styles.bubbleContent}>
            <AskQuestionCard questions={questions} status={hitlStatus} />
          </div>
        </div>
      );
    }
    return (
      <div
        className={cx(
          styles.messageBubble,
          styles.assistantBubble,
          compact && styles.compactBubble,
        )}
      >
        <div className={styles.bubbleContent}>
          <HitlApprovalCard
            actions={actions}
            status={hitlStatus}
            resolution={message.hitlData.resolution}
            pendingId={message.hitlData.pending_id}
            speakerName={
              isTeamRoom && !isTeamHostSpeaker ? expert?.name : undefined
            }
            onDecision={onHitlDecision}
          />
        </div>
      </div>
    );
  }

  const isUser = message.role === "user";
  const showUserComposerTags =
    isUser && !isEditing && hasUserComposerTags(message.composerContext);
  const isStreaming = message.status === "streaming";
  const hasToolData = !!message.toolData;
  const isError =
    message.status === "error" ||
    (!isUser && !hasToolData && isChatStreamError(textContent));
  const errorSource = isError
    ? message.errorInfo?.message?.trim() || textContent
    : textContent;
  const errorBodyText = isError
    ? formatChatStreamError(errorSource, t)
    : textContent;
  const errorAction = isError ? chatStreamErrorAction(errorSource) : null;
  const connectorAuthError =
    isError && isConnectorAuthError(message.errorInfo?.code, errorSource);
  const attachments = message.attachments || [];
  const imageAttachments = attachments.filter(
    (attachment) =>
      inferKindFromNameAndMime(
        attachment.mediaType,
        attachment.filename,
        attachment.kind,
      ) === "image",
  );
  const videoAttachments = attachments.filter(
    (attachment) =>
      inferKindFromNameAndMime(
        attachment.mediaType,
        attachment.filename,
        attachment.kind,
      ) === "video",
  );
  const audioAttachments = attachments.filter(
    (attachment) =>
      inferKindFromNameAndMime(
        attachment.mediaType,
        attachment.filename,
        attachment.kind,
      ) === "audio",
  );
  const fileAttachments = attachments.filter(
    (attachment) =>
      inferKindFromNameAndMime(
        attachment.mediaType,
        attachment.filename,
        attachment.kind,
      ) === "file",
  );
  const hasAttachments = attachments.length > 0;

  // Determine if this bubble is at the top/bottom of an assistant group
  const isLastInGroup = groupPosition === "last" || groupPosition === "only";

  // For skip-render checks: answer bubble only shows text and attachments.
  // An error still renders its box when the body is only a title.
  if (!isUser && !isError && !textContent && !hasAttachments) {
    return null;
  }

  if (
    !isUser &&
    !isError &&
    !hasAttachments &&
    textContent &&
    !textContent.trim()
  ) {
    return null;
  }

  // Build group position CSS class for assistant bubble styling
  const groupCls =
    !isUser && !isError
      ? groupPosition === "first"
        ? styles.groupFirst
        : groupPosition === "middle"
        ? styles.groupMiddle
        : groupPosition === "last"
        ? styles.groupLast
        : ""
      : "";

  const showSender =
    (isUser || groupPosition === "first" || groupPosition === "only") &&
    (isUser || showAvatar);
  const showAssistantActions =
    !isUser &&
    !isStreaming &&
    !hasToolData &&
    Boolean(textContent || onRegenerate || onForkAssistantMessage);
  const showMetaRow =
    isLastInGroup &&
    !hasToolData &&
    (message.timestamp > 0 ||
      usageLine.length > 0 ||
      showAssistantActions ||
      (isUser &&
        !isEditing &&
        Boolean(message.content || onEditUserMessage || message.steerPending)));
  const senderAvatar = !showSender ? null : isUser ? (
    <Tooltip title={userName || undefined} mouseEnterDelay={0.35}>
      <MessageSender
        name={userName}
        avatar={
          <ProfileAvatar
            url={userAvatarUrl}
            icon={userAvatarIcon}
            kind="user"
            className={styles.msgUserAvatar}
          />
        }
      />
    </Tooltip>
  ) : expert || avatarProfileId ? (
    <ExpertMessageAvatar
      name={expert?.name || avatarProfileId}
      color={expert?.color}
      iconName={expert?.icon_name}
      iconUrl={expert?.icon_url}
      tooltip={avatarTooltip}
      profileAgentId={avatarProfileId}
      managedRunner={managedRunnerId(expert)}
      {...incomingShareProps(expert)}
    />
  ) : null;

  return (
    <div
      className={cx(
        styles.messageBubble,
        isUser ? styles.userBubble : styles.assistantBubble,
        showUserComposerTags && styles.userBubbleWithTags,
        isError && styles.errorBubble,
        compact && styles.compactBubble,
      )}
    >
      {!isUser && senderAvatar ? (
        <div className={styles.avatarCol}>{senderAvatar}</div>
      ) : null}
      {showUserComposerTags ? (
        <UserMessageComposerTags
          context={message.composerContext}
          lookups={composerLookups}
        />
      ) : null}
      <div className={styles.bubbleContent}>
        {isUser ? (
          <div className={styles.userMsgRow}>
            <div className={styles.userMsgColumn}>
              {isEditing ? (
                <div className={styles.editArea}>
                  <textarea
                    ref={editTextareaRef}
                    className={styles.editTextarea}
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                    autoFocus
                    rows={4}
                    onKeyDown={(e) => {
                      if (isImeComposing(e)) return;
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        handleEditSubmit();
                      }
                      if (e.key === "Escape") handleEditCancel();
                    }}
                  />
                  <div className={styles.editActions}>
                    <button
                      className={styles.editSaveBtn}
                      onClick={handleEditSubmit}
                      type="button"
                    >
                      {t("common.save", "保存并重新发送")}
                    </button>
                    <button
                      className={styles.editCancelBtn}
                      onClick={handleEditCancel}
                      type="button"
                    >
                      {t("common.cancel", "取消")}
                    </button>
                  </div>
                </div>
              ) : (
                <div className={styles.userText}>
                  {imageAttachments.length > 0 && (
                    <ImageGallery images={imageAttachments} agentId={agentId} />
                  )}
                  {videoAttachments.length > 0 && (
                    <div className={styles.messageMediaList}>
                      {videoAttachments.map((attachment, idx) => (
                        <ChatMediaPlayer
                          key={`${attachment.url}-${idx}`}
                          url={attachment.url}
                          filename={attachment.filename}
                          workspacePath={attachment.workspacePath}
                          mediaType={attachment.mediaType}
                          kind="video"
                          agentId={agentId}
                        />
                      ))}
                    </div>
                  )}
                  {audioAttachments.length > 0 && (
                    <div className={styles.messageMediaList}>
                      {audioAttachments.map((attachment, idx) => (
                        <ChatMediaPlayer
                          key={`${attachment.url}-${idx}`}
                          url={attachment.url}
                          filename={attachment.filename}
                          workspacePath={attachment.workspacePath}
                          mediaType={attachment.mediaType}
                          kind="audio"
                          agentId={agentId}
                        />
                      ))}
                    </div>
                  )}
                  {fileAttachments.length > 0 && (
                    <FileAttachmentList
                      files={fileAttachments}
                      agentId={agentId}
                    />
                  )}
                  {message.content && <div>{message.content}</div>}
                </div>
              )}
            </div>
          </div>
        ) : (
          <>
            {isError ? (
              <div className={styles.errorMessageBox}>
                <div className={styles.errorMessageHeader}>
                  <span className={styles.errorMessageIcon}>⚠</span>
                  <span className={styles.errorMessageTitle}>
                    {t("chat.errorOccurred", "出现错误")}
                  </span>
                </div>
                {errorBodyText && (
                  <div className={styles.errorMessageBody}>{errorBodyText}</div>
                )}
                {errorDebugTags.length > 0 && (
                  <div className={styles.errorDebugRow}>
                    {errorDebugTags.map((tag) => (
                      <span key={tag} className={styles.errorDebugTag}>
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
                {(errorAction || onRegenerate || connectorAuthError) && (
                  <div className={styles.errorActionRow}>
                    {connectorAuthError ? (
                      <ConnectorAuthAction
                        details={message.errorInfo?.details}
                        onAuthorized={
                          onRegenerate
                            ? () => onRegenerate(message.id)
                            : undefined
                        }
                      />
                    ) : null}
                    {errorAction?.fix === "disable_stream_usage" &&
                    onDisableStreamUsage ? (
                      <button
                        className={styles.errorRetryBtn}
                        onClick={() => {
                          void onDisableStreamUsage().then((ok) => {
                            if (ok) onRegenerate?.(message.id);
                          });
                        }}
                        type="button"
                      >
                        <RotateCcw size={13} />
                        {t(errorAction.labelKey)}
                      </button>
                    ) : errorAction ? (
                      <button
                        className={styles.errorConfigBtn}
                        onClick={() => navigate(errorAction.path)}
                        type="button"
                      >
                        <Settings size={13} />
                        {t(errorAction.labelKey)}
                      </button>
                    ) : null}
                    {onRegenerate && (
                      <button
                        className={styles.errorRetryBtn}
                        onClick={() => onRegenerate(message.id)}
                        type="button"
                      >
                        <RotateCcw size={13} />
                        {t("chat.retry", "重试")}
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className={cx(styles.assistantText, groupCls)}>
                {imageAttachments.length > 0 && (
                  <ImageGallery images={imageAttachments} agentId={agentId} />
                )}
                {videoAttachments.length > 0 && (
                  <div className={styles.messageMediaList}>
                    {videoAttachments.map((attachment, idx) => (
                      <ChatMediaPlayer
                        key={`${attachment.url}-${idx}`}
                        url={attachment.url}
                        filename={attachment.filename}
                        workspacePath={attachment.workspacePath}
                        mediaType={attachment.mediaType}
                        kind="video"
                        agentId={agentId}
                      />
                    ))}
                  </div>
                )}
                {audioAttachments.length > 0 && (
                  <div className={styles.messageMediaList}>
                    {audioAttachments.map((attachment, idx) => (
                      <ChatMediaPlayer
                        key={`${attachment.url}-${idx}`}
                        url={attachment.url}
                        filename={attachment.filename}
                        workspacePath={attachment.workspacePath}
                        mediaType={attachment.mediaType}
                        kind="audio"
                        agentId={agentId}
                      />
                    ))}
                  </div>
                )}
                {fileAttachments.length > 0 && (
                  <FileAttachmentList
                    files={fileAttachments}
                    agentId={agentId}
                  />
                )}
                {textContent && (
                  <Markdown
                    content={textContent}
                    isStreaming={isStreaming}
                    agentId={speakerId}
                    onOpenArtifact={
                      filePreview
                        ? (target) =>
                            filePreview.openFilePreview(
                              target.relPath,
                              target.agentId,
                            )
                        : undefined
                    }
                    onRunShellCommand={onRunShellCommand}
                    shellCommandDisabled={shellCommandDisabled}
                    shellCommandDisabledTitle={shellCommandDisabledTitle}
                  />
                )}
              </div>
            )}
          </>
        )}
        {/* Meta row: last-in-group only. Assistant actions lead; time/usage trail. */}
        {showMetaRow && (
          <div
            className={cx(styles.msgMetaRow, isUser && styles.msgMetaRowRight)}
          >
            {isUser ? (
              <>
                {!isEditing &&
                  (message.content ||
                    onEditUserMessage ||
                    message.steerPending) && (
                    <div className={styles.userMsgActions} role="group">
                      {message.content ? (
                        <CopyButton text={message.content} />
                      ) : null}
                      {onWithdrawSteer && message.steerPending ? (
                        <MsgActionButton
                          label={t("chat.steer.withdraw")}
                          className={styles.msgActionBtn}
                          onClick={() => onWithdrawSteer(message.id)}
                        >
                          <Undo2 size={14} />
                        </MsgActionButton>
                      ) : null}
                      {onEditUserMessage ? (
                        <MsgActionButton
                          label={t("common.edit")}
                          className={styles.msgActionBtn}
                          onClick={() => {
                            setEditText(message.content);
                            setIsEditing(true);
                          }}
                        >
                          <Pencil size={14} />
                        </MsgActionButton>
                      ) : null}
                    </div>
                  )}
                {message.timestamp > 0 && (
                  <div className={cx(styles.msgTime, styles.msgTimeRight)}>
                    {formatMessageTime(message.timestamp, serverTimezone)}
                  </div>
                )}
              </>
            ) : (
              <>
                {showAssistantActions ? (
                  <div className={styles.assistantMsgActions} role="group">
                    {!isError && textContent ? (
                      <CopyButton text={textContent} iconSize={16} />
                    ) : null}
                    {!isError && textContent ? (
                      <FeedbackButtons messageId={message.id} />
                    ) : null}
                    {!isError && speechText ? (
                      <MsgActionButton
                        label={t("voice.readAloud", "朗读")}
                        className={cx(
                          styles.msgActionBtn,
                          speakingId === message.id &&
                            styles.msgActionBtnActive,
                        )}
                        onClick={(e) => {
                          e.stopPropagation();
                          speak(message.id, textContent);
                        }}
                      >
                        <Volume2 size={16} />
                      </MsgActionButton>
                    ) : null}
                    {onRegenerate ? (
                      <MsgActionButton
                        label={t("chat.regenerate", "重新生成")}
                        className={styles.msgActionBtn}
                        onClick={() => onRegenerate(message.id)}
                      >
                        <RotateCcw size={16} />
                      </MsgActionButton>
                    ) : null}
                    {onForkAssistantMessage ? (
                      <MsgActionButton
                        label={
                          forkDisabled && forkDisabledHint
                            ? forkDisabledHint
                            : t("chat.forkFromHere")
                        }
                        className={styles.msgActionBtn}
                        onClick={() => onForkAssistantMessage(message.id)}
                        disabled={forkDisabled}
                      >
                        <GitFork size={16} />
                      </MsgActionButton>
                    ) : null}
                  </div>
                ) : null}
                {(message.timestamp > 0 || usageLine.length > 0) && (
                  <div className={styles.assistantMsgMeta}>
                    {usageLine.length > 0 ? (
                      <span className={styles.msgUsage}>
                        {usageLine.join(" / ")}
                      </span>
                    ) : null}
                    {message.timestamp > 0 ? (
                      <span className={styles.msgTime}>
                        {formatMessageTime(message.timestamp, serverTimezone)}
                      </span>
                    ) : null}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
      {isUser && senderAvatar ? (
        <div className={styles.avatarCol}>{senderAvatar}</div>
      ) : null}
    </div>
  );
}

export default memo(MessageBubble);
