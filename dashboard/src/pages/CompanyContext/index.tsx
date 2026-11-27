import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Empty,
  Popconfirm,
  Segmented,
  Switch,
  Tabs,
} from "antd";
import { Save, Sparkles, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import FileViewer from "../Agent/Workspace/components/FileViewer";
import { useServerTimezone } from "../../hooks/useServerTimezone";
import { useAgent } from "../../context/AgentContext";
import { usePageActivation } from "../../hooks/usePageActivation";
import PageShell from "../../layouts/PageShell";
import { message } from "../../utils/antdMessage";
import { formatServerIsoDateTime } from "../../utils/formatMessageTime";
import {
  companyContextApi,
  type CompanyContextFile,
} from "../../api/modules/companyContext";
import CompanyContextAiPanel from "./components/CompanyContextAiPanel";
import CompanyContextFileTree from "./components/CompanyContextFileTree";
import { headingLabel, labelFor, withHeading } from "./labels";
import styles from "./index.module.less";

const SETTINGS_KEY = "settings";
const AI_OPEN_KEY = "octop:company-context:ai-open";
const AI_COLLAPSED_KEY = "octop:company-context:ai-collapsed";

function readFlag(key: string, fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : raw === "1";
  } catch {
    return fallback;
  }
}

function writeFlag(key: string, value: boolean) {
  try {
    localStorage.setItem(key, value ? "1" : "0");
  } catch {
    /* 隐私模式等写不进去时，只影响下次打开 */
  }
}

