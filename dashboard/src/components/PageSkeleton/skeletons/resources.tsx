import cx from "classnames";

import {
  SkeletonTabs,
  Bone,
  TextLines,
  SkeletonCard,
} from "../../Skeleton/primitives";
import { HubSkeletonFrame, ShellSkeletonFrame } from "../frames";
import styles from "./resources.module.less";

const cards = (count: number) => Array.from({ length: count }, (_, i) => i);

/** 我的专家卡片：与 `AgentCard` 同尺寸（min 320 × 196，2px 边框）。 */
function ExpertCardSkeleton() {
  return (
    <SkeletonCard className={styles.expertCard}>
      <div className={styles.expertHeader}>
        <Bone circle width={52} height={52} />
        <div className={styles.expertTitle}>
          <Bone width={96} height={14} radius={4} />
          <div className={styles.expertMeta}>
            <Bone width={112} height={11} radius={4} />
            <Bone width={59} height={18} radius={10} />
          </div>
        </div>
        <Bone width={28} height={16} radius={8} />
      </div>
      <div className={styles.expertDesc}>
        <TextLines lines={2} lastWidth="76%" height={10} gap={8} />
      </div>
      <div className={styles.expertFooter}>
        {cards(6).map((i) => (
          <Bone key={i} width={31} height={25} radius={6} />
        ))}
        <Bone width={82} height={28} radius={8} className={styles.pushEnd} />
      </div>
    </SkeletonCard>
  );
}

/** `/experts` 路由骨架：资源中心 tab + 页内三 tab + 工具栏 + 卡片网格。 */
export function ExpertsSkeleton() {
  return (
    <HubSkeletonFrame tab="experts">
      <div className={styles.sectionTabs}>
        <SkeletonTabs widths={[56, 56, 56]} active={0} />
      </div>
      <div className={styles.tabbedBody}>
        <div className={styles.gridToolbar}>
          <div className={styles.toolbarLeft}>
            <Bone width={64} height={12} radius={4} />
            <Bone width={150} height={26} radius={8} />
          </div>
          <div className={styles.toolbarRight}>
            <Bone width={220} height={32} radius={8} />
            <Bone width={104} height={26} radius={8} />
            <Bone width={30} height={30} radius={8} />
            <Bone width={98} height={32} radius={8} />
            <Bone width={122} height={32} radius={8} />
          </div>
        </div>
        <div className={styles.expertGrid}>
          {cards(6).map((i) => (
            <ExpertCardSkeleton key={i} />
          ))}
        </div>
      </div>
    </HubSkeletonFrame>
  );
}

/** 技能卡片：44px 图标 + 标题 + 描述 2 行 + 底部操作。 */
function SkillCardSkeleton() {
  return (
    <SkeletonCard className={styles.skillCard}>
      <div className={styles.skillHead}>
        <Bone width={44} height={44} radius={8} />
        <div className={styles.skillTitle}>
          <Bone width={120} height={15} radius={4} />
          <Bone width={64} height={18} radius={9} />
        </div>
      </div>
      <TextLines lines={2} lastWidth="70%" height={10} gap={8} />
      <div className={styles.skillFooter}>
        <Bone width={76} height={12} radius={4} />
        <Bone width={54} height={24} radius={6} className={styles.pushEnd} />
      </div>
    </SkeletonCard>
  );
}

/** `/experts/:id/*` 路由骨架：专家头部 + 两组 tab + 当前 tab 的内容。 */
export function ExpertDetailSkeleton({ tab }: { tab?: string }) {
  return (
    <HubSkeletonFrame tab="experts">
      <div className={styles.detailHeader}>
        <div className={styles.backRow}>
          <Bone width={62} height={12} radius={4} />
        </div>
        <div className={styles.profileRow}>
          <Bone circle width={48} height={48} />
          <div className={styles.profileText}>
            <Bone width={132} height={18} radius={4} />
            <TextLines lines={2} lastWidth="84%" height={10} gap={8} />
          </div>
          <div className={styles.profileActions}>
            <Bone width={28} height={16} radius={8} />
            <Bone width={88} height={32} radius={8} />
            <Bone width={32} height={32} radius={8} />
          </div>
        </div>
      </div>
      <div className={styles.primaryTabs}>
        <SkeletonTabs widths={[28, 28, 28, 56, 28, 28]} active={0} />
      </div>
      <div className={styles.secondaryTabs}>
        <SkeletonTabs widths={[70, 56, 56, 42]} active={0} />
      </div>
      <div className={styles.detailContent}>
        {tab === "channels" ? (
          <>
            <div className={styles.detailToolbar}>
              <Bone width={132} height={12} radius={4} />
              <Bone width={88} height={32} radius={8} />
            </div>
            <ChannelCardsGridSkeleton count={8} />
          </>
        ) : (
          <>
            <div className={styles.detailToolbar}>
              <Bone width={74} height={13} radius={4} />
              <div className={styles.toolbarRight}>
                <Bone width={104} height={26} radius={8} />
                <Bone width={30} height={30} radius={8} />
                <Bone width={116} height={32} radius={8} />
                <Bone width={104} height={32} radius={8} />
                <Bone width={96} height={32} radius={8} />
              </div>
            </div>
            <div className={styles.detailGrid}>
              {cards(6).map((i) => (
                <SkillCardSkeleton key={i} />
              ))}
            </div>
          </>
        )}
      </div>
    </HubSkeletonFrame>
  );
}

