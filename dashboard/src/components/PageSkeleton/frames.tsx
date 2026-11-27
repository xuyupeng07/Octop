import type { ReactNode } from "react";
import PageShell from "../../layouts/PageShell";
import ResourceHub, { type ResourceHubTab } from "../../layouts/ResourceHub";
import styles from "./frames.module.less";

interface HubSkeletonFrameProps {
  tab: ResourceHubTab;
  children: ReactNode;
  /** Same `PageShell.actions` row the loaded page renders. */
  actions?: ReactNode;
  /** Same `PageShell.agentScoped` bar the loaded page renders. */
  agentScoped?: boolean;
}

/**
 * Route placeholder for pages that live inside the 专家与资源 hub. The hub's
 * own tab bar and the page content card are real chrome, so the fallback keeps
 * the exact outer geometry the loaded page will have.
 */
export function HubSkeletonFrame({
  tab,
  children,
  actions,
  agentScoped,
}: HubSkeletonFrameProps) {
  return (
    <ResourceHub tab={tab}>
      <PageShell fill actions={actions} agentScoped={agentScoped}>
        <div className={styles.body}>{children}</div>
      </PageShell>
    </ResourceHub>
  );
}

/** Route placeholder for standalone pages wrapped in `PageShell`. */
export function ShellSkeletonFrame({
  children,
  actions,
  agentScoped,
}: {
  children: ReactNode;
  actions?: ReactNode;
  agentScoped?: boolean;
}) {
  return (
    <PageShell fill actions={actions} agentScoped={agentScoped}>
      <div className={styles.body}>{children}</div>
    </PageShell>
  );
}
