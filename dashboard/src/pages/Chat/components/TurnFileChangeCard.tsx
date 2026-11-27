import { useMemo, useState } from "react";
import { ChevronRight, Download, FilePen } from "lucide-react";
import { useTranslation } from "react-i18next";
import cx from "classnames";
import { useChatFilePreview } from "../ChatFilePreviewContext";
import { downloadAuthFile } from "../../../components/AuthFileDownloadLink";
import { isDeliverablePath } from "../../../utils/artifactLinks";
import { workspaceDownloadUrl } from "../../../utils/toolMediaBlocks";
import { isWriteToolName } from "../constants";
import { collectChatFilePaths } from "../hooks/useChatFileDetection";
import type { ChatMessage } from "../hooks/useChat";
import { message as antMessage } from "@/utils/antdMessage";
import {
  fileChangeChipLabel,
  summarizeTurnFileChanges,
  type TurnFileChange,
} from "../utils/turnFileChanges";
import styles from "../index.module.less";

const FILE_CHANGE_PREVIEW = 4;

/**
 * Files this reply wrote or edited, each with its line counts.
 * Choosing a row opens that file in the dock.
 */
export default function TurnFileChangeCard({
  messages,
  agentId,
  onOpenList,
}: {
  messages: ChatMessage[];
  agentId?: string | null;
  onOpenList?: () => void;
}) {
  const { t } = useTranslation();
  const filePreview = useChatFilePreview();
  const [showAll, setShowAll] = useState(false);
  const summary = useMemo(
    () => summarizeTurnFileChanges(messages, agentId),
    [messages, agentId],
  );
  const files = useMemo(
    () => summary.files.filter((file) => isDeliverablePath(file.displayPath)),
    [summary.files],
  );
  const fallbackCount = useMemo(() => {
    const fromPaths = collectChatFilePaths(messages, agentId).length;
    if (fromPaths > 0) return fromPaths;
    return messages.filter((message) => isWriteToolName(message.toolData?.name))
      .length;
  }, [messages, agentId]);

  if (files.length === 0) {
    return (
      <button
        type="button"
        className={styles.openBrowserPrompt}
        onClick={onOpenList}
        aria-label={t("chat.editFileCard", {
          count: Math.max(fallbackCount, 1),
        })}
      >
        <FilePen
          size={16}
          strokeWidth={2}
          className={styles.openBrowserPromptIcon}
          aria-hidden="true"
        />
        <span>
          {t("chat.editFileCard", { count: Math.max(fallbackCount, 1) })}
        </span>
        <ChevronRight
          size={14}
          className={styles.openBrowserPromptArrow}
          aria-hidden="true"
        />
      </button>
    );
  }

  const visible = visibleFileChanges(files, showAll);
  const moreCount = files.length - visible.length;

  return (
    <div className={styles.fileChangeBlock}>
      <div className={styles.fileChangeHeader}>
        <span>{t("chat.turnOutputs", { count: files.length })}</span>
        {onOpenList ? (
          <button
            type="button"
            className={styles.fileChangeHeaderBtn}
            onClick={onOpenList}
          >
            {t("chat.viewAllOutputs")}
            <ChevronRight size={13} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      <ul className={styles.fileChangeList}>
        {visible.map((file) => {
          const showStats =
            file.measured && file.additions + file.deletions > 0;
          const name = fileChangeChipLabel(file.displayPath);
          const owner = file.agentId || agentId || null;
          const filename = file.displayPath.split("/").filter(Boolean).pop();
          return (
            <li
              key={`${file.agentId ?? ""}\0${file.displayPath}`}
              className={styles.fileChangeItem}
            >
              <button
                type="button"
                className={cx(styles.openBrowserPrompt, styles.fileChangeRow)}
                title={file.displayPath}
                onClick={() => {
                  if (filePreview) {
                    filePreview.openFilePreview(file.openPath, file.agentId);
                  } else {
                    onOpenList?.();
                  }
                }}
              >
                <FilePen
                  size={16}
                  strokeWidth={2}
                  className={styles.openBrowserPromptIcon}
                  aria-hidden="true"
                />
                <span className={styles.fileChangeName}>{name}</span>
                {file.pending ? (
                  <span className={styles.fileChangePending}>
                    {t("chat.fileChangePending")}
                  </span>
                ) : null}
                {showStats ? (
                  <span className={styles.fileChangeRowStats}>
                    <span className={styles.fileChangeAdd}>
                      +{file.additions}
                    </span>
                    <span className={styles.fileChangeDel}>
                      −{file.deletions}
                    </span>
                  </span>
                ) : null}
                <ChevronRight
                  size={14}
                  className={styles.openBrowserPromptArrow}
                  aria-hidden="true"
                />
              </button>
              {owner ? (
                <button
                  type="button"
                  className={styles.fileChangeDownload}
                  aria-label={t("chat.downloadOutput", { name })}
                  title={t("chat.downloadOutput", { name })}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    void downloadAuthFile(
                      workspaceDownloadUrl(owner, file.openPath),
                      { filename },
                    ).catch(() => {
                      antMessage.error(t("chat.downloadFailed"));
                    });
                  }}
                >
                  <Download size={14} strokeWidth={2} aria-hidden="true" />
                </button>
              ) : null}
            </li>
          );
        })}
        {moreCount > 0 ? (
          <li>
            <button
              type="button"
              className={cx(styles.openBrowserPrompt, styles.fileChangeRow)}
              onClick={() => setShowAll(true)}
            >
              {t("chat.fileChangeMore", { count: moreCount })}
            </button>
          </li>
        ) : null}
      </ul>
    </div>
  );
}

function visibleFileChanges(
  files: readonly TurnFileChange[],
  showAll: boolean,
): TurnFileChange[] {
  if (showAll || files.length <= FILE_CHANGE_PREVIEW) return [...files];
  const head = files.slice(0, FILE_CHANGE_PREVIEW);
  const pending = files
    .slice(FILE_CHANGE_PREVIEW)
    .filter((file) => file.pending);
  return [...head, ...pending];
}