/** 左侧列表项（技能包 / 知识库共用）：2px 卡壳 + 名称、描述、元信息。 */
function ListItemSkeleton({ icon = 28 }: { icon?: number }) {
  return (
    <SkeletonCard className={styles.listItem}>
      <div className={styles.listItemHead}>
        <Bone width={icon} height={icon} radius={8} />
        <Bone width={116} height={13} radius={4} />
        <Bone width={16} height={16} radius={4} className={styles.pushEnd} />
      </div>
      <TextLines lines={2} lastWidth="80%" height={9} gap={6} />
      <div className={styles.listItemMeta}>
        <Bone width={86} height={10} radius={4} />
        <Bone width={48} height={18} radius={4} />
      </div>
    </SkeletonCard>
  );
}

/** 技能包 / 知识库的左栏。 */
function SideListSkeleton() {
  return (
    <aside className={styles.aside}>
      <div className={styles.asideHeader}>
        <Bone width={60} height={13} radius={4} />
      </div>
      <div className={styles.asideActions}>
        <Bone width="100%" height={32} radius={8} className={styles.flexGrow} />
        <Bone width={32} height={32} radius={8} />
      </div>
      <div className={styles.asideList}>
        {cards(4).map((i) => (
          <ListItemSkeleton key={i} />
        ))}
      </div>
    </aside>
  );
}

/** 技能包两栏主体：路由骨架和页内首屏加载共用。 */
export function SkillPackagesBodySkeleton() {
  return (
    <div className={styles.layout}>
      <SideListSkeleton />
      <section className={styles.detailPane}>
        <div className={styles.paneToolbar}>
          <div className={styles.toolbarLeft}>
            <Bone width={14} height={14} radius={4} />
            <Bone width={128} height={13} radius={4} />
            <Bone width={64} height={12} radius={4} />
          </div>
          <div className={styles.toolbarRight}>
            <Bone width={104} height={26} radius={8} />
            <Bone width={30} height={30} radius={8} />
            <Bone width={96} height={32} radius={8} />
            <Bone width={104} height={32} radius={8} />
            <Bone width={112} height={32} radius={8} />
          </div>
        </div>
        <div className={styles.skillGrid}>
          {cards(6).map((i) => (
            <SkillCardSkeleton key={i} />
          ))}
        </div>
      </section>
    </div>
  );
}

/** `/skill-packages` 路由骨架。 */
export function SkillPackagesSkeleton() {
  return (
    <HubSkeletonFrame tab="skills">
      <div className={styles.sectionTabs}>
        <SkeletonTabs widths={[56, 56]} active={0} />
      </div>
      <SkillPackagesBodySkeleton />
    </HubSkeletonFrame>
  );
}

/** 文档卡片：28px 格式图标 + 文件名/大小/时间 + 状态。 */
function DocCardSkeleton() {
  return (
    <SkeletonCard className={styles.docCard}>
      <div className={styles.docHead}>
        <Bone width={28} height={28} radius={7} />
        <div className={styles.docText}>
          <Bone width="72%" height={12} radius={4} />
          <Bone width="46%" height={10} radius={4} />
        </div>
      </div>
      <div className={styles.docFooter}>
        <Bone width={44} height={18} radius={4} />
        <Bone width={54} height={22} radius={6} className={styles.pushEnd} />
      </div>
    </SkeletonCard>
  );
}

