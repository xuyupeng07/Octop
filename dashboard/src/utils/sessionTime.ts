/** Relative "last active" label for conversation rows in the chat rail. */

import type { TFunction } from "i18next";
import { calendarDaysAgo, formatServerYmd } from "./formatMessageTime";

export type SessionTimeUnit = "now" | "minutes" | "hours" | "days" | "date";

export interface SessionTimeLabel {
  unit: SessionTimeUnit;
  /** Minutes / hours / days; 0 for `now` and `date`. */
  value: number;
  /** `YYYY-MM-DD` for the `date` fallback. */
  ymd: string;
}

/**
 * Today → "just now" / "N minutes ago" / "N hours ago".
 * Earlier → "N days ago"; a month or older → the calendar date.
 *
 * Day boundaries use the server timezone so "today" matches the rail's other
 * timestamps. Missing / invalid input returns null (row shows no time).
 */
export function sessionTimeLabel(
  input: string | Date | number | null | undefined,
  timeZone?: string,
  now: Date = new Date(),
): SessionTimeLabel | null {
  if (input === null || input === undefined || input === "") return null;
  const then = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(then.getTime())) return null;

  const days = calendarDaysAgo(then, timeZone, now);
  if (!Number.isFinite(days) || days < 0) {
    return { unit: "now", value: 0, ymd: "" };
  }
  if (days === 0) {
    const minutes = Math.floor((now.getTime() - then.getTime()) / 60_000);
    if (minutes < 1) return { unit: "now", value: 0, ymd: "" };
    if (minutes < 60) return { unit: "minutes", value: minutes, ymd: "" };
    return { unit: "hours", value: Math.floor(minutes / 60), ymd: "" };
  }
  if (days < 30) return { unit: "days", value: days, ymd: "" };
  return { unit: "date", value: 0, ymd: formatServerYmd(then, timeZone) };
}

/** Localized text for a label; empty string when there is nothing to show. */
export function formatSessionTime(
  label: SessionTimeLabel | null,
  t: TFunction,
): string {
  if (!label) return "";
  switch (label.unit) {
    case "now":
      return t("chat.sessionTime.now", "刚刚");
    case "minutes":
      return t("chat.sessionTime.minutes", {
        n: label.value,
        defaultValue: "{{n}} 分钟前",
      });
    case "hours":
      return t("chat.sessionTime.hours", {
        n: label.value,
        defaultValue: "{{n}} 小时前",
      });
    case "days":
      return t("chat.sessionTime.days", {
        n: label.value,
        defaultValue: "{{n}} 天前",
      });
    case "date":
      return label.ymd;
  }
}
