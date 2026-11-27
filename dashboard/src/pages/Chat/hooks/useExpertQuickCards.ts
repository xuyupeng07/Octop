import { useEffect, useLayoutEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { agentChatApi } from "../../../api/modules/agentChat";
import type { OctopAgent } from "../../../context/AgentContext";
import { pickLocale, type LocalizedText } from "../../../utils/localizedText";
import type { WelcomeQuickCard } from "../components/WelcomeScreen";

interface WelcomePromptDto {
  title: LocalizedText;
  description: LocalizedText;
  prompt: LocalizedText;
  color?: string;
  icon_name?: string | null;
  expert?: string;
}

function mapQuickPrompts(
  prompts: WelcomePromptDto[] | undefined,
  locale: "zh" | "en",
): WelcomeQuickCard[] {
  return (prompts ?? []).map((p) => ({
    title: pickLocale(p.title, locale),
    description: pickLocale(p.description, locale),
    prompt: pickLocale(p.prompt, locale),
    color: p.color || "#e8f4ff",
    icon_name: p.icon_name ?? null,
    expertName: p.expert?.trim() || undefined,
  }));
}

export function useExpertChatWelcome(agent: OctopAgent | null): {
  quickCards: WelcomeQuickCard[];
  welcomeSuffix: string | null;
  /** Expert-configured opening line; null falls back to the i18n greeting. */
  greeting: string | null;
  /** True while the current expert's welcome data is still loading. */
  loading: boolean;
} {
  const { i18n } = useTranslation();
  const [fetchedCards, setFetchedCards] = useState<WelcomeQuickCard[]>([]);
  const [welcomeSuffix, setWelcomeSuffix] = useState<string | null>(null);
  const [greeting, setGreeting] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Never paint the previous expert's prompts/description/opening line under the
  // new expert: clear before the browser paints, then the welcome block keeps
  // its reserved height and fills in when the lookup returns.
  useLayoutEffect(() => {
    setFetchedCards([]);
    setWelcomeSuffix(null);
    setGreeting(null);
    setLoading(Boolean(agent?.agent_id));
  }, [agent?.agent_id]);

  useEffect(() => {
    let cancelled = false;
    const locale: "zh" | "en" = i18n.language.startsWith("zh") ? "zh" : "en";
    const agentId = agent?.agent_id;
    if (!agentId) {
      setLoading(false);
      return;
    }
    setLoading(true);

    void agentChatApi
      .welcome(agentId)
      .then((data) => {
        if (cancelled) return;
        setFetchedCards(mapQuickPrompts(data.quick_prompts, locale));
        setWelcomeSuffix(
          pickLocale(data.welcome_message, locale, { crossFallback: false }) ||
            null,
        );
        setGreeting(data.greeting?.trim() || null);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setFetchedCards([]);
          setWelcomeSuffix(null);
          setGreeting(null);
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [agent?.agent_id, i18n.language]);

  return { quickCards: fetchedCards, welcomeSuffix, greeting, loading };
}