/** 知识库两栏主体：路由骨架和页内首屏加载共用。 */
export function KnowledgeBasesBodySkeleton() {
  return (
    <div className={styles.layout}>
      <SideListSkeleton />
      <section className={styles.kbDetailPane}>
        <div className={styles.paneToolbar}>
          <div className={styles.toolbarLeft}>
            <Bone width={14} height={14} radius={4} />
            <Bone width={132} height={13} radius={4} />
            <Bone width={190} height={12} radius={4} />
          </div>
          <div className={styles.toolbarRight}>
            <Bone width={104} height={26} radius={8} />
            <Bone width={96} height={32} radius={8} />
            <Bone width={88} height={32} radius={8} />
            <Bone width={104} height={32} radius={8} />
          </div>
        </div>
        <div className={styles.docGrid}>
          {cards(6).map((i) => (
            <DocCardSkeleton key={i} />
          ))}
        </div>
      </section>
    </div>
  );
}

/** `/knowledge-bases` 路由骨架（PageShell actions 也保持同高）。 */
export function KnowledgeBasesSkeleton() {
  return (
    <HubSkeletonFrame
      tab="knowledge"
      actions={<Bone width={118} height={32} radius={8} />}
    >
      <KnowledgeBasesBodySkeleton />
    </HubSkeletonFrame>
  );
}

/** 定时任务卡片：1px 边框，min-height 188。 */
function CronCardSkeleton() {
  return (
    <SkeletonCard className={styles.cronCard}>
      <div className={styles.cronHead}>
        <Bone width={40} height={40} radius={10} />
        <div className={styles.cronTitle}>
          <Bone width={132} height={14} radius={4} />
          <Bone width={88} height={10} radius={4} />
        </div>
        <Bone width={28} height={16} radius={8} />
      </div>
      <TextLines lines={2} lastWidth="68%" height={10} gap={8} />
      <div className={styles.cronMeta}>
        <Bone width={104} height={20} radius={4} />
        <Bone width={72} height={20} radius={4} />
      </div>
      <div className={styles.cronFooter}>
        <Bone width={64} height={24} radius={6} />
        <Bone width={64} height={24} radius={6} />
        <Bone width={28} height={24} radius={6} className={styles.pushEnd} />
      </div>
    </SkeletonCard>
  );
}

/** `/tasks` 路由骨架：真实 AgentSelector 条 + 列表工具栏 + 卡片。 */
export function CronJobsSkeleton() {
  return (
    <HubSkeletonFrame tab="tasks" agentScoped>
      <div className={styles.listToolbar}>
        <Bone width={74} height={13} radius={4} />
        <div className={styles.toolbarRight}>
          <Bone width={104} height={26} radius={8} />
          <Bone width={30} height={30} radius={8} />
          <Bone width={104} height={32} radius={8} />
        </div>
      </div>
      <div className={styles.cronGrid}>
        {cards(6).map((i) => (
          <CronCardSkeleton key={i} />
        ))}
      </div>
    </HubSkeletonFrame>
  );
}

/** 连接器类型卡片：min 240 × 152，20px 内边距。 */
function ConnectorCardSkeleton() {
  return (
    <SkeletonCard className={styles.connectorCard}>
      <div className={styles.connectorHead}>
        <Bone width={40} height={40} radius={10} />
        <div className={styles.connectorTitle}>
          <Bone width={112} height={14} radius={4} />
          <Bone width={68} height={10} radius={4} />
        </div>
      </div>
      <TextLines lines={2} lastWidth="62%" height={9} gap={7} />
      <div className={styles.connectorFooter}>
        <Bone width={72} height={20} radius={4} />
        <Bone width={86} height={24} radius={6} className={styles.pushEnd} />
      </div>
    </SkeletonCard>
  );
}

/** `/connectors` 路由骨架。 */
export function ConnectorsSkeleton() {
  return (
    <HubSkeletonFrame tab="connectors">
      <div className={cx(styles.sectionTabs, styles.tabbedSectionTabs)}>
        <SkeletonTabs widths={[88, 74, 74]} active={0} />
      </div>
      <div className={styles.tabbedBody}>
        <div className={styles.listToolbar}>
          <Bone width={190} height={12} radius={4} />
          <Bone width={88} height={32} radius={8} />
        </div>
        <div className={styles.pillRow}>
          {[64, 78, 58, 70, 62].map((width, i) => (
            <Bone key={i} width={width} height={28} radius={14} />
          ))}
        </div>
        <div className={styles.connectorGrid}>
          {cards(8).map((i) => (
            <ConnectorCardSkeleton key={i} />
          ))}
        </div>
      </div>
    </HubSkeletonFrame>
  );
}

