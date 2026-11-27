import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Popover } from "antd";
import { ChevronDown } from "lucide-react";
import cx from "classnames";
import { useWelcomeQuickCardsLayout } from "../hooks/useWelcomeQuickCardsLayout";
import WelcomeQuickCards, { WelcomeQuickCardProbe } from "./WelcomeQuickCards";
import ExpertPickerPopover, {
  type ChatAgentOption,
} from "./ExpertPickerPopover";
import { ExpertIcon } from "../../Experts/components/iconForName";
import styles from "../index.module.less";

// Pinyu brand mark (transparent SVG) shown above the greeting title when the
// active expert has no avatar of its own.
const WELCOME_MARK = "/logo_mark.svg";

/** Base size for the avatar glyph; the circle scales it via CSS. */
const HERO_AVATAR_ICON_PX = 96;

export interface WelcomeQuickCard {
  title: string;
  description: string;
  prompt: string;
  color: string;
  icon_name?: string | null;
  icon_url?: string | null;
  expertName?: string;
}

/** Avatar fields the active expert shares with the expert list. */
export interface WelcomeAgentAvatar {
  iconUrl?: string | null;
  iconName?: string | null;
  color?: string | null;
}

interface WelcomeScreenProps {
  onPromptClick: (text: string) => void;
  agentName?: string | null;
  /** Drawn above the greeting so the welcome matches the expert's avatar. */
  agentAvatar?: WelcomeAgentAvatar | null;
  /** Expert-configured opening line; blank falls back to the i18n greeting. */
  greeting?: string | null;
  welcomeSuffix?: string | null;
  quickCards: WelcomeQuickCard[];
  hideMascot?: boolean;
  isTeam?: boolean;
  /** True while the current expert's prompts/description are loading. */
  quickCardsLoading?: boolean;
  /** Experts offered by the @mention chip's switcher (running experts only). */
  switchableAgents?: ChatAgentOption[];
  activeAgentId?: string | null;
  onSwitchAgent?: (agentId: string) => void;
}

export default function WelcomeScreen({
  onPromptClick,
  agentName,
  agentAvatar,
  greeting,
  welcomeSuffix,
  quickCards,
  hideMascot = false,
  isTeam = false,
  quickCardsLoading = false,
  switchableAgents = [],
  activeAgentId = null,
  onSwitchAgent,
}: WelcomeScreenProps) {
  const { t } = useTranslation();
  const {
    welcomeRef,
    headingRef,
    sectionTitleRef,
    probeRef,
    expanded,
    setExpanded,
    cards,
    showToggle,
    isMobile,
    maxSlots,
    autoHideMascot,
  } = useWelcomeQuickCardsLayout(quickCards, agentName);

  const showMascot = !hideMascot && !autoHideMascot;
  // Expert avatar when the expert has one; the brand mark otherwise.
  const expertAvatar =
    agentAvatar && (agentAvatar.iconUrl?.trim() || agentAvatar.iconName?.trim())
      ? agentAvatar
      : null;
  const accent = agentAvatar?.color?.trim() || "#6366f1";
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const canSwitchExpert = Boolean(
    !isTeam && agentName && onSwitchAgent && switchableAgents.length > 0,
  );

  const mentionChip = canSwitchExpert ? (
    <button
      type="button"
      className={styles.welcomeAgentButton}
      aria-haspopup="dialog"
      aria-expanded={switcherOpen}
      aria-label={t("chat.switchExpert", "切换专家")}
    >
      <span className={styles.welcomeAgentMention}>@{agentName}</span>
      <ChevronDown
        size={12}
        aria-hidden
        className={cx(
          styles.welcomeAgentChevron,
          switcherOpen && styles.welcomeAgentChevronOpen,
        )}
      />
    </button>
  ) : (
    <span className={styles.welcomeAgentMention}>@{agentName}</span>
  );

  return (
    <div className={styles.welcome} ref={welcomeRef}>
      <div className={styles.welcomeInner}>
        <div className={styles.welcomeHeading} ref={headingRef}>
          {showMascot &&
            (expertAvatar ? (
              <span
                className={styles.welcomeExpertAvatar}
                style={{ color: accent, background: `${accent}1a` }}
                aria-hidden
              >
                <ExpertIcon
                  iconUrl={expertAvatar.iconUrl}
                  iconName={expertAvatar.iconName}
                  size={HERO_AVATAR_ICON_PX}
                />
              </span>
            ) : (
              <img
                className={styles.welcomeMascot}
                src={WELCOME_MARK}
                alt=""
                draggable={false}
              />
            ))}
          <h1 className={styles.welcomeTitle}>
            {isTeam
              ? t("chatWelcome.teamHeading", {
                  name: agentName?.trim() || t("chatWelcome.teamNameFallback"),
                })
              : greeting?.trim() || t("chatWelcome.greeting")}
          </h1>
          <p className={styles.welcomeSubtitle}>
            {isTeam ? (
              <span className={styles.welcomeSubtitleText}>
                {welcomeSuffix ?? t("chatWelcome.descriptionWithTeamSuffix")}
              </span>
            ) : agentName ? (
              <>
                <span className={styles.welcomeAgentLine}>
                  {canSwitchExpert ? (
                    <Popover
                      open={switcherOpen}
                      onOpenChange={setSwitcherOpen}
                      trigger="click"
                      placement="bottomLeft"
                      arrow={false}
                      destroyOnHidden
                      overlayClassName={styles.welcomeExpertPopover}
                      content={
                        <ExpertPickerPopover
                          agents={switchableAgents}
                          selectedAgentIds={
                            activeAgentId ? [activeAgentId] : []
                          }
                          onSelect={(agent) => {
                            setSwitcherOpen(false);
                            onSwitchAgent?.(agent.agent_id);
                          }}
                          onNavigateAway={() => setSwitcherOpen(false)}
                        />
                      }
                    >
                      {mentionChip}
                    </Popover>
                  ) : (
                    mentionChip
                  )}
                </span>
                <span className={styles.welcomeSubtitleText}>
                  {welcomeSuffix ?? t("chatWelcome.descriptionWithAgentSuffix")}
                </span>
              </>
            ) : (
              t("chatWelcome.description")
            )}
          </p>
        </div>

        {(quickCards.length > 0 || quickCardsLoading) && (
          <WelcomeQuickCards
            cards={cards}
            loading={quickCardsLoading}
            showToggle={showToggle}
            expanded={expanded}
            onToggle={() => setExpanded((prev) => !prev)}
            onPromptClick={onPromptClick}
            sectionTitleRef={sectionTitleRef}
            fillSlots={isMobile ? 0 : maxSlots}
          />
        )}
      </div>

      {quickCards.length > 0 && <WelcomeQuickCardProbe probeRef={probeRef} />}
    </div>
  );
}
