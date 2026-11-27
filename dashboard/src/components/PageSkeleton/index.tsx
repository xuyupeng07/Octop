import {
  AcpSkeleton,
  ConnectorsSkeleton,
  CronJobsSkeleton,
  ExpertDetailSkeleton,
  ExpertsSkeleton,
  KnowledgeBasesSkeleton,
  SkillPackagesSkeleton,
  WorkbenchSkeleton,
} from "./skeletons/resources";
import {
  AdminPluginsSkeleton,
  AdminStorageSkeleton,
  AdminUsageSkeleton,
  AdminUsersSkeleton,
  AdvancedSkeleton,
  CompanyContextSkeleton,
  GenericShellSkeleton,
  ModelsSkeleton,
  PwaDebugSkeleton,
  RemoteDesktopSkeleton,
  SecuritySkeleton,
  TokenUsageSkeleton,
} from "./skeletons/admin";
import ChatSkeleton from "./skeletons/chat";
import styles from "./PageSkeleton.module.less";

interface PageSkeletonProps {
  pathname: string;
}

/**
 * Route-level loading placeholder. The frame is the real page chrome (hub
 * tabs, content card, page actions), and the body reuses the real layout
 * metrics, so the loaded page replaces it without moving anything.
 */
export default function PageSkeleton({ pathname }: PageSkeletonProps) {
  return (
    <div
      className={styles.host}
      role="status"
      aria-live="polite"
      aria-busy="true"
      data-testid="page-skeleton"
    >
      {skeletonFor(pathname)}
    </div>
  );
}

function skeletonFor(pathname: string) {
  if (/^\/experts\/[^/]+/.test(pathname)) {
    const tab = pathname.split("/")[3];
    return <ExpertDetailSkeleton tab={tab} />;
  }
  switch (pathname) {
    case "/experts":
      return <ExpertsSkeleton />;
    case "/skill-packages":
      return <SkillPackagesSkeleton />;
    case "/knowledge-bases":
      return <KnowledgeBasesSkeleton />;
    case "/tasks":
      return <CronJobsSkeleton />;
    case "/connectors":
      return <ConnectorsSkeleton />;
    case "/workbench":
    case "/workbench/terminal":
    case "/workbench/browser":
    case "/workbench/cloud":
      return <WorkbenchSkeleton />;
    case "/company-context":
      return <CompanyContextSkeleton />;
    case "/token-usage":
      return <TokenUsageSkeleton />;
    case "/admin/users":
      return <AdminUsersSkeleton />;
    case "/admin/usage":
      return <AdminUsageSkeleton />;
    case "/admin/models":
      return <ModelsSkeleton />;
    case "/admin/plugins":
      return <AdminPluginsSkeleton />;
    case "/admin/backend":
      return <AdminStorageSkeleton />;
    case "/admin/security":
      return <SecuritySkeleton />;
    case "/admin/advanced":
      return <AdvancedSkeleton />;
    case "/pwa-debug":
      return <PwaDebugSkeleton />;
    case "/acp":
      return <AcpSkeleton />;
    case "/bridge":
      return <GenericShellSkeleton />;
    default:
      if (/^\/chat(\/|$)/.test(pathname)) return <ChatSkeleton />;
      if (/^\/remote-desktop(\/|$)/.test(pathname)) {
        return <RemoteDesktopSkeleton />;
      }
      return <GenericShellSkeleton />;
  }
}
