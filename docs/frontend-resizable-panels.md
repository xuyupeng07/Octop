# 可拖拽面板宽度/高度（前端）

Dashboard 里所有可调整大小的面板都走同一套控制器，避免每个页面重复实现拖拽逻辑。

## 核心

- [`dashboard/src/hooks/useResizablePanel.ts`](../dashboard/src/hooks/useResizablePanel.ts)
  —— 唯一的拖拽状态机：指针拖拽、rAF 批量写 DOM、松手才提交 React state /
  localStorage、上下限收敛、键盘、双击重置、`role="separator"` ARIA。
- [`dashboard/src/components/RailEdgeControl.tsx`](../dashboard/src/components/RailEdgeControl.tsx)
  —— 接缝上的视觉控件：整条竖线可拖，中间保留折叠/展开按钮（按钮层级更高，互不抢占）。
  主导航、对话历史栏、聊天右侧 Dock、工作区目录/文件分割线都用它；右侧面板传
  `chevron="right"` 让折叠箭头朝外。工作区目录树收起后，展开入口放在工作区顶部
  工具栏（`PanelLeftOpen` 小按钮），不再把悬浮按钮压在面板裁切边缘 + 文件列表上。
- 页面级列表栏使用 [`dashboard/src/hooks/useHorizontalResize.ts`](../dashboard/src/hooks/useHorizontalResize.ts)
  —— `useResizablePanel` 的兼容包装，按句柄相邻元素自动定位被调整的面板。

## 交互契约

| 行为 | 约定 |
| --- | --- |
| 拖动 | 按下手柄后整条接缝跟随指针；拖动期间关闭宽度过渡，写 DOM 不触发子树重渲染 |
| 提交 | 仅在 pointerup 时写 React state + `localStorage`，刷新后恢复 |
| 边界 | 读取与拖动都收敛到 `[min, max]`；`max` 可以是函数（如按视口比例） |
| 键盘 | `←/→`（水平）或 `↑/↓`（垂直）每次 8px，Shift 为 32px；`Home/End` 到最小/最大 |
| 重置 | 双击手柄恢复默认宽度 |
| 无障碍 | 手柄是 `role="separator"`、可 Tab 聚焦、带 `aria-valuenow/min/max/orientation` |
| 持久化 | 每设备一份，key 统一为 `octop:<surface>:width`；不写服务端偏好 |

## 当前接入面

| 面板 | 控制器 | 存储 key | 范围 / 默认 |
| --- | --- | --- | --- |
| 桌面主导航（含 minimal） | `useResizablePanel` | `octop:sidebar:width` | 200–420 / 220 |
| 对话历史栏 | `useResizablePanel`（经 `useChatSidebarState`） | `octop:chat-sidebar:width` | 200–360 / 248 |
| 聊天右侧 Dock（宽度） | `useResizablePanel`（经 `usePanelResize`） | `octop:chat-dock:size`（JSON） | ≥280，≤70% 视口 / 560 |
| 聊天底部 Dock（高度） | 同上 | 同上（`bottomHeight`） | ≥280，≤75% 视口 / 380 |
| 知识库列表 / 文档树 | `useHorizontalResize` | `octop:knowledge-bases:sidebar-width`、`…:doc-tree-width` | 220–480 / 280、180–420 / 220 |
| 技能包列表 | `useHorizontalResize` | `octop:skill-packages:sidebar-width` | 200–480 / 280 |
| Agent 工作区目录树 | `useHorizontalResize` | `octop:workspace-drawer-tree-width` | 180–420 / 240 |

移动端抽屉宽度固定，不参与拖拽；只有桌面展开态提供手柄。

## 新增一个可拖拽面板

1. 选定一个每设备持久化 key，例如 `octop:my-panel:width`。
2. 用控制器：

   ```tsx
   const panelRef = useRef<HTMLDivElement>(null);
   const { size, isResizing, startResize, handleProps } = useResizablePanel({
     min: 200,
     max: 480,
     defaultSize: 280,
     storageKey: "octop:my-panel:width",
     targetRef: panelRef,
     // 需要同时维护 min-width 等额外样式时才传：
     applySize: (el, width) => {
       el.style.width = `${width}px`;
       el.style.minWidth = `${width}px`;
     },
   });
   ```

3. 面板渲染用 `size`（拖动过程中由控制器直接写 DOM，不依赖重渲染）；拖动结束
   `isResizing` 为 false，可据此恢复过渡动画。
4. 手柄：

   ```tsx
   <div
     {...handleProps}
     aria-label={t("myPanel.resize", "调整面板宽度")}
     onPointerDown={startResize}
   />
   ```

   接缝类布局（带折叠按钮）直接给 `RailEdgeControl` 传
   `onResizeStart={startResize}` 和 `resizeGripProps={handleProps}`，不要另写
   拖拽监听。面板在接缝右侧（右侧 Dock）时传 `side="start"` + `chevron="right"`，
   左侧列表栏传 `side="end"`（默认箭头朝左）。接缝紧贴一个 `overflow: hidden`
   容器边缘时，不要让按钮居中跨在边界上（会被裁掉半个）；把展开入口放到该面板
   的工具栏，或把按钮整体挪进面板内。
5. 页面级列表栏如果句柄与被调整元素是相邻兄弟，优先用 `useHorizontalResize`，
   少写一个 ref。
6. 手柄要保证可见焦点（`focus-visible` 高亮），拖动时给被调整容器加
   `transition: none`。

## 约束

- 不要再写 `document.addEventListener("pointermove")` 的私有拖拽；统一走
  `usePointerDragSession` / `useResizablePanel`。
- 不要在 pointermove 里 `setState` —— 会重渲染列表/iframe，必须写 DOM，松手提交。
- 面板内部含 iframe 时（Dock），拖动期间由现有 `data-dock-resizing` 样式禁用
  iframe 的指针事件，避免指针被 iframe 吃掉。
- 方向语义：`invert: true` 表示手柄在被调整面板的右侧/下侧（向左/上拖动变大），
  右侧 Dock 与历史栏折叠态都用这个约定。
