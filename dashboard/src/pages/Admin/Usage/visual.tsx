/** Shared visual atoms for the admin usage page and its detail drawer. */

import type { ReactNode } from "react";
import cx from "classnames";
import styles from "./index.module.less";

import {
  ResourceAvatar,
  USER_AVATAR_PRESETS,
} from "../../../components/AvatarPicker";
import ExpertAgentAvatar from "../../Chat/components/ExpertAgentAvatar";
import type {
  AdminConversationFacetAgent,
  AdminConversationFacetUser,
} from "../../../api/modules/adminConversations";

export function UserAvatar({
  user,
  size = "default",
}: {
  user?: AdminConversationFacetUser | null;
  size?: "small" | "default" | "large";
}) {
  return (
    <ResourceAvatar
      url={user?.avatar_url}
      icon={user?.avatar_icon}
      presets={USER_AVATAR_PRESETS}
      className={cx(
        styles.userAvatar,
        size === "small" && styles.userAvatarSmall,
        size === "large" && styles.userAvatarLarge,
      )}
    />
  );
}

export function ExpertAvatar({
  agent,
  size = 28,
}: {
  agent?: AdminConversationFacetAgent | null;
  size?: number;
}) {
  return (
    <ExpertAgentAvatar
      iconName={agent?.icon_name}
      iconUrl={agent?.icon_url}
      color={agent?.color}
      size={size}
    />
  );
}

export function ChannelPill({ value }: { value: string }) {
  const tone =
    value === "dashboard"
      ? styles.channelDashboard
      : value === "weixin" || value === "wechat"
      ? styles.channelWeixin
      : value === "telegram"
      ? styles.channelTelegram
      : styles.channelDefault;
  return <span className={cx(styles.channelPill, tone)}>{value}</span>;
}

export function StatusDot({
  status,
  label,
}: {
  status: string;
  label: string;
}) {
  return (
    <span className={styles.statusCell}>
      <span
        className={cx(
          styles.dot,
          status === "ready"
            ? styles.dotGreen
            : status === "pending"
            ? styles.dotAmber
            : status === "failed"
            ? styles.dotRed
            : styles.dotBlue,
        )}
      />
      <span>{label}</span>
    </span>
  );
}

export function Metric({ main, sub }: { main: ReactNode; sub?: ReactNode }) {
  return (
    <span className={styles.metric}>
      <span className={styles.metricMain}>{main}</span>
      {sub ? <span className={styles.metricSub}>{sub}</span> : null}
    </span>
  );
}

export function relativeTime(epochSec: number, locale: string): string {
  if (!epochSec) return "—";
  const diffSeconds = Math.round(epochSec - Date.now() / 1000);
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ["day", 86_400],
    ["hour", 3_600],
    ["minute", 60],
  ];
  for (const [unit, seconds] of units) {
    if (Math.abs(diffSeconds) >= seconds) {
      return formatter.format(Math.round(diffSeconds / seconds), unit);
    }
  }
  return formatter.format(diffSeconds, "second");
}

export function formatCompact(value: number, locale: string): string {
  if (!Number.isFinite(value)) return "—";
  return new Intl.NumberFormat(locale, {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

export function formatExact(value: number, locale: string): string {
  return new Intl.NumberFormat(locale).format(value ?? 0);
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "—";
  if (ms >= 10_000) return `${Math.round(ms / 1000)}s`;
  if (ms >= 1_000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.round(ms)}ms`;
}
