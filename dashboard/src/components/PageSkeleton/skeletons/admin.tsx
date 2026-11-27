import type { CSSProperties } from "react";
import cx from "classnames";

import {
  Bone,
  SkeletonCard,
  SkeletonTabs,
  TextLines,
} from "../../Skeleton/primitives";
import { ShellSkeletonFrame } from "../frames";
import styles from "./admin.module.less";

const cards = (count: number) => Array.from({ length: count }, (_, i) => i);

/** 页内一级 tab 行：Ant Tabs 48.5 + 16 下边距（PageShell.Tabbed 的 tabBar）。 */
function AdminTabs({
  widths,
  active = 0,
  tabbed = false,
}: {
  widths: number[];
  active?: number;
  /** PageShell.Tabbed adds an 8px body inset under the tab bar. */
  tabbed?: boolean;
}) {
  return (
    <div className={cx(styles.tabsRow, tabbed && styles.tabsRowTabbed)}>
      <SkeletonTabs widths={widths} active={active} />
    </div>
  );
}

/** 表格占位：header 行 + 56px 数据行，列宽按真实表格比例。 */
function TableSkeleton({
  columns,
  rows = 8,
  avatarFirst = true,
  lastActions = true,
}: {
  /** Same track list as the real table (CSS grid). */
  columns: string;
  rows?: number;
  avatarFirst?: boolean;
  /** Last track is an icon action cell, not text. */
  lastActions?: boolean;
}) {
  const trackCount = columns.trim().split(/\s+/).length;
  const textCells = Math.max(0, trackCount - 1 - 1 - (lastActions ? 1 : 0));
  return (
    <div
      className={styles.table}
      style={{ "--table-columns": columns } as CSSProperties}
    >
      <div className={styles.tableHead}>
        <Bone width={14} height={14} radius={3} />
        {cards(trackCount - 1).map((i) => (
          <Bone key={i} width={i === 0 ? 64 : 52} height={11} radius={4} />
        ))}
      </div>
      {cards(rows).map((row) => (
        <div key={row} className={styles.tableRow}>
          <Bone width={14} height={14} radius={3} />
          {avatarFirst ? (
            <div className={styles.cellUser}>
              <Bone circle width={28} height={28} />
              <div className={styles.cellLines}>
                <Bone width={72} height={11} radius={4} />
                <Bone width={48} height={9} radius={4} />
              </div>
            </div>
          ) : (
            <Bone width={96} height={12} radius={4} />
          )}
          {cards(textCells).map((i) => (
            <Bone
              key={i}
              width={i % 2 === 0 ? 92 : 64}
              height={i === textCells - 1 ? 18 : 11}
              radius={4}
            />
          ))}
          {lastActions ? (
            <div className={styles.cellActions}>
              <Bone width={28} height={22} radius={6} />
              <Bone width={28} height={22} radius={6} />
              <Bone width={28} height={22} radius={6} />
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

/** `/admin/users`：tab + 提示条 + 搜索工具栏 + 用户表格。 */
export function AdminUsersSkeleton() {
  return (
    <ShellSkeletonFrame>
      <AdminTabs widths={[56, 56, 56, 56, 56, 56, 56]} tabbed />
      <div className={styles.tabbedContent}>
        <div className={styles.notice} />
        <div className={styles.toolbarRow}>
          <Bone width={520} height={32} radius={8} />
          <div className={styles.toolbarRight}>
            <Bone width={104} height={28} radius={8} />
            <Bone width={88} height={32} radius={8} />
            <Bone width={108} height={32} radius={8} />
            <Bone width={104} height={32} radius={8} />
          </div>
        </div>
        <TableSkeleton
          columns="20px 1.55fr 1.3fr .85fr .7fr 1.15fr .95fr .75fr 1.15fr"
          rows={9}
        />
      </div>
    </ShellSkeletonFrame>
  );
}

/** `/admin/usage`：KPI 卡 + 筛选工具栏 + 会话表格。 */
export function AdminUsageSkeleton() {
  return (
    <ShellSkeletonFrame>
      <div className={styles.kpiGrid}>
        {cards(4).map((i) => (
          <SkeletonCard key={i} className={styles.kpiCard}>
            <Bone width={64} height={11} radius={4} />
            <Bone width={96} height={20} radius={4} />
            <Bone width={120} height={10} radius={4} />
          </SkeletonCard>
        ))}
      </div>
      <div className={styles.toolbarRow}>
        <div className={styles.toolbarLeft}>
          <Bone width={190} height={32} radius={8} />
          <Bone width={112} height={32} radius={8} />
          <Bone width={112} height={32} radius={8} />
          <Bone width={104} height={32} radius={8} />
        </div>
        <div className={styles.toolbarRight}>
          <Bone width={220} height={32} radius={8} />
          <Bone width={88} height={32} radius={8} />
          <Bone width={112} height={32} radius={8} />
        </div>
      </div>
      <TableSkeleton
        columns="20px 1.3fr 1.15fr 1.9fr .65fr .8fr 1.1fr"
        rows={9}
        lastActions={false}
      />
    </ShellSkeletonFrame>
  );
}

/** `/admin/models`：对话模型 tab + 可用模型池 + 预置提供商卡片。 */
export function ModelsSkeleton() {
  return (
    <ShellSkeletonFrame>
      <AdminTabs widths={[56, 56, 56, 56, 56]} />
      <SkeletonCard className={styles.poolCard}>
        <div className={styles.poolHead}>
          <div className={styles.poolHeadText}>
            <Bone width={96} height={16} radius={4} />
            <Bone width={420} height={11} radius={4} />
          </div>
          <Bone width={58} height={22} radius={4} />
        </div>
        <div className={styles.poolList}>
          <div className={styles.poolGroupHeader}>
            <Bone width={72} height={12} radius={4} />
            <Bone width={46} height={18} radius={4} />
            <Bone
              width={28}
              height={10}
              radius={4}
              className={styles.pushEnd}
            />
          </div>
          {cards(2).map((i) => (
            <div key={i} className={styles.poolRow}>
              <Bone width={16} height={16} radius={4} />
              <Bone width={148} height={12} radius={4} />
              <Bone width={42} height={18} radius={4} />
              <Bone width={42} height={18} radius={4} />
              <Bone width={42} height={18} radius={4} />
            </div>
          ))}
        </div>
      </SkeletonCard>
      <div className={styles.sectionTitle}>
        <Bone width={96} height={15} radius={4} />
        <Bone width={420} height={10} radius={4} />
      </div>
      <div className={styles.providerTabs}>
        <SkeletonTabs widths={[28, 28]} active={0} />
      </div>
      <div className={styles.providerGrid}>
        {cards(3).map((i) => (
          <SkeletonCard key={i} className={styles.providerCard}>
            <div className={styles.providerHead}>
              <Bone width={32} height={32} radius={8} />
              <Bone width={96} height={14} radius={4} />
              <Bone
                width={48}
                height={10}
                radius={4}
                className={styles.pushEnd}
              />
            </div>
            <div className={styles.providerMeta}>
              <Bone width={72} height={10} radius={4} />
              <Bone width={112} height={10} radius={4} />
            </div>
            <div className={styles.providerMeta}>
              <Bone width={72} height={10} radius={4} />
              <Bone width={92} height={10} radius={4} />
            </div>
            <div className={styles.providerFooter}>
              <Bone width={62} height={24} radius={6} />
              <Bone
                width={72}
                height={10}
                radius={4}
                className={styles.pushEnd}
              />
            </div>
          </SkeletonCard>
        ))}
      </div>
    </ShellSkeletonFrame>
  );
}

/** 插件 / 存储卡片：icon + 标题 + 两行元信息 + 底部操作。 */
function ConfigCardSkeleton({ rows = 2 }: { rows?: number }) {
  return (
    <SkeletonCard className={styles.configCard}>
      <div className={styles.configHead}>
        <Bone width={38} height={38} radius={8} />
        <div className={styles.configTitle}>
          <Bone width={96} height={14} radius={4} />
          <Bone width={64} height={10} radius={4} />
        </div>
        <Bone width={54} height={18} radius={9} />
      </div>
      <div className={styles.configMeta}>
        {cards(rows).map((i) => (
          <div key={i} className={styles.metaRow}>
            <Bone width={48} height={10} radius={4} />
            <Bone width={i === 0 ? 164 : 112} height={10} radius={4} />
          </div>
        ))}
      </div>
      <div className={styles.configFooter}>
        <Bone width={28} height={16} radius={8} />
        <Bone width={100} height={12} radius={4} />
        <Bone width={28} height={24} radius={6} className={styles.pushEnd} />
      </div>
    </SkeletonCard>
  );
}

/** `/admin/plugins`：tab + 开发指南 + 工具栏 + 插件卡片网格。 */
export function AdminPluginsSkeleton() {
  return (
    <ShellSkeletonFrame>
      <AdminTabs widths={[64, 56]} />
      <div className={styles.tabbedContent}>
        <div className={styles.guideBar}>
          <Bone width={12} height={12} radius={3} />
          <Bone width={148} height={12} radius={4} />
        </div>
        <div className={styles.toolbarRow}>
          <Bone width={74} height={12} radius={4} />
          <div className={styles.toolbarRight}>
            <Bone width={104} height={26} radius={8} />
            <Bone width={88} height={26} radius={8} />
            <Bone width={88} height={26} radius={8} />
            <Bone width={104} height={32} radius={8} />
            <Bone width={88} height={32} radius={8} />
          </div>
        </div>
        <div className={styles.configGrid}>
          {cards(3).map((i) => (
            <ConfigCardSkeleton key={i} rows={3} />
          ))}
        </div>
      </div>
    </ShellSkeletonFrame>
  );
}

/** `/admin/backend`：tab + 计数/添加 + 存储后端卡片。 */
export function AdminStorageSkeleton() {
  return (
    <ShellSkeletonFrame>
      <AdminTabs widths={[56, 72]} />
      <div className={styles.tabbedContent}>
        <div className={styles.toolbarRow}>
          <Bone width={64} height={12} radius={4} />
          <Bone width={104} height={32} radius={8} />
        </div>
        <div className={styles.configGrid}>
          {cards(3).map((i) => (
            <ConfigCardSkeleton key={i} rows={3} />
          ))}
        </div>
      </div>
    </ShellSkeletonFrame>
  );
}

/** 安全页：分组标题 + 开关行 + 工具卡片网格。 */
export function SecuritySkeleton() {
  return (
    <ShellSkeletonFrame>
      <AdminTabs widths={[56, 56, 56, 56, 56, 56]} tabbed />
      <div className={styles.securitySection}>
        <div className={styles.securityHead}>
          <Bone width={18} height={18} radius={4} />
          <Bone width={64} height={15} radius={4} />
        </div>
        <TextLines lines={2} width={640} lastWidth={420} height={10} gap={8} />
        <div className={styles.switchRow}>
          <Bone width={36} height={20} radius={10} />
          <Bone width={220} height={10} radius={4} />
        </div>
        <div className={styles.subTitle}>
          <Bone width={88} height={12} radius={4} />
          <Bone width={132} height={10} radius={4} className={styles.pushEnd} />
        </div>
        <div className={styles.toolGrid}>
          {cards(24).map((i) => (
            <div key={i} className={styles.toolCell}>
              <Bone width={16} height={16} radius={4} />
              <div className={styles.toolText}>
                <Bone width={i % 2 ? 88 : 72} height={11} radius={4} />
                <Bone width={i % 3 ? 64 : 82} height={9} radius={4} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </ShellSkeletonFrame>
  );
}

/** 应用设置页：分段标题 + 环境变量卡片。 */
export function AdvancedSkeleton() {
  return (
    <ShellSkeletonFrame>
      <AdminTabs widths={[56, 56, 56, 56, 56, 56, 56]} tabbed />
      <div className={styles.securitySection}>
        <div className={styles.securityHead}>
          <Bone width={18} height={18} radius={4} />
          <Bone width={64} height={15} radius={4} />
        </div>
        <TextLines lines={2} width={760} lastWidth={520} height={10} gap={8} />
        <SkeletonCard className={styles.envCard}>
          <div className={styles.envHead}>
            <Bone width={14} height={14} radius={3} />
            <Bone width={52} height={11} radius={4} />
          </div>
          {cards(3).map((i) => (
            <div key={i} className={styles.envRow}>
              <Bone width={14} height={14} radius={3} />
              <Bone width={48} height={10} radius={4} />
              <Bone width={300} height={32} radius={6} />
              <Bone width={480} height={32} radius={6} />
              <Bone width={24} height={24} radius={6} />
            </div>
          ))}
        </SkeletonCard>
      </div>
    </ShellSkeletonFrame>
  );
}

/** `/token-usage`：提示条 + 筛选 + KPI + 图表卡片。 */
export function TokenUsageSkeleton() {
  return (
    <ShellSkeletonFrame>
      <div className={styles.infoBanner} />
      <div className={styles.toolbarRow}>
        <div className={styles.toolbarLeft}>
          <Bone width={210} height={32} radius={8} />
          <Bone width={300} height={32} radius={8} />
        </div>
        <div className={styles.toolbarRight}>
          <Bone width={200} height={32} radius={8} />
          <Bone width={160} height={32} radius={8} />
        </div>
      </div>
      <div className={styles.statRow}>
        {cards(6).map((i) => (
          <SkeletonCard key={i} className={styles.statCard}>
            <Bone width={56} height={10} radius={4} />
            <Bone width={88} height={22} radius={4} />
            <Bone width={72} height={10} radius={4} />
          </SkeletonCard>
        ))}
        <Bone width={36} height={90} radius={6} />
      </div>
      <div className={styles.chartRow}>
        {cards(4).map((i) => (
          <SkeletonCard key={i} className={styles.chartCard}>
            <Bone width={64} height={12} radius={4} />
            <div className={styles.chartLegend}>
              <Bone width={44} height={9} radius={4} />
              <Bone width={44} height={9} radius={4} />
            </div>
          </SkeletonCard>
        ))}
      </div>
      <SkeletonCard className={styles.trendCard}>
        <Bone width={72} height={12} radius={4} />
        <div className={styles.chartLegend}>
          <Bone width={44} height={9} radius={4} />
          <Bone width={44} height={9} radius={4} />
        </div>
      </SkeletonCard>
    </ShellSkeletonFrame>
  );
}

/** `/company-context`：一级 tab + 文档卡片。 */
export function CompanyContextSkeleton() {
  return (
    <ShellSkeletonFrame>
      <div className={cx(styles.tabsRow, styles.contextTabs)}>
        <SkeletonTabs widths={[56, 56, 56, 56, 108, 28]} active={0} />
      </div>
      <SkeletonCard className={styles.contextCard}>
        <div className={styles.contextHead}>
          <Bone width={140} height={24} radius={4} />
          <div className={styles.toolbarRight}>
            <Bone width={44} height={22} radius={6} />
            <Bone width={44} height={22} radius={6} />
          </div>
        </div>
        <div className={styles.contextPlaceholder} />
        <Bone width={160} height={18} radius={4} />
        <TextLines lines={5} width={560} lastWidth={380} height={10} gap={10} />
        <Bone width={120} height={18} radius={4} />
        <TextLines lines={3} width={480} lastWidth={320} height={10} gap={10} />
      </SkeletonCard>
    </ShellSkeletonFrame>
  );
}

/** `/pwa-debug`：居中诊断卡片列。 */
export function PwaDebugSkeleton() {
  return (
    <div className={styles.pwaPage}>
      <div className={styles.pwaColumn}>
        <Bone width={120} height={24} radius={4} />
        <Bone width={280} height={12} radius={4} />
        {cards(8).map((i) => (
          <SkeletonCard key={i} className={styles.pwaCard}>
            <Bone circle width={18} height={18} />
            <div className={styles.pwaText}>
              <Bone width={i % 3 === 0 ? 168 : 120} height={12} radius={4} />
              <Bone width={i % 2 === 0 ? 280 : 200} height={10} radius={4} />
            </div>
          </SkeletonCard>
        ))}
      </div>
    </div>
  );
}

/** Fallback for legacy pages that are not individually modelled. */
export function GenericShellSkeleton() {
  return (
    <ShellSkeletonFrame>
      <AdminTabs widths={[56, 56, 56]} />
      <div className={styles.toolbarRow}>
        <Bone width={96} height={12} radius={4} />
        <Bone width={104} height={32} radius={8} />
      </div>
      <div className={styles.configGrid}>
        {cards(3).map((i) => (
          <ConfigCardSkeleton key={i} rows={2} />
        ))}
      </div>
    </ShellSkeletonFrame>
  );
}

/** 插件 / 存储卡片网格（页内加载直接替换网格本身）。 */
export function ConfigCardsGridSkeleton({
  count = 3,
  rows = 3,
}: {
  count?: number;
  rows?: number;
}) {
  return (
    <div className={styles.configGrid}>
      {cards(count).map((i) => (
        <ConfigCardSkeleton key={i} rows={rows} />
      ))}
    </div>
  );
}

/** 会话详情抽屉：身份卡 + 消息气泡骨架。 */
export function TranscriptSkeleton() {
  return (
    <div className={styles.transcript}>
      <div className={styles.transcriptHero}>
        <Bone circle width={44} height={44} />
        <div className={styles.transcriptHeroText}>
          <Bone width={120} height={14} radius={4} />
          <Bone width={240} height={10} radius={4} />
          <Bone width={200} height={10} radius={4} />
        </div>
      </div>
      {cards(4).map((i) => (
        <div key={i} className={styles.transcriptRow}>
          <Bone circle width={28} height={28} />
          <div className={styles.transcriptBubble}>
            <Bone width={i % 2 ? "34%" : "52%"} height={10} radius={4} />
            <Bone width={i % 2 ? "78%" : "88%"} height={10} radius={4} />
            <Bone width={i % 2 ? "46%" : "64%"} height={10} radius={4} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** 远程桌面：分段切换 + 一个大面板（与 `PageShell pathTabs` 同构）。 */
export function RemoteDesktopSkeleton() {
  return (
    <ShellSkeletonFrame actions={<Bone width={176} height={32} radius={8} />}>
      <div className={styles.remotePanel} />
    </ShellSkeletonFrame>
  );
}
