import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import cx from "classnames";

import SmoothCollapse from "../../../components/SmoothCollapse";
import styles from "./ChatNavSection.module.less";

interface ChatNavSectionHeaderProps {
  title: string;
  open: boolean;
  onToggle: () => void;
  /** Right-aligned controls (e.g. collapse-all). Revealed on hover. */
  actions?: ReactNode;
}

/** Collapsible section header for the chat rail (最近对话 / 专家分组). */
export function ChatNavSectionHeader({
  title,
  open,
  onToggle,
  actions,
}: ChatNavSectionHeaderProps) {
  return (
    <div className={styles.headerRow}>
      <button
        type="button"
        className={styles.headerMain}
        aria-expanded={open}
        onClick={onToggle}
      >
        <ChevronRight
          size={13}
          className={cx(styles.chevron, open && styles.chevronOpen)}
          aria-hidden
        />
        <span className={styles.title}>{title}</span>
      </button>
      {actions ? <div className={styles.headerActions}>{actions}</div> : null}
    </div>
  );
}

/** Icon button used inside {@link ChatNavSectionHeader} actions. */
export function ChatNavSectionAction({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={styles.actionButton}
      aria-label={label}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

interface ChatNavSectionBodyProps {
  open: boolean;
  children: ReactNode;
}

/**
 * Animated body for a rail section. Keeps the rows mounted (so scroll position
 * and menus survive) and animates with the shared auto-height disclosure.
 */
export function ChatNavSectionBody({
  open,
  children,
}: ChatNavSectionBodyProps) {
  return (
    <SmoothCollapse open={open} innerClassName={styles.body}>
      {children}
    </SmoothCollapse>
  );
}
