import type { CSSProperties, ReactNode } from "react";
import cx from "classnames";

import styles from "./primitives.module.less";

type Len = number | string;

function len(value: Len | undefined): string | undefined {
  if (value === undefined) return undefined;
  return typeof value === "number" ? `${value}px` : value;
}

interface BoneProps {
  width?: Len;
  height?: Len;
  radius?: Len;
  circle?: boolean;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
}

/**
 * One neutral block of the loading placeholder. Everything else composes
 * these so a skeleton is built from the same sizes as the real layout.
 */
export function Bone({
  width,
  height,
  radius,
  circle,
  className,
  style,
  children,
}: BoneProps) {
  return (
    <span
      aria-hidden
      className={cx(styles.bone, circle && styles.circle, className)}
      style={{
        width: len(width),
        height: len(height),
        borderRadius: circle ? undefined : len(radius),
        ...style,
      }}
    >
      {children}
    </span>
  );
}

interface TextLinesProps {
  /** Number of lines, or explicit widths for each line. */
  lines?: number | Len[];
  width?: Len;
  height?: Len;
  /** Width of the last line when `lines` is a count. */
  lastWidth?: Len;
  gap?: number;
  className?: string;
}

/** Paragraph placeholder with the same rhythm as the copy it replaces. */
export function TextLines({
  lines = 2,
  width = "100%",
  height = 10,
  lastWidth = "62%",
  gap = 9,
  className,
}: TextLinesProps) {
  const widths: Len[] =
    typeof lines === "number"
      ? Array.from({ length: lines }, (_, index) =>
          index === lines - 1 ? lastWidth : width,
        )
      : lines;

  return (
    <span
      className={cx(styles.lines, className)}
      style={{ rowGap: gap, width: len(width) }}
      aria-hidden
    >
      {widths.map((lineWidth, index) => (
        <Bone key={index} width={lineWidth} height={height} radius={4} />
      ))}
    </span>
  );
}

interface SkeletonTabsProps {
  /** Width of the text part of each tab, in order. */
  widths?: number[];
  active?: number;
  withIcon?: boolean;
  className?: string;
}

/**
 * Underline tab row (Ant Design Tabs geometry): 46px tall, 32px between
 * items, brand underline on the active item.
 */
export function SkeletonTabs({
  widths = [44, 44, 44],
  active = 0,
  withIcon = true,
  className,
}: SkeletonTabsProps) {
  return (
    <div className={cx(styles.tabs, className)} aria-hidden>
      {widths.map((width, index) => (
        <span
          key={index}
          className={cx(styles.tab, index === active && styles.tabActive)}
        >
          {withIcon ? <Bone width={14} height={14} radius={4} /> : null}
          <Bone width={width} height={12} radius={4} />
        </span>
      ))}
    </div>
  );
}

interface SkeletonToolbarProps {
  /** Placeholder widths for the left-hand text. */
  left?: number;
  right?: "list" | "cards" | "table" | "none";
}

/** Count + search + view switch + action buttons row. */
export function SkeletonToolbar({
  left = 64,
  right = "list",
}: SkeletonToolbarProps) {
  return (
    <div className={styles.toolbar} aria-hidden>
      <Bone width={left} height={13} radius={4} />
      <div className={styles.toolbarRight}>
        <Bone width={220} height={32} radius={8} />
        {right === "none" ? null : <Bone width={104} height={28} radius={8} />}
        <Bone width={30} height={30} radius={8} />
        <Bone width={98} height={32} radius={8} />
        <Bone width={122} height={32} radius={8} />
      </div>
    </div>
  );
}

/** Circle avatar placeholder. */
export function SkeletonAvatar({ size = 44 }: { size?: number }) {
  return <Bone circle width={size} height={size} />;
}

/**
 * Shared card shell: same border, radius and surface as real dashboard cards
 * (`#octop-card-shell`), so the grid rhythm does not shift on load.
 */
export function SkeletonCard({
  className,
  style,
  children,
}: {
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <div className={cx(styles.card, className)} style={style} aria-hidden>
      {children}
    </div>
  );
}

/** A button-shaped bone matching dashboard toolbar buttons. */
export function SkeletonButton({
  width = 96,
  height = 32,
  primary = false,
  className,
}: {
  width?: Len;
  height?: number;
  primary?: boolean;
  className?: string;
}) {
  return (
    <Bone
      width={width}
      height={height}
      radius={8}
      className={cx(primary && styles.primaryBone, className)}
    />
  );
}
