# SeeSum Design System

> 克制·自然·精准

SeeSum 的视觉系统以低饱和森林绿为核心，搭配雪白与暖灰表面色，营造安静、自然、可信赖的资产管理界面。SF Pro 字体家族提供精确的排版层级，药丸形交互元素和大圆角卡片传递柔和的手感，极细边框与弱阴影构建克制的层次。

## Colors

| Token | Value | Role |
|-------|-------|------|
| `--forest` | `#1c3a13` | 主品牌色：按钮背景、活跃状态、标题强调、侧边栏选中态 |
| `--forest-soft` | `#e7f1dc` | 森林绿浅底：选中态背景、pill.green、侧边栏 hover |
| `--snow` | `#f8f9f4` | 页面主背景、输入框背景、抽屉背景 |
| `--surface` | `#fffffb` | 卡片表面色，比 snow 略暖的纯白 |
| `--pale` | `#b9dc8d` | 装饰性浅绿：进度条、图表强调色 |
| `--warm` | `#f1f3ec` | 暖灰次级背景：pill 默认底色、按钮 soft 变体 |
| `--frost` | `#e8ece2` | 霜灰：分隔线附近区域 |
| `--line` | `rgba(31, 59, 25, 0.07)` | 全局细边框色，森林绿的极低透明度 |
| `--muted` | `#737a6d` | 次要文字、标签、描述文本 |
| `--weak` | `#9ea594` | 更弱的辅助文字、monospace 元数据 |
| `--text` | `#11170f` | 主标题和强调文字 |
| `--body-text` | `#2f352d` | 正文文字 |
| `--danger` | `#9b5147` | 危险操作：删除、丢失状态 |
| `--shadow` | `0 18px 50px rgba(28, 58, 19, 0.055)` | 卡片默认阴影，森林绿半透明 |

### Status Colors

| Status | Background | Text |
|--------|-----------|------|
| Active（服役中） | `#eef7e6` | `#437d2b` |
| Retired（已退役） | `#f0f1ed` | `#787f73` |
| Sold（已卖出） | `#e5edf5` | `#3b6690` |
| Lost（丢失） | `#fbf0ec` | `#aa5c4a` |

## Typography

### Font Families

| Role | Family | Fallback |
|------|--------|----------|
| Display（大数字、指标） | SeeSum Display | Inter, Segoe UI, system-ui, sans-serif |
| Body（正文、UI 文字） | SeeSum Text | OPPOSans, Inter, Segoe UI, system-ui, sans-serif |
| Mono（资产编号、元数据） | SeeSum Mono | IBM Plex Mono, Cascadia Mono, monospace |

SeeSum Display、SeeSum Text、SeeSum Mono 均为 SF Pro 系列的本地 woff2/woff 字体文件，通过 `@font-face` 在 globals.css 中声明。字体文件存放于 `public/fonts/`。

### Type Scale

| Role | Size | Line Height | Weight | Usage |
|------|------|-------------|--------|-------|
| Page title (h1) | 28px | 34px | 500 | 页面主标题 |
| Section title (h2) | 18px | 24px | 500 | 区块标题 |
| Subsection (h3) | 15px | 20px | 500 | 子区块标题 |
| Body | 14px | 22px | 400 | 正文段落 |
| Label | 13px | 18px | 400 | 表单标签、辅助说明 |
| Caption | 12px | 16px | 400 | 次要信息、标签 |
| Metric value | 28px | 34px | 500 (Display) | 仪表盘大数字 |
| Hero number | 48–56px | 64px | 500 (Display) | 首页资产总额 |

### Letter Spacing

- 正文和 UI 元素：`0`
- Display 大数字：`-0.01em` 至 `-0.02em`
- Mono 元数据：`0.01em`

## Spacing & Layout

**Base unit:** 4px（细微调整），8px（标准间距）

**Density:** 舒适紧凑，介于宽松和密集之间

| Element | Spacing |
|---------|---------|
| 页面内边距 | 28px 30px |
| 区块间距 | 26px |
| 卡片内边距 | 20px |
| 表单字段间距 | 14px |
| 紧凑元素间距 | 6–10px |

### Border Radius

| Element | Radius |
|---------|--------|
| 卡片 | 24px |
| 按钮 / Pill | 999px（全圆角） |
| 输入框 | 10px |
| 日历弹窗 | 20px |
| 详情页区块 | 22px |
| 信息网格项 | 18px |
| 下拉菜单 | 14px |

### Layout Structure

- **App Shell**：左侧 236px 侧边栏 + 右侧自适应主区域，CSS Grid 实现
- **Dashboard**：主内容 + 340px 右侧洞察面板，两栏布局
- **资产详情**：最大宽度 1320px，Hero 区 + 指标网格 + Tab 面板
- **响应式断点**：1100px（双栏变单栏）、760px（侧边栏折叠）

## Components

