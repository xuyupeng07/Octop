import { Tooltip } from "antd";
import { useTranslation } from "react-i18next";
import { ArrowLeftRight } from "lucide-react";
import {
  isMacPlatform,
  railShortcutAria,
  railShortcutLabel,
} from "../../../utils/railShortcuts";
import styles from "../index.module.less";

interface ChatHistoryRailToggleProps {
  open: boolean;
  onToggle: () => void;
}

/**
 * Conversation-history rail opener, pinned to the top-left of the chat column
 * (the same row as the session title / side-panel control).
 */
export default function ChatHistoryRailToggle({
  open,
  onToggle,
}: ChatHistoryRailToggleProps) {
  const { t } = useTranslation();
  const label = t(
    open ? "chat.collapseHistorySidebar" : "chat.expandHistorySidebar",
    open ? "收起对话历史" : "展开对话历史",
  );
  const hint = `${label} (${railShortcutLabel(
    "toggle-history",
    isMacPlatform(),
  )})`;

  return (
    <Tooltip title={hint} placement="bottom" mouseEnterDelay={0.3}>
      <button
        type="button"
        className={styles.chatHistoryToggle}
        onClick={onToggle}
        aria-expanded={open}
        aria-label={label}
        aria-keyshortcuts={railShortcutAria("toggle-history")}
      >
        <ArrowLeftRight size={15} strokeWidth={1.8} aria-hidden />
      </button>
    </Tooltip>
  );
}
