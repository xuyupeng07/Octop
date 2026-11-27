import { useLocalStorageState } from "ahooks";

/** Solo / 1:1 chat preference (default: expanded). */
export const COLLAPSE_THINKING_SOLO_KEY = "octop:collapse-thinking";
/** Team room preference (default: collapsed). */
export const COLLAPSE_THINKING_TEAM_KEY = "octop:collapse-thinking:team";

export function collapseThinkingStorageKey(isTeam: boolean): string {
  return isTeam ? COLLAPSE_THINKING_TEAM_KEY : COLLAPSE_THINKING_SOLO_KEY;
}

/**
 * Browser display preference for folding thinking/tool panels while streaming.
 * Team and solo chats use separate keys so toggling one does not affect the other.
 * Solo chats default to expanded; team rooms open collapsed because several
 * experts would otherwise stack their process lists.
 */
export function useCollapseThinking(isTeam = false) {
  return useLocalStorageState<boolean>(collapseThinkingStorageKey(isTeam), {
    defaultValue: isTeam,
    listenStorageChange: true,
  });
}
