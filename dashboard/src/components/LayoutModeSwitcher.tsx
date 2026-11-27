import { useTranslation } from "react-i18next";
import { useLayoutMode } from "../context/LayoutModeContext";
import type { LayoutMode } from "../layouts/layoutModeStorage";

const OPTIONS: { key: LayoutMode; shortKey: string; labelKey: string }[] = [
  {
    key: "classic",
    shortKey: "account.layoutClassicShort",
    labelKey: "account.layoutClassic",
  },
  {
    key: "minimal",
    shortKey: "account.layoutMinimalShort",
    labelKey: "account.layoutMinimal",
  },
];

/**
 * Compact two-way layout switch for the account menu, styled to match
 * ``ThemeSwitcher compact``. Layout changes take effect immediately and are
 * persisted by LayoutModeContext.
 */
export default function LayoutModeSwitcher() {
  const { layoutMode, setLayoutMode } = useLayoutMode();
  const { t } = useTranslation();

  return (
    <div
      role="group"
      aria-label={t("account.layoutMode")}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 2,
        padding: 2,
        borderRadius: "var(--fn-radius-full, 999px)",
        background: "var(--fn-bg-tertiary)",
        flexShrink: 0,
      }}
    >
      {OPTIONS.map(({ key, shortKey, labelKey }) => {
        const active = layoutMode === key;
        const label = t(labelKey);
        return (
          <button
            key={key}
            type="button"
            aria-pressed={active}
            aria-label={label}
            title={label}
            onClick={() => setLayoutMode(key)}
            style={{
              height: 26,
              padding: "0 8px",
              border: "none",
              borderRadius: "var(--fn-radius-full, 999px)",
              background: active ? "var(--fn-bg-elevated)" : "transparent",
              color: active
                ? "var(--fn-text-primary)"
                : "var(--fn-text-secondary)",
              boxShadow: active ? "0 1px 3px rgba(0,0,0,0.1)" : "none",
              cursor: "pointer",
              fontSize: 12,
              fontWeight: active ? 600 : 500,
              lineHeight: 1,
              whiteSpace: "nowrap",
              transition: "all 0.2s ease",
            }}
          >
            {t(shortKey)}
          </button>
        );
      })}
    </div>
  );
}