### Primary Button (`.btn`)
Solid forest green background, snow white text, pill shape (999px radius). Padding 9px 17px, min-height 38px.

### Light Button (`.btn-light`)
White background, forest green text, 1px `rgba(28, 58, 19, 0.1)` border, pill shape. Soft shadow `0 10px 28px rgba(28, 58, 19, 0.06)`.

### Secondary Button (`.btn.secondary`)
Transparent background, forest green text, forest green border.

### Soft Button (`.btn.soft`)
Warm gray background (`--warm`), forest green text, transparent border.

### Danger Button (`.btn.danger`)
Danger color background and border.

### Card (`.card`)
Surface white background, 1px `--line` border, 24px radius, default shadow, 20px padding.

### Metric Card (`.metric-card`)
Card variant with metric label + large display value. `.primary` variant uses forest green background with snow white text.

### Pill / Badge (`.pill`)
Inline-flex, pill shape, warm gray background, compact text. `.green` variant uses forest-soft background. `.danger` variant uses warm red.

### Status Badge (`.status-badge-capsule`)
Height 26px, pill shape, 12px font, includes a 6px colored dot indicator.

### Input / Select / Textarea
Full width, 1px `--line` border, 10px radius, snow background, 11px 12px padding.

### Toolbar Input
Pill-shaped (999px radius), white background, subtle border, compact padding. Focus state adds forest green border and soft ring.

### Drawer (`.drawer`)
Fixed overlay with `rgba(17, 20, 15, 0.22)` backdrop. Panel slides from right, max 720px width, snow background.

### Record Drawer (`.record-drawer-panel`)
520px width, three-row grid layout (head / form / footer), snow background, subtle left shadow.

### Toast (`.asset-toast`)
Fixed bottom-right, pill shape, forest green background, snow white text.

### Segmented Control (`.segmented-control`)
Inline-flex, warm gray background, pill shape. Active segment has white background with soft shadow.

### Date Picker (`.seesum-date-trigger`)
Custom calendar component replacing native `<input type="date">`. Trigger is a 14px radius card with calendar icon. Popover has 20px radius with 7-column grid.

### Asset Card (`.asset-card`)
24px radius, surface white, subtle shadow. Hover lifts card 4px with enhanced shadow. Contains cover image, title, status badge, cost display, tags, and progress bar.

### Asset Cover
Three sizes: thumb (48px), card (80px), large (112px). Two display modes: sticker (image with white drop-shadow outline, -3deg rotation) and clean (simple centered image). Fallback shows category icon with forest green color.

### Confirm Dialog
Fixed overlay, 460px max width, danger icon + copy + action buttons in a 24px radius card.

### Insight Panel (`.insight-panel`)
Sticky sidebar panel, 28px radius, subtle background. Contains sections with top dividers, each with icon + title + content.

## Imagery

- **Asset covers**：用户上传的实物照片，以贴纸风格（sticker）或干净模式（clean）展示
- **Fallback 图标**：当无封面时，使用 Remix Icon 分类图标，森林绿色调
- **图表**：Recharts 渲染的折线图和饼图，使用森林绿色系
- **无装饰性插图**：界面纯粹依赖数据和排版，不使用插画或装饰图形

## Layout Patterns

### Dashboard Page
两栏布局：左侧主内容（总览卡片 + 图表 + 最近资产列表），右侧 340px 洞察面板（订阅支出、到期提醒、续费提醒）。

### Asset List Page
工具栏（搜索 + 筛选 + 视图切换）+ 卡片网格或列表视图。卡片网格使用 `repeat(auto-fill, minmax(240px, 1fr))`。

### Asset Detail Page
Hero 区（封面 + 标题 + 状态 + 元数据 + 操作按钮）→ 指标网格（4 列，主指标为森林绿深色卡片）→ Tab 面板（概览 / 成本分析 / 维护记录 / 附加项 / 附件 / 备注）。

### Insights Page
Tab 切换（资产 / 订阅）→ 趋势卡片网格 → 排名列表 → 分类分布。

## Do's and Don'ts

### Do
- 使用 `--forest` 作为主操作色，保持品牌一致性
- 卡片使用 24px 圆角 + 1px 细边框 + 弱阴影的三层组合
- 数字使用 SeeSum Display 字体，正文使用 SeeSum Text
- 保持紧凑的信息密度，避免大面积留白浪费桌面空间
- 使用药丸形（999px）作为按钮和标签的默认圆角

### Don't
- 不要使用高饱和色彩或强渐变
- 不要使用玻璃拟态（blur + transparency）
- 不要使用厚重阴影或深色叠加层
- 不要使用传统后台管理系统的蓝灰色调
- 不要使用消费类 App 的彩色卡片堆叠风格
- 不要在卡片上使用 32px+ 的过度圆角
- 不要使用原生 `<input type="date">`，统一使用 DatePicker 组件
