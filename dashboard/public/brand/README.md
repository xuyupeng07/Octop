# 品誉品牌标识

统一存放品誉品牌 Logo，全部为透明背景。优先使用 SVG（可无限缩放），同名 PNG 为 2x 透明位图。

![品牌总览](preview.png)

## 文件清单

| 文件 | 内容 | SVG / PNG 尺寸 |
| --- | --- | --- |
| `pinyu-mark.svg` / `pinyu-mark.png` | 圆形徽标，单独使用 | 1024×1024 / 2048×2048 |
| `pinyu-logo.svg` / `pinyu-logo.png` | 品誉横版标识：徽标 + 品誉 + PINYU | 749×351 / 1498×702 |
| `pinyu-group-logo.svg` / `pinyu-group-logo.png` | 品誉集团横版标识：徽标 + 品誉集团 + PINYU GROUP | 1008×351 / 2016×702 |
| `pinyu-ai-logo.svg` / `pinyu-ai-logo.png` | 品誉 AI 横版标识：徽标 + 品誉 AI + PINYU AI | 935×351 / 1870×702 |
| `pinyu-ai-expert-team-logo.svg` / `.png` | 品誉 AI 专家团横版标识：徽标 + 品誉 AI 专家团 + PINYU AI EXPERT TEAM | 1236×351 / 2472×702 |
| `pinyu-logo-white.svg` / `.png` | 品誉横版，白色文字，适合深色背景 | 同 `pinyu-logo` |
| `pinyu-group-logo-white.svg` / `.png` | 品誉集团横版，白色文字，适合深色背景 | 同 `pinyu-group-logo` |
| `pinyu-ai-logo-white.svg` / `.png` | 品誉 AI 横版，白色文字，适合深色背景 | 同 `pinyu-ai-logo` |
| `pinyu-ai-expert-team-logo-white.svg` / `.png` | 品誉 AI 专家团横版，白色文字，适合深色背景 | 同 `pinyu-ai-expert-team-logo` |
| `preview.png` | 品牌总览预览图（非 Logo 文件） | 1600×1520 |
| `preview-ai-expert-team.png` | 品誉 AI 专家团预览图（非 Logo 文件） | 1600×860 |

## 预览

<img src="pinyu-group-logo.png" width="640" alt="品誉集团">

<img src="pinyu-logo.png" width="480" alt="品誉">

<img src="pinyu-ai-logo.png" width="600" alt="品誉 AI">

<img src="pinyu-mark.png" width="180" alt="品誉徽标">

### 品誉 AI 专家团

![品誉 AI 专家团](preview-ai-expert-team.png)

## 使用说明

- 徽标主色：`#D60210`；浅色背景文字：`#141414`；深色背景文字：`#FFFFFF`。
- 中文字体为思源宋体 CN Bold，拉丁字体为 Times New Roman Bold，所有文字已转曲，不依赖本机字体。
- 徽标本身是「红色实底 + 白色实色图形」，在深色背景上依然清晰；画布四角为透明。
- 徽标直接使用你提供的 `pinyu_badge.svg`：保留原始外圈、环形英文、三个 U 形和「2014」的弯曲排布；只做了亚像素级平滑（最大偏移 < 0.8/1000）和元数据清理，没有重绘或改动企业标识形状。

## 项目接入

仪表盘的 `logo_horizontal_dark.png`、`logo_horizontal_white.png` 已切换为「品誉 AI 专家团」横版；`logo_mark.png`、`logo_mark.svg`、`favico.png`、`favico.svg`、`pwa-192.png`、`pwa-512.png`、`apple-touch-icon.png` 使用同一品誉徽标。页面标题、PWA 名称、加载页和侧边栏左上角标识均已改为「品誉 AI 专家团」。桌面端 `desktop/src/renderer/src/assets/logo_horizontal_*.png` 也已同步。
