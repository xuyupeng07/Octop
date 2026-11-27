/**
 * Composer chip persistence (localStorage).
 *
 * Skills and experts picked in the composer survive a page refresh. Chips are
 * stored per *(agent, thread)* so they stay with the conversation they were
 * picked in instead of leaking into another thread.
 */

export type ComposerSkillChip = {
  slug: string;
  label: string;
  emoji?: string;
  iconUrl?: string;
};

export type ComposerExpertChip = {
  agent_id: string;
  name: string;
  icon_name?: string | null;
  icon_url?: string | null;
  color?: string | null;
  managed_runner?: string | null;
};

export type ComposerChips = {
  skills: ComposerSkillChip[];
  experts: ComposerExpertChip[];
};

const CHIPS_STORAGE_PREFIX = "octop:chat-chips:";

const EMPTY_CHIPS: ComposerChips = { skills: [], experts: [] };

export function composerChipsKey(
  agentId: string,
  threadId: string | null | undefined,
): string {
  return `${CHIPS_STORAGE_PREFIX}${agentId}:${threadId ?? "__new__"}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isSkillChip(value: unknown): value is ComposerSkillChip {
  return (
    isRecord(value) &&
    typeof value.slug === "string" &&
    Boolean(value.slug) &&
    typeof value.label === "string"
  );
}

function isExpertChip(value: unknown): value is ComposerExpertChip {
  return (
    isRecord(value) &&
    typeof value.agent_id === "string" &&
    Boolean(value.agent_id) &&
    typeof value.name === "string"
  );
}

/** Read the chips saved for *key*; malformed entries are dropped. */
export function readComposerChips(key: string): ComposerChips {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return EMPTY_CHIPS;
    const parsed = JSON.parse(raw) as unknown;
    if (!isRecord(parsed)) return EMPTY_CHIPS;
    return {
      skills: Array.isArray(parsed.skills)
        ? parsed.skills.filter(isSkillChip)
        : [],
      experts: Array.isArray(parsed.experts)
        ? parsed.experts.filter(isExpertChip)
        : [],
    };
  } catch {
    return EMPTY_CHIPS;
  }
}

/** Persist (or clear, when both lists are empty) the chips for *key*. */
export function writeComposerChips(
  key: string,
  skills: ComposerSkillChip[],
  experts: ComposerExpertChip[],
): void {
  try {
    if (skills.length === 0 && experts.length === 0) {
      localStorage.removeItem(key);
      return;
    }
    localStorage.setItem(key, JSON.stringify({ skills, experts }));
  } catch {
    // localStorage unavailable or quota exceeded
  }
}
