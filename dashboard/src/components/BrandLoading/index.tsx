import { useTranslation } from "react-i18next";

import { useTheme } from "../../context/ThemeContext";
import { publicUrl } from "../../utils/publicUrl";
import OctopSpinner from "../OctopSpinner";
import styles from "./BrandLoading.module.less";

interface BrandLoadingProps {
  /** Status line under the lockup. Defaults to the shared loading label. */
  label?: string;
  /** Cover the viewport. Route fallbacks fill their parent instead. */
  viewport?: boolean;
}

/**
 * Full-page wait: the brand lockup above the shared loading arc, matching the
 * first-paint boot page (index.html) and the desktop Early Window splash.
 */
export default function BrandLoading({ label, viewport }: BrandLoadingProps) {
  const { t } = useTranslation();
  const { mode } = useTheme();
  const logoSrc =
    mode === "dark"
      ? publicUrl("logo_horizontal_white.png")
      : publicUrl("logo_horizontal_dark.png");

  return (
    <div
      className={viewport ? `${styles.host} ${styles.viewport}` : styles.host}
      role="status"
      aria-live="polite"
    >
      <div className={styles.halo} aria-hidden="true" />
      <div className={styles.stack}>
        <img className={styles.logo} src={logoSrc} alt="品誉 AI 专家团" />
        <p className={styles.loading}>
          <OctopSpinner />
          <span>{label ?? t("common.loading", "加载中")}</span>
        </p>
      </div>
    </div>
  );
}
