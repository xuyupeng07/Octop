import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useSearchParams } from "react-router-dom";
import {
  Activity,
  Archive,
  FileJson,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldCheck,
  Variable,
} from "lucide-react";
import EnvironmentsPage from "../Environments";
import { ObservabilitySettingsPanel } from "../Observability";
import BackupRestorePanel from "../BackupRestore";
import { HttpsSettingsPanel } from "../HttpsSettings";
import UpdateConfig from "./UpdateConfig";
import CaptchaSettingsPanel from "./CaptchaSettings";
import WebauthnSettingsPanel from "./WebauthnSettings";
import AppConfigPanel from "./AppConfigPanel";
import PageShell from "../../../layouts/PageShell";
import TabBar, { type TabBarItem } from "../../../components/TabLabel/TabBar";
import tabStyles from "./tabContent.module.less";
import ForbiddenPage from "../../../components/ForbiddenPage";
import { useGatedSearchTabs } from "../../../hooks/useGatedSearchTabs";
import { ADVANCED_TAB_PERMISSIONS } from "../../../utils/permissions";

import { UPDATE_UI_ENABLED } from "../../../config/features";
import { isDesktopShell } from "../../../utils/desktopBridge";

type TabKey =
  | "env-vars"
  | "observability"
  | "backup"
  | "https"
  | "updates"
  | "captcha"
  | "webauthn"
  | "config";

const TABS: TabBarItem<TabKey>[] = [
  { key: "env-vars", labelKey: "nav.environments", icon: Variable },
  { key: "observability", labelKey: "nav.observability", icon: Activity },
  { key: "backup", labelKey: "nav.backupRestore", icon: Archive },
  { key: "https", labelKey: "nav.https", icon: Lock },
  { key: "captcha", labelKey: "nav.loginCaptcha", icon: ShieldCheck },
  { key: "webauthn", labelKey: "nav.passkeys", icon: KeyRound },
  { key: "config", labelKey: "adminAppConfig.title", icon: FileJson },
  { key: "updates", labelKey: "nav.checkUpdates", icon: RefreshCw },
];

function parseTab(raw: string | null, updatesVisible: boolean): TabKey {
  if (raw === "updates") return updatesVisible ? "updates" : "env-vars";
  if (
    raw === "observability" ||
    raw === "backup" ||
    raw === "https" ||
    raw === "captcha" ||
    raw === "webauthn" ||
    raw === "config"
  ) {
    return raw;
  }
  return "env-vars";
}

export default function AdvancedSettingsPage() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const updatesVisible = UPDATE_UI_ENABLED || isDesktopShell();
  const tabs = useMemo(
    () => (updatesVisible ? TABS : TABS.filter((tab) => tab.key !== "updates")),
    [updatesVisible],
  );
  const { allowedTabs, activeTab, forbidden, selectTab } = useGatedSearchTabs<
    TabKey,
    TabBarItem<TabKey>
  >({
    tabs,
    tabPermissions: ADVANCED_TAB_PERMISSIONS,
    parseTab: (raw) => parseTab(raw, updatesVisible),
    querylessKey: "env-vars",
  });

  const moved = searchParams.get("tab");
  if (moved === "voice" || moved === "search") {
    return <Navigate to={`/admin/models?tab=${moved}`} replace />;
  }
  if (moved === "bridge") {
    return <Navigate to="/bridge" replace />;
  }

  if (forbidden) return <ForbiddenPage />;

  const renderTab = () => {
    switch (activeTab) {
      case "env-vars":
        return <EnvironmentsPage />;
      case "observability":
        return <ObservabilitySettingsPanel />;
      case "backup":
        return <BackupRestorePanel />;
      case "https":
        return <HttpsSettingsPanel />;
      case "updates":
        return <UpdateConfig />;
      case "captcha":
        return <CaptchaSettingsPanel />;
      case "webauthn":
        return <WebauthnSettingsPanel />;
      case "config":
        return <AppConfigPanel />;
    }
  };

  return (
    <PageShell.Tabbed
      title={t("pageShell.adminAdvanced.title")}
      subtitle={t("pageShell.adminAdvanced.subtitle")}
      tabBar={
        <TabBar tabs={allowedTabs} activeKey={activeTab} onChange={selectTab} />
      }
    >
      <div className={tabStyles.tabContent}>{renderTab()}</div>
    </PageShell.Tabbed>
  );
}