export default function CompanyContextPage() {
  const { t } = useTranslation();
  const timeZone = useServerTimezone();
  const { activeAgentId } = useAgent();
  const [files, setFiles] = useState<CompanyContextFile[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [activeKey, setActiveKey] = useState<string>(SETTINGS_KEY);
  const [editModes, setEditModes] = useState<Record<string, boolean>>({});
  const [savedAt, setSavedAt] = useState<Record<string, string>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [enabled, setEnabled] = useState(true);
  const [savingEnabled, setSavingEnabled] = useState(false);
  const [aiOpen, setAiOpen] = useState(() => readFlag(AI_OPEN_KEY, false));
  const [aiCollapsed, setAiCollapsed] = useState(
    () => readFlag(AI_OPEN_KEY, false) && readFlag(AI_COLLAPSED_KEY, false),
  );
  const [refreshingFiles, setRefreshingFiles] = useState(false);
  const [aiAgentId, setAiAgentId] = useState<string | null>(null);
  const contextAgentId = aiAgentId ?? activeAgentId;

  const filesRef = useRef<CompanyContextFile[]>([]);
  const editModesRef = useRef<Record<string, boolean>>({});
  const mountedRef = useRef(true);
  const refreshTimersRef = useRef<number[]>([]);

  useEffect(() => {
    filesRef.current = files;
  }, [files]);

  useEffect(() => {
    editModesRef.current = editModes;
  }, [editModes]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      for (const timer of refreshTimersRef.current) {
        window.clearTimeout(timer);
      }
      refreshTimersRef.current = [];
    };
  }, []);

  /**
   * Read the canonical context files. `initial` selects the first tab; later
   * refreshes (AI edits, manual save) keep the user's active tab. Unsaved
   * drafts in edit mode are preserved so an AI write never wipes them.
   */
  const loadContext = useCallback(
    async (options: { initial?: boolean; notifyChanges?: boolean } = {}) => {
      try {
        const response = await companyContextApi.get();
        if (!mountedRef.current) return;
        const loadedFiles = response.files.map((file) => ({
          ...file,
          label: labelFor(file),
        }));
        const previous = filesRef.current;
        const changed =
          options.notifyChanges &&
          (loadedFiles.length !== previous.length ||
            loadedFiles.some(
              (file) =>
                previous.find((item) => item.key === file.key)?.content !==
                file.content,
            ));
        filesRef.current = loadedFiles;
        setFiles(loadedFiles);
        setDrafts((current) => {
          const next = { ...current };
          for (const file of response.files) {
            if (!editModesRef.current[file.key]) next[file.key] = file.content;
          }
          for (const key of Object.keys(next)) {
            if (
              !response.files.some((file) => file.key === key) &&
              !editModesRef.current[key]
            ) {
              delete next[key];
            }
          }
          return next;
        });
        setSavedAt(
          Object.fromEntries(
            response.files
              .filter((file) => file.updated_at)
              .map((file) => [file.key, file.updated_at as string]),
          ),
        );
        setActiveKey((current) => {
          if (options.initial) return loadedFiles[0]?.key ?? SETTINGS_KEY;
          // Background refreshes (AI writes, workspace sync) must never move
          // the user away from the tab they selected.  A real deletion is
          // handled explicitly by deleteFile().
          return current;
        });
        // A dashboard newer than the backend still renders "on" (the default).
        setEnabled(response.enabled !== false);
        setLoadError(null);
        setLoaded(true);
        if (changed) {
          message.success(
            t("companyContext.ai.updated", "AI 已更新企业上下文"),
          );
        }
      } catch (error) {
        if (!mountedRef.current) return;
        setLoadError(
          error instanceof Error
            ? error.message
            : t("companyContext.loadFailed", "企业上下文加载失败"),
        );
        setLoaded(true);
      }
    },
    [t],
  );

  /**
   * Files written through the workspace `企业上下文/` folder are mirrored to
   * the canonical directory after the turn. Ask the server to capture that
   * agent's workspace explicitly, then read the canonical files — otherwise a
   * quick refresh can race the after-turn sync and miss a brand-new tab.
   */
  const syncAgentContext = useCallback(async (agentId?: string | null) => {
    if (!agentId) return;
    try {
      await companyContextApi.sync(agentId);
    } catch {
      /* The canonical read below still works if the agent is stopped. */
    }
  }, []);

  const didInitialLoadRef = useRef(false);
  useEffect(() => {
    if (didInitialLoadRef.current) return;
    didInitialLoadRef.current = true;
    void loadContext({ initial: true });
  }, [loadContext]);

  // Keep-alive page: pick up workspace edits made while the page was hidden.
  usePageActivation(() => {
    void (async () => {
      await syncAgentContext(contextAgentId);
      await loadContext();
    })();
  });

  // First visit (and each active-agent switch) captures the agent workspace
  // once, so files written outside a turn still show up in the tabs.
  const syncedAgentRef = useRef<string | null>(null);
  useEffect(() => {
    if (!contextAgentId || syncedAgentRef.current === contextAgentId) return;
    syncedAgentRef.current = contextAgentId;
    void (async () => {
      await syncAgentContext(contextAgentId);
      await loadContext();
    })();
  }, [contextAgentId, loadContext, syncAgentContext]);

  const refreshFromAi = useCallback(
    (agentId: string) => {
      for (const timer of refreshTimersRef.current) {
        window.clearTimeout(timer);
      }
      void (async () => {
        await syncAgentContext(agentId);
        await loadContext({ notifyChanges: true });
      })();
      refreshTimersRef.current = [
        window.setTimeout(() => void loadContext(), 700),
        window.setTimeout(() => void loadContext(), 1600),
      ];
    },
    [loadContext, syncAgentContext],
  );

  const openAi = useCallback(() => {
    setAiOpen(true);
    setAiCollapsed(false);
    writeFlag(AI_OPEN_KEY, true);
    writeFlag(AI_COLLAPSED_KEY, false);
  }, []);

  const expandAi = openAi;

  const collapseAi = useCallback(() => {
    setAiCollapsed(true);
    writeFlag(AI_COLLAPSED_KEY, true);
  }, []);

  const toggleAi = useCallback(() => {
    if (!aiOpen) {
      openAi();
      return;
    }
    if (aiCollapsed) {
      expandAi();
      return;
    }
    collapseAi();
  }, [aiOpen, aiCollapsed, openAi, expandAi, collapseAi]);

  const updateDraft = (key: string, content: string) => {
    setDrafts((current) => ({ ...current, [key]: content }));
  };

  const saveDraft = useCallback(
    async (file: CompanyContextFile) => {
      setSavingKey(file.key);
      try {
        const previousHeading = headingLabel(file.content);
        const fallback =
          previousHeading || file.filename.replace(/\.md$/i, "") || file.key;
        const content = withHeading(drafts[file.key] ?? file.content, fallback);
        const saved = await companyContextApi.save(file.key, content);
        const savedFile: CompanyContextFile = {
          ...saved,
          label: labelFor(saved),
        };
        const matches = (item: CompanyContextFile) =>
          item.key === file.key || item.filename === saved.filename;
        const found = filesRef.current.some(matches);
        const nextFiles = found
          ? filesRef.current.map((item) => (matches(item) ? savedFile : item))
          : [...filesRef.current, savedFile];
        filesRef.current = nextFiles;
        setFiles(nextFiles);
        setDrafts((current) => {
          const next = { ...current };
          delete next[file.key];
          next[savedFile.key] = savedFile.content;
          return next;
        });
        setEditModes((current) => {
          const next = { ...current };
          delete next[file.key];
          next[savedFile.key] = false;
          return next;
        });
        setSavedAt((current) => {
          const next = { ...current };
          delete next[file.key];
          next[savedFile.key] =
            savedFile.updated_at ?? new Date().toISOString();
          return next;
        });
        setActiveKey(savedFile.key);
        message.success(
          enabled
            ? t(
                "companyContext.saveSuccess",
                "企业上下文已保存，你的专家和 Agent 都会读取",
              )
            : t(
                "companyContext.saveSuccessSharingOff",
                "企业上下文已保存，但注入已关闭，专家暂时不会读取",
              ),
        );
      } catch (error) {
        message.error(
          error instanceof Error
            ? error.message
            : t("companyContext.saveFailed", "企业上下文保存失败"),
        );
      } finally {
        setSavingKey(null);
      }
    },
    [drafts, enabled, t],
  );

  const deleteFile = useCallback(
    async (file: CompanyContextFile) => {
      try {
        await companyContextApi.remove(file.key);
        const nextFiles = filesRef.current.filter(
          (item) => item.key !== file.key,
        );
        filesRef.current = nextFiles;
        setFiles(nextFiles);
        setActiveKey(nextFiles[0]?.key ?? SETTINGS_KEY);
        setDrafts((current) => {
          const next = { ...current };
          delete next[file.key];
          return next;
        });
        setSavedAt((current) => {
          const next = { ...current };
          delete next[file.key];
          return next;
        });
        message.success(t("companyContext.deleteSuccess", "企业上下文已删除"));
      } catch (error) {
        message.error(
          error instanceof Error
            ? error.message
            : t("companyContext.deleteFailed", "企业上下文删除失败"),
        );
      }
    },
    [t],
  );

  const toggleInjection = useCallback(
    async (next: boolean) => {
      setSavingEnabled(true);
      try {
        const saved = await companyContextApi.saveSettings(next);
        setEnabled(saved.enabled);
        message.success(
          saved.enabled
            ? t("companyContext.settings.enabledToast", "企业上下文注入已开启")
            : t(
                "companyContext.settings.disabledToast",
                "企业上下文注入已关闭",
              ),
        );
      } catch (error) {
        message.error(
          error instanceof Error
            ? error.message
            : t("companyContext.settings.saveFailed", "设置保存失败"),
        );
      } finally {
        setSavingEnabled(false);
      }
    },
    [t],
  );

  const refreshFileTree = useCallback(async () => {
    setRefreshingFiles(true);
    try {
      await syncAgentContext(contextAgentId);
      await loadContext({ notifyChanges: true });
    } finally {
      setRefreshingFiles(false);
    }
  }, [contextAgentId, loadContext, syncAgentContext]);

  const documents = useMemo(
    () => [
      ...files.map((file) => ({
        key: file.key,
        label: file.label,
        children: (
          <Card className={styles.documentCard} bordered={false}>
            <div
              className={`${styles.documentBody}${
                editModes[file.key] ? ` ${styles.documentBodyEditing}` : ""
              }`}
            >
              <div className={styles.documentActions}>
                {editModes[file.key] ? (
                  <>
                    <Button
                      type="primary"
                      size="small"
                      icon={<Save size={14} />}
                      loading={savingKey === file.key}
                      disabled={savingKey !== null}
                      onClick={() => void saveDraft(file)}
                    >
                      保存
                    </Button>
                    <Popconfirm
                      title={t(
                        "companyContext.deleteConfirm",
                        "删除这个企业上下文文件？",
                      )}
                      description={t(
                        "companyContext.deleteDescription",
                        "删除后所有专家和 Agent 都不再读取该文件。",
                      )}
                      okButtonProps={{ danger: true }}
                      onConfirm={() => void deleteFile(file)}
                    >
                      <Button
                        danger
                        size="small"
                        icon={<Trash2 size={14} />}
                        disabled={savingKey !== null}
                      >
                        删除
                      </Button>
                    </Popconfirm>
                  </>
                ) : null}
                <Segmented
                  size="small"
                  value={editModes[file.key] ? "edit" : "preview"}
                  options={[
                    { label: "预览", value: "preview" },
                    { label: "编辑", value: "edit" },
                  ]}
                  onChange={(value) =>
                    setEditModes((current) => ({
                      ...current,
                      [file.key]: value === "edit",
                    }))
                  }
                />
              </div>
              <FileViewer
                path={file.filename}
                editMode={editModes[file.key] ?? false}
                value={drafts[file.key] ?? file.content}
                onChange={(value) => updateDraft(file.key, value)}
              />
            </div>
            <div className={styles.documentFooter}>
              <span>
                {savedAt[file.key]
                  ? `最近保存 ${formatServerIsoDateTime(
                      savedAt[file.key]!,
                      timeZone,
                    )}`
                  : "Markdown 文件 · 支持预览和编辑"}
              </span>
              <span className={styles.footerHint}>
                {enabled
                  ? t(
                      "companyContext.footerShared",
                      "你的所有专家和 Agent 共享",
                    )
                  : t("companyContext.footerSharingOff", "注入已关闭")}
              </span>
            </div>
          </Card>
        ),
      })),
      {
        key: SETTINGS_KEY,
        label: t("companyContext.settings.tab", "设置"),
        children: (
          <Card className={styles.documentCard} bordered={false}>
            <div className={styles.settingsBody}>
              <div className={styles.settingsRow}>
                <div className={styles.settingsCopy}>
                  <div className={styles.settingsTitle}>
                    {t(
                      "companyContext.settings.injectionTitle",
                      "企业上下文注入",
                    )}
                  </div>
                  <div className={styles.settingsDescription}>
                    {t(
                      "companyContext.settings.injectionDescription",
                      "这里保存的内容会作为记忆注入你的每个专家和 Agent。",
                    )}
                  </div>
                </div>
                <div className={styles.settingsControl}>
                  <span className={styles.settingsState}>
                    {enabled
                      ? t("companyContext.settings.on", "已开启")
                      : t("companyContext.settings.off", "已关闭")}
                  </span>
                  <Switch
                    checked={enabled}
                    loading={savingEnabled}
                    aria-label={t(
                      "companyContext.settings.injectionTitle",
                      "企业上下文注入",
                    )}
                    onChange={(checked) => void toggleInjection(checked)}
                  />
                </div>
              </div>
              {enabled ? null : (
                <Alert
                  type="warning"
                  showIcon
                  message={t(
                    "companyContext.settings.disabledTitle",
                    "注入已关闭",
                  )}
                  description={t(
                    "companyContext.settings.disabledDescription",
                    "企业上下文文件仍保存在本页，但不会再注入你的专家和 Agent。",
                  )}
                />
              )}
            </div>
          </Card>
        ),
      },
    ],
    [
      deleteFile,
      drafts,
      editModes,
      enabled,
      files,
      savedAt,
      savingEnabled,
      savingKey,
      saveDraft,
      t,
      timeZone,
      toggleInjection,
    ],
  );

  // A file deleted elsewhere (or an old pinned key) must not leave the body
  // blank; fall back to the first existing file, then to Settings.
  useEffect(() => {
    if (activeKey === SETTINGS_KEY) return;
    if (files.some((file) => file.key === activeKey)) return;
    setActiveKey(files[0]?.key ?? SETTINGS_KEY);
  }, [activeKey, files]);

  const tabItems = useMemo(
    () => documents.map(({ key, label }) => ({ key, label })),
    [documents],
  );

  const activeDocument =
    documents.find((document) => document.key === activeKey)?.children ??
    documents[0]?.children ??
    null;

  return (
    <PageShell
      title={t("companyContext.title", "企业上下文")}
      subtitle={t(
        "companyContext.subtitle",
        "让每一次对话都建立在你的企业事实、战略和文化之上。",
      )}
      fill
    >
      <div className={styles.pageBody}>
        <div className={styles.topBar}>
          <Tabs
            className={styles.topTabs}
            activeKey={activeKey}
            onChange={setActiveKey}
            items={tabItems}
            tabBarExtraContent={
              aiOpen && !aiCollapsed ? null : (
                <Button
                  type="primary"
                  icon={<Sparkles size={14} />}
                  aria-expanded={false}
                  onClick={toggleAi}
                >
                  {t("companyContext.ai.open", "AI 帮写")}
                </Button>
              )
            }
          />
        </div>
        <div className={styles.layout}>
          <div className={styles.content}>
            {loadError ? (
              <Alert
                type="warning"
                showIcon
                message={t("companyContext.loadFailed", "企业上下文加载失败")}
                description={loadError}
                style={{ marginBottom: 16 }}
              />
            ) : null}
            {loaded && files.length === 0 ? (
              <Card className={styles.documentCard} bordered={false}>
                <Empty
                  description={t(
                    "companyContext.emptyDescription",
                    "企业上下文文件夹目前为空。让 Agent 在工作区的「企业上下文」文件夹里新增 Markdown 文件，新增后会自动出现在文件树里。",
                  )}
                />
              </Card>
            ) : null}
            <div className={styles.documentHost}>{activeDocument}</div>
          </div>

          {aiOpen ? (
            <CompanyContextAiPanel
              collapsed={aiCollapsed}
              onCollapse={collapseAi}
              onContextChanged={refreshFromAi}
              onAgentChange={setAiAgentId}
              fileTree={
                <CompanyContextFileTree
                  files={files}
                  activeKey={activeKey}
                  settingsKey={SETTINGS_KEY}
                  settingsLabel={t("companyContext.settings.tab", "设置")}
                  onSelect={setActiveKey}
                  onRefresh={() => void refreshFileTree()}
                  refreshing={refreshingFiles}
                />
              }
            />
          ) : null}
        </div>
      </div>
    </PageShell>
  );
}
