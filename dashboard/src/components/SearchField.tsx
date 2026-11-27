import type { CSSProperties, ReactNode } from "react";
import { Search, X } from "lucide-react";
import cx from "classnames";
import { useTranslation } from "react-i18next";

import styles from "./SearchField.module.less";

export interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** Accessible name; defaults to the placeholder. */
  ariaLabel?: string;
  /** Wrapper class — use it for width, not for input styling. */
  className?: string;
  style?: CSSProperties;
  /** `md` is the 36px page field, `sm` the 30px compact rail field. */
  size?: "sm" | "md";
  /** Show the clear button while the field has text. */
  clearable?: boolean;
  /** Right-aligned adornment (e.g. a loading spinner). */
  trailing?: ReactNode;
  disabled?: boolean;
  autoFocus?: boolean;
  /** Fired when the user presses Enter. */
  onEnter?: (value: string) => void;
}

/**
 * The one search field for the dashboard: rounded input with the magnifier on
 * the left and a brand focus ring. Use it instead of antd `Input.Search`,
 * `Input prefix={<Search />}`, or hand-rolled input + icon wrappers.
 */
export default function SearchField({
  value,
  onChange,
  placeholder,
  ariaLabel,
  className,
  style,
  size = "md",
  clearable = false,
  trailing,
  disabled = false,
  autoFocus = false,
  onEnter,
}: SearchFieldProps) {
  const { t } = useTranslation();
  const compact = size === "sm";
  const showClear = clearable && value.length > 0 && !disabled;
  const showTrailing = Boolean(trailing);

  return (
    <div
      className={cx(styles.field, compact && styles.fieldCompact, className)}
      style={style}
    >
      <Search
        size={compact ? 13 : 14}
        strokeWidth={2}
        className={styles.icon}
        aria-hidden
      />
      <input
        type="search"
        className={cx(
          styles.input,
          showClear && styles.inputClearable,
          showTrailing && styles.inputTrailing,
        )}
        value={value}
        placeholder={placeholder}
        aria-label={ariaLabel ?? placeholder}
        disabled={disabled}
        autoFocus={autoFocus}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && onEnter) {
            onEnter(event.currentTarget.value);
          }
        }}
      />
      {showTrailing ? (
        <span className={styles.trailing}>{trailing}</span>
      ) : null}
      {showClear ? (
        <button
          type="button"
          className={styles.clear}
          aria-label={t("common.clearInput", "清空")}
          onClick={() => onChange("")}
        >
          <X size={12} />
        </button>
      ) : null}
    </div>
  );
}
