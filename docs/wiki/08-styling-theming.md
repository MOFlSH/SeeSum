# 08. 样式与主题系统

## 8.1 文件组织

```text
src/app/globals.css         入口(顺序 import)
src/styles/
├── foundation.css          基础变量、布局工具类
├── components.css          按钮/输入/卡片/标签等基础组件
├── assets.css              资产/订阅相关页面样式
├── insights.css            趋势分析、日均成本图表
└── taxonomy-location.css   分类/标签/位置管理
```

> 新增样式尽量使用功能域前缀,避免污染已有页面;优先复用 `.card / .btn / .pill / .input / .select / .textarea`。

## 8.2 主题系统

### 8.2.1 入口与运行时

- 根节点上挂 `data-theme` 与 `data-mode` 属性,值由 `src/app/layout.tsx` 中预水合脚本决定。
- 入口逻辑: `src/app/layout.tsx` + `src/components/theme-switcher.tsx`。主题色和明暗模式控件位于「设置 → 显示偏好」，不依赖侧栏或弹层。
- localStorage 键: `seesum-theme`、`seesum-mode`。
- 主题: `forest` (默认) / `soft-blue` / `cafe-beige` / `fresh-white`。
- 模式: `light` / `dark`。
- 设置页主题样本颜色使用 `--theme-swatch-forest`、`--theme-swatch-soft-blue`、`--theme-swatch-cafe-beige`、`--theme-swatch-fresh-white`；浅色与暗色值在 `foundation.css` 中定义，组件不写死颜色。

### 8.2.2 颜色 Token

> **不要**只改 `--forest`。每个主题(含暗色)必须成套覆盖下列语义变量,否则其他主题会继承默认森林绿暗色底。

| 类别 | 变量 |
| :--- | :--- |
| 表面色 | `--snow` / `--surface` / `--surface-raised` / `--surface-muted` / `--surface-muted-strong` / `--warm` / `--frost` |
| 文本 | `--text` / `--body-text` / `--muted` / `--weak` |
| 控件 | `--control-surface` / `--control-surface-soft` / `--control-line` / `--control-shadow` |
| 描边 | `--line` |
| 焦点 | `--focus-ring` |
| 状态 | `--status-active` / `--status-retired` / `--status-sold` / `--status-lost` 等 |
| 主色 | `--forest` / `--forest-soft` |
| 图表 | `--chart-primary` / `--chart-category-1..n` |
| 阴影 | `--shadow` / `--control-shadow` |

### 8.2.3 暗色模式

- `fresh-white` 暗色底色应保持"纯黑灰"走向,不带明显蓝/绿/咖色彩倾向。
- 暗色模式**不**要留下大面积浅底卡片、白色行项目或浅色统计块。
- Recharts 图表必须使用 CSS 变量作为颜色来源;`src/components/charts.tsx` 中的 tooltip 同时设置 `contentStyle` / `itemStyle` / `labelStyle` / `wrapperStyle`,防止暗色 tooltip 外层暗而文字默认黑色。
- 饼图/环图颜色来自 `--chart-category-*`,暗色版本要检查分段区分度、legend 可读性和 tooltip 可读性。

### 8.2.4 主题修改后必查页面

- `/`、`/assets`、`/insights`、`/timeline`、`/subscriptions`、`/locations`、`/taxonomy`
- 重点: 卡片底色、输入/下拉、active pill、状态 badge、图表、tooltip、抽屉、空状态。
- 主题优化只改颜色、背景、边框、阴影、图表色和文字对比时,**不要**顺手改已有固定版式/网格/间距/字号/交互结构。

## 8.3 颜色硬编码禁令

- 组件 / CSS / 内联 style 中**不要**写森林绿相关硬编码值(例如 `#7fa36f`、`#437d2b`、`#f2f8eb`、`rgba(28, 58, 19, ...)`)。
- 应使用语义变量:`--forest`、`--forest-soft`、`--chart-primary`、`--chart-category-*`、`--status-*`、`--line`、`--shadow`、`--control-shadow`。
- 内联 style 也需遵守,例如:
  - 进度条: `style={{ background: 'var(--forest-soft)' }}`
  - 状态点: `style={{ color: 'var(--status-active)' }}`

## 8.4 自定义控件

### 8.4.1 `DatePicker`(`src/components/date-picker.tsx`)

- 替代 `<input type="date">`。
- 配套 CSS: `.seesum-date-*` / `.seesum-calendar-*`(在 `src/app/globals.css` 中)。
- 内部通过 hidden input 提交,继续兼容 `FormData`。
- 传入已有日期用 `isoDate(...)` 格式化。

### 8.4.2 `CustomSelect`(`src/components/custom-select.tsx`)

- 替代原生 `<select>`。
- 支持平滑淡入动画、表单原生 `FormData` 提交、树形空格排版、禁用状态保护、防遮挡定位。
- 列表筛选与表单下拉都应优先使用它。

### 8.4.3 `LocationTreeSelect`(`src/components/location-tree-select.tsx`)

- 基于 `CustomSelect` + `buildLocationTree` 的位置树选择。
- 支持"包含子位置"筛选(在筛选栏常驻)。

## 8.5 图标与字体

- 图标: `remixicon` 字体,通过 `src/components/icon.tsx` 引用,统一 `size: "card" | "tag" | "nav"`。
- 字体: SF Pro (Display / Text) 与 SF Mono 系列,放在 `public/fonts/`,由 `src/app/globals.css` 引用。

## 8.6 响应式策略

- 桌面优先,宽屏两栏布局(`grid cols-2` 等),窄屏自动单栏。
- 移动端长按支持(`useContextMenu` 触摸长按 600ms)。

## 8.7 排版约定

- 数字显示走 `Intl.NumberFormat`(`format.ts` 中 `currency`);按 cookie `seesum_currency_rounding` 决定是否四舍五入到整元。
- 日期显示走 `Intl.DateTimeFormat`(`dateText`),统一 `zh-CN`、`yyyy-MM-dd`。
- 货币精度遵循"高位粗略,低位精细"原则(年度整数、月度 2 位小数、日均 2 位小数)。

## 8.8 进度条 / 状态条

- 状态进度条: `class="status-track"` 内嵌 `span`,通过 `width: %` 与 `className`(`active / retired / sold / lost`)控制颜色。
- 颜色全部走 `--status-*` 变量,避免硬编码。

## 8.9 加载 / 空态

- `skeleton.tsx`: 列表/详情骨架。
- 空态: 走各组件内置的 `Empty` 区块,样式以 `muted` 文字 + 极简插画/图标为主。