/** `/workbench` 路由骨架：工具栏 + 大面板。 */
export function WorkbenchSkeleton() {
  return (
    <HubSkeletonFrame
      tab="workbench"
      actions={<Bone width={160} height={32} radius={8} />}
    >
      <div className={styles.workbenchPanel}>
        <div className={styles.workbenchCenter}>
          <Bone circle width={72} height={72} />
          <Bone width={168} height={16} radius={4} />
          <Bone width={280} height={11} radius={4} />
          <div className={styles.workbenchActions}>
            <Bone width={112} height={34} radius={8} />
            <Bone width={84} height={34} radius={8} />
          </div>
        </div>
      </div>
    </HubSkeletonFrame>
  );
}

/** 已安装技能网格（专家详情技能 tab / 技能包详情共用）。 */
export function SkillCardsGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className={styles.skillGrid}>
      {cards(count).map((i) => (
        <SkillCardSkeleton key={i} />
      ))}
    </div>
  );
}

/** 左栏列表项（技能包 / 知识库首屏刷新时只替换列表本身）。 */
export function ResourceListItemsSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className={styles.asideItems}>
      {cards(count).map((i) => (
        <ListItemSkeleton key={i} />
      ))}
    </div>
  );
}

/** 通道 / ACP 卡片：20px 内边距、32px 图标、两行说明、底部状态胶囊。 */
function ChannelCardSkeleton() {
  return (
    <SkeletonCard className={styles.channelCard}>
      <div className={styles.channelHead}>
        <Bone width={32} height={32} radius={6} />
        <Bone width={96} height={14} radius={4} />
        <Bone width={28} height={16} radius={8} className={styles.pushEnd} />
      </div>
      <TextLines lines={2} lastWidth="72%" height={9} gap={8} />
      <div className={styles.channelFooter}>
        <Bone width={72} height={22} radius={11} />
      </div>
    </SkeletonCard>
  );
}

/** 通道卡片网格（minmax 240，与 `channelsGrid` 一致）。 */
export function ChannelCardsGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className={styles.channelGrid}>
      {cards(count).map((i) => (
        <ChannelCardSkeleton key={i} />
      ))}
    </div>
  );
}

/** 专家市场模板卡：min 320，20px 内边距、min-height 168。 */
function MarketCardSkeleton() {
  return (
    <SkeletonCard className={styles.marketCard}>
      <div className={styles.marketHead}>
        <Bone width={40} height={40} radius={10} />
        <Bone width={112} height={14} radius={4} />
      </div>
      <TextLines lines={2} lastWidth="66%" height={9} gap={8} />
      <div className={styles.marketFooter}>
        <Bone width={68} height={12} radius={4} />
        <Bone width={96} height={26} radius={6} className={styles.pushEnd} />
      </div>
    </SkeletonCard>
  );
}

/** 专家市场卡片网格。 */
export function MarketCardsGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className={styles.marketGrid}>
      {cards(count).map((i) => (
        <MarketCardSkeleton key={i} />
      ))}
    </div>
  );
}

/** 我的专家卡片网格（数据首屏加载时使用）。 */
export function ExpertCardsGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className={styles.expertGrid}>
      {cards(count).map((i) => (
        <ExpertCardSkeleton key={i} />
      ))}
    </div>
  );
}

/** 我的专家 tab 内容骨架：统计/筛选工具栏 + 卡片网格。 */
export function ExpertsTabBodySkeleton() {
  return (
    <>
      <div className={styles.gridToolbar}>
        <div className={styles.toolbarLeft}>
          <Bone width={64} height={12} radius={4} />
          <Bone width={150} height={26} radius={8} />
        </div>
        <div className={styles.toolbarRight}>
          <Bone width={220} height={32} radius={8} />
          <Bone width={104} height={26} radius={8} />
          <Bone width={30} height={30} radius={8} />
          <Bone width={98} height={32} radius={8} />
          <Bone width={122} height={32} radius={8} />
        </div>
      </div>
      <div className={styles.expertGrid}>
        {cards(6).map((i) => (
          <ExpertCardSkeleton key={i} />
        ))}
      </div>
    </>
  );
}

/** `/acp`：说明 + 新建按钮 + 客户端卡片网格（与真实页面同一内容卡）。 */
export function AcpSkeleton() {
  return (
    <ShellSkeletonFrame>
      <div className={styles.acpToolbar}>
        <div className={styles.acpText}>
          <Bone width={420} height={12} radius={4} />
          <Bone width={300} height={10} radius={4} />
        </div>
        <Bone width={88} height={32} radius={8} />
      </div>
      <ChannelCardsGridSkeleton count={4} />
    </ShellSkeletonFrame>
  );
}
