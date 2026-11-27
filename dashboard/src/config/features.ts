/**
 * Dashboard feature switches (UI visibility only).
 *
 * A flag hides a shipped surface without deleting its implementation. Set the
 * flag back to `true` and rebuild the dashboard (`make build-frontend`) to
 * bring the surface back.
 */

/**
 * MBTI personality UI: the personalization "personality" tab, persona tags on
 * agent cards / tables / drawers, and the expert catalog MBTI drawer.
 */
export const MBTI_UI_ENABLED = false;

/**
 * Agent structured-memory UI: the memory tab/page, the experts memory drawer,
 * the chat memory-maintenance banner, the memory tool category, and memory
 * permission chip. The backend also keeps structured memory disabled for every
 * agent; memory now comes from the shared company context and workspace files.
 */
export const AGENT_MEMORY_UI_ENABLED = false;

/**
 * Update UI: the header/account version badges, the sidebar "new version" dot,
 * the account menu "check for updates" entry, and Admin → Advanced → Updates.
 * The check reads the upstream package index and the manual guide prints the
 * upstream install/restart commands, so this build keeps the surface hidden.
 * The desktop app keeps its shell-managed updater.
 */
export const UPDATE_UI_ENABLED = false;

/**
 * Cloud collaboration (云端协同) and cloud experts: the sidebar entry, the
 * `/bridge` page, the chat nav "cloud" tab + create drawer, remote shadow
 * experts/teams in lists, and the expert page "add cloud expert" button and
 * "cloud" audience filter. The bridge implementation stays in the tree; set
 * the flag back to `true` to restore the surface.
 */
export const CLOUD_COLLAB_UI_ENABLED = false;

/**
 * Managed (托管) expert creation entries: the expert page toolbar button and
 * the empty-state action. Existing managed experts keep working.
 */
export const MANAGED_EXPERT_UI_ENABLED = false;

/**
 * 云服务器 tab inside 浏览器与终端 (Workbench → Cloud servers). Hidden by
 * default; set `VITE_CLOUD_HOSTS_UI_ENABLED=1` and rebuild the dashboard to
 * bring the surface back. The implementation stays in the tree.
 */
export const CLOUD_HOSTS_UI_ENABLED = /^(1|true|yes|on)$/i.test(
  import.meta.env.VITE_CLOUD_HOSTS_UI_ENABLED ?? "",
);
