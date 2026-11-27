import { useCallback, useEffect, useState } from "react";
import {
  composerChipsKey,
  readComposerChips,
  writeComposerChips,
  type ComposerChips,
  type ComposerExpertChip,
  type ComposerSkillChip,
} from "../utils/composerChipsStorage";

type ChipsState = {
  /** Conversation the chips belong to; never mixed with the current one. */
  key: string;
  skills: ComposerSkillChip[];
  experts: ComposerExpertChip[];
};

type ChipsUpdate<T> = T[] | ((prev: T[]) => T[]);

function emptyChips(): ComposerChips {
  return { skills: [], experts: [] };
}

/**
 * Composer skill / expert chips with per-conversation persistence.
 *
 * A refresh (or coming back to a thread) restores what the user had pinned;
 * switching conversations swaps in that conversation's own chips.
 */
export function useComposerChips(
  agentId: string | null | undefined,
  threadId: string | null | undefined,
) {
  const key = agentId ? composerChipsKey(agentId, threadId) : "";
  const [state, setState] = useState<ChipsState>(() => ({
    key,
    ...(key ? readComposerChips(key) : emptyChips()),
  }));

  // Conversation changed: show the chips saved for the new one.
  useEffect(() => {
    if (!key || state.key === key) return;
    setState({ key, ...readComposerChips(key) });
  }, [key, state.key]);

  // Persist against the key the chips belong to, so a concurrent conversation
  // switch can never write one thread's picks into another thread's slot.
  useEffect(() => {
    if (!state.key) return;
    writeComposerChips(state.key, state.skills, state.experts);
  }, [state]);

  const setSkills = useCallback((update: ChipsUpdate<ComposerSkillChip>) => {
    setState((prev) => ({
      ...prev,
      skills: typeof update === "function" ? update(prev.skills) : update,
    }));
  }, []);

  const setExperts = useCallback((update: ChipsUpdate<ComposerExpertChip>) => {
    setState((prev) => ({
      ...prev,
      experts: typeof update === "function" ? update(prev.experts) : update,
    }));
  }, []);

  return {
    skills: state.skills,
    experts: state.experts,
    setSkills,
    setExperts,
  };
}
