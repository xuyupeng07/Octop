import { useEffect, useRef } from "react";
import type { LucideIcon } from "lucide-react";
import cx from "classnames";
import type { SlashMenuGroup } from "../../../utils/slashCategories";
import styles from "./SlashCommandMenu.module.less";

export type SlashPickerRow = {
  command: string;
  label: string;
  icon: LucideIcon;
  tone: string;
  /** Muted one-line description shown after the label. */
  description?: string;
  /** Short monospace badge (e.g. ``/status``) pinned to the row end. */
  keyword?: string;
};

type SlashCommandMenuProps<T extends SlashPickerRow> = {
  groups: SlashMenuGroup<T>[] | null;
  flatItems: T[];
  activeIndex: number;
  disabled?: boolean;
  /** Inline rows are text-only; the "+" popover keeps a small leading icon. */
  variant: "inline" | "popover";
  iconWrapClassName?: (tone: string) => string;
  onSelect: (command: string) => void;
  onHover: (index: number) => void;
};

const ICON_SIZE = 15;

export default function SlashCommandMenu<T extends SlashPickerRow>({
  groups,
  flatItems,
  activeIndex,
  disabled,
  variant,
  iconWrapClassName,
  onSelect,
  onHover,
}: SlashCommandMenuProps<T>) {
  const rootRef = useRef<HTMLDivElement>(null);
  const showIcons = variant === "popover";

  // Focus stays in the textarea while the menu is open, so the browser never
  // scrolls the highlighted row into view — follow the keyboard here. Scroll
  // only the menu's own scroll port; scrollIntoView would also move the page.
  useEffect(() => {
    if (activeIndex < 0) return;
    const row = rootRef.current?.querySelector<HTMLElement>(
      `[data-slash-index="${activeIndex}"]`,
    );
    if (!row) return;
    let scroller = row.parentElement;
    while (scroller) {
      const { overflowY } = getComputedStyle(scroller);
      if (
        /(auto|scroll)/.test(overflowY) &&
        scroller.scrollHeight > scroller.clientHeight
      ) {
        break;
      }
      scroller = scroller.parentElement;
    }
    if (!scroller) return;
    const rowRect = row.getBoundingClientRect();
    const boxRect = scroller.getBoundingClientRect();
    if (rowRect.top < boxRect.top) {
      scroller.scrollTop -= boxRect.top - rowRect.top;
    } else if (rowRect.bottom > boxRect.bottom) {
      scroller.scrollTop += rowRect.bottom - boxRect.bottom;
    }
  }, [activeIndex]);

  let index = 0;

  const renderRow = (item: T) => {
    const idx = index;
    index += 1;
    const active = idx === activeIndex;
    const Icon = item.icon;

    const activate = () => {
      if (!disabled) onSelect(item.command);
    };

    return (
      <button
        key={`${item.command}-${idx}`}
        id={`slash-option-${idx}`}
        data-slash-index={idx}
        type="button"
        role="option"
        aria-selected={active}
        className={cx(
          styles.item,
          active && styles.itemActive,
          disabled && styles.itemDisabled,
        )}
        disabled={disabled}
        title={`${item.label} ${item.command}`}
        // mousedown, not click: the composer keeps focus, and the pick runs
        // before any blur-driven teardown.
        onMouseDown={
          variant === "inline"
            ? (e) => {
                e.preventDefault();
                activate();
              }
            : undefined
        }
        onClick={variant === "popover" ? activate : undefined}
        onMouseEnter={
          variant === "popover" && !active ? () => onHover(idx) : undefined
        }
        onMouseMove={
          variant === "inline" && !active && !disabled
            ? () => onHover(idx)
            : undefined
        }
      >
        {showIcons && (
          <span
            className={cx(
              styles.icon,
              iconWrapClassName?.(item.tone) ?? undefined,
            )}
            aria-hidden
          >
            <Icon size={ICON_SIZE} strokeWidth={1.9} />
          </span>
        )}
        <span className={styles.itemText}>
          <span className={styles.itemName}>{item.label}</span>
          {item.description ? (
            <span className={styles.itemDesc}>{item.description}</span>
          ) : null}
        </span>
        {item.keyword ? (
          <span className={styles.itemCmd}>{item.keyword}</span>
        ) : null}
      </button>
    );
  };

  return (
    <div
      ref={rootRef}
      className={cx(
        styles.root,
        variant === "popover" ? styles.rootPopover : styles.rootInline,
      )}
      role="listbox"
    >
      {groups ? (
        groups.map((group) => (
          <div key={group.category} className={styles.group}>
            <div className={styles.groupTitle} role="presentation">
              <span>{group.label}</span>
              <span className={styles.groupCount}>{group.items.length}</span>
            </div>
            {group.items.map((item) => renderRow(item))}
          </div>
        ))
      ) : (
        <div className={styles.group}>
          {flatItems.map((item) => renderRow(item))}
        </div>
      )}
    </div>
  );
}
