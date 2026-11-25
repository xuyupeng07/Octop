import type { ReactNode } from "react";
import cx from "classnames";
import styles from "./StreamConnectingIndicator.module.less";

const BRAND_MARK = `${import.meta.env.BASE_URL}logo_mark.svg`;

interface StreamConnectingIndicatorProps {
  /** Status line under the animation (e.g. 「连接中」). */
  label: ReactNode;
  /** Optional secondary hint. */
  hint?: ReactNode;
  /** Light page chrome vs dark stream surfaces (phone / browser viewport). */
  tone?: "default" | "onDark";
  /** Compact for phone bezel / dock panels. */
  size?: "md" | "sm";
}

/**
 * Shared connecting / waiting-frame indicator for remote browser & desktop.
 * Uses the Pinyu brand mark shared with the chat empty states.
 */
export default function StreamConnectingIndicator({
  label,
  hint,
  tone = "default",
  size = "md",
}: StreamConnectingIndicatorProps) {
  const rootClass = cx(
    styles.root,
    tone === "onDark" && styles.onDark,
    size === "sm" && styles.sizeSm,
  );

  return (
    <div className={rootClass}>
      <img
        className={styles.mascot}
        src={BRAND_MARK}
        alt=""
        aria-hidden
        draggable={false}
      />
      <div className={styles.label}>{label}</div>
      {hint ? <div className={styles.hint}>{hint}</div> : null}
    </div>
  );
}
