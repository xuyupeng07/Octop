import { useMemo } from "react";
import { Button, Select, Tooltip, Tree } from "antd";
import type { TreeDataNode } from "antd";
import { Folder, RefreshCw, Settings } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { CompanyContextFile } from "../../../api/modules/companyContext";
import { useIsMobile } from "../../../hooks/useIsMobile";
import { fileTreeIcon } from "../../../utils/fileTreeIcon";
import workspaceStyles from "../../Agent/Workspace/index.module.less";
import styles from "./CompanyContextFileTree.module.less";

const ROOT_KEY = "__company_context_root__";

interface CompanyContextFileTreeProps {
  files: CompanyContextFile[];
  activeKey: string;
  settingsKey: string;
  settingsLabel: string;
  onSelect: (key: string) => void;
  onRefresh: () => void;
  refreshing?: boolean;
}

/**
 * Explorer for the company context files.
 *
 * Reuses the workspace drawer's tree row markup and icon styling so the
 * navigation looks the same as the chat workspace; only the pane shell is
 * page-specific.  Tabs stay in place — the tree is a second way to reach the
 * same documents, which keeps long tab strips from hiding new files.
 */
export default function CompanyContextFileTree({
  files,
  activeKey,
  settingsKey,
  settingsLabel,
  onSelect,
  onRefresh,
  refreshing = false,
}: CompanyContextFileTreeProps) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();

  const treeData = useMemo<TreeDataNode[]>(
    () => [
      {
        key: ROOT_KEY,
        selectable: false,
        title: (
          <span className={workspaceStyles.treeNodeTitle}>
            <Folder
              size={13}
              className={workspaceStyles.treeFileIcon}
              aria-hidden
            />
            <span className={workspaceStyles.treeNodeName}>
              {t("companyContext.title", "企业上下文")}
            </span>
          </span>
        ),
        children: files.map((file) => ({
          key: file.key,
          isLeaf: true,
          title: (
            <span
              className={workspaceStyles.treeNodeTitle}
              title={file.filename}
            >
              <span className={workspaceStyles.treeFileIcon}>
                {fileTreeIcon(file.filename)}
              </span>
              <span className={workspaceStyles.treeNodeName}>{file.label}</span>
            </span>
          ),
        })),
      },
      {
        key: settingsKey,
        isLeaf: true,
        title: (
          <span className={workspaceStyles.treeNodeTitle}>
            <Settings
              size={13}
              className={workspaceStyles.treeFileIcon}
              aria-hidden
            />
            <span className={workspaceStyles.treeNodeName}>
              {settingsLabel}
            </span>
          </span>
        ),
      },
    ],
    [files, settingsKey, settingsLabel, t],
  );

  if (isMobile) {
    return (
      <div className={styles.mobileBar}>
        <Select
          className={styles.mobileSelect}
          value={activeKey}
          options={[
            ...files.map((file) => ({ value: file.key, label: file.label })),
            { value: settingsKey, label: settingsLabel },
          ]}
          onChange={onSelect}
          aria-label={t("companyContext.filesTitle", "文件")}
        />
        <Button
          size="small"
          type="text"
          icon={<RefreshCw size={14} />}
          loading={refreshing}
          aria-label={t("companyContext.refreshFiles", "刷新文件列表")}
          onClick={onRefresh}
        />
      </div>
    );
  }

  return (
    <aside
      className={`${workspaceStyles.treePane} ${styles.explorer}`}
      aria-label={t("companyContext.filesTitle", "文件")}
    >
      <div className={styles.header}>
        <span className={styles.headerText}>
          {t("companyContext.filesTitle", "文件")}
        </span>
        <span className={styles.count}>{files.length}</span>
        <Tooltip title={t("companyContext.refreshFiles", "刷新文件列表")}>
          <Button
            size="small"
            type="text"
            className={styles.refresh}
            icon={<RefreshCw size={13} />}
            loading={refreshing}
            aria-label={t("companyContext.refreshFiles", "刷新文件列表")}
            onClick={onRefresh}
          />
        </Tooltip>
      </div>
      <div className={workspaceStyles.treeScroll}>
        <Tree
          key={files.map((file) => file.key).join("|")}
          blockNode
          defaultExpandAll
          selectedKeys={
            files.some((file) => file.key === activeKey) ? [activeKey] : []
          }
          treeData={treeData}
          onSelect={(keys) => {
            const next = String(keys[0] ?? "");
            if (next && next !== ROOT_KEY) onSelect(next);
          }}
        />
      </div>
    </aside>
  );
}
