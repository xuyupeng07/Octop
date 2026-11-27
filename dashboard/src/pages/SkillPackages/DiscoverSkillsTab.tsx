import { useState } from "react";
import { Empty, Select } from "antd";
import { useTranslation } from "react-i18next";

import SkillHubTab from "../Agent/Skills/components/SkillHubTab";
import type { SkillPackage } from "../../api/types/skillPackage";
import styles from "./DiscoverSkillsTab.module.less";

interface DiscoverSkillsTabProps {
  packages: SkillPackage[];
  /** Package currently open in 我的技能 — the default install destination. */
  selectedPackageId?: string | null;
  onInstalled: () => void;
}

/**
 * 发现技能: browse Tencent SkillHub rankings and install into one of the user's
 * skill packages. The destination picker keeps installs unambiguous — SkillHub
 * needs a target package (or agent) to write into.
 */
export default function DiscoverSkillsTab({
  packages,
  selectedPackageId,
  onInstalled,
}: DiscoverSkillsTabProps) {
  const { t } = useTranslation();
  const [pickedId, setPickedId] = useState<string | null>(null);

  if (packages.length === 0) {
    return (
      <div className={styles.empty}>
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={t("skillPackages.discoverNoPackage")}
        />
      </div>
    );
  }

  const has = (id: string | null | undefined): id is string =>
    Boolean(id) && packages.some((item) => item.id === id);
  const targetId = has(pickedId)
    ? pickedId
    : has(selectedPackageId)
    ? selectedPackageId
    : packages[0].id;

  return (
    <div className={styles.wrap}>
      <div className={styles.toolbar}>
        <span className={styles.label}>
          {t("skillPackages.installTarget")}
        </span>
        <Select
          size="small"
          className={styles.select}
          value={targetId}
          onChange={(value: string) => setPickedId(value)}
          options={packages.map((item) => ({
            value: item.id,
            label: item.name,
          }))}
        />
        <span className={styles.hint}>{t("skillPackages.discoverHint")}</span>
      </div>
      <div className={styles.body}>
        <SkillHubTab
          key={targetId}
          target={{ type: "package", packageId: targetId }}
          onInstalled={onInstalled}
        />
      </div>
    </div>
  );
}
