# 07. 页面与组件

> 全部 UI 集中在 `src/components/*`,由 `src/app/*/page.tsx` 引用。本节按"页面 → 组件树 → 关键交互"组织。

## 7.1 路由概览

| 路径 | 入口文件 | 渲染策略 | 关键组件 |
| :--- | :--- | :--- | :--- |
| `/` | [page.tsx](file:///h:/WORK/SeeSum/src/app/page.tsx) | RSC | `DashboardInsightsPanel` / `TrendChartCard` / `CategoryPie` |
| `/assets` | [assets/page.tsx](file:///h:/WORK/SeeSum/src/app/assets/page.tsx) | RSC 壳 + 客户端组件 | `AssetManager` |
| `/assets/[id]` | [assets/[id]/page.tsx](file:///h:/WORK/SeeSum/src/app/assets/%5Bid%5D/page.tsx) | RSC | `AssetDetailActions` / `AssetRecordDrawer` |
| `/subscriptions` | [subscriptions/page.tsx](file:///h:/WORK/SeeSum/src/app/subscriptions/page.tsx) | RSC 壳 | `SubscriptionManager` |
| `/timeline` | [timeline/page.tsx](file:///h:/WORK/SeeSum/src/app/timeline/page.tsx) | RSC | `TimelineFilterToolbar` |
| `/insights` | [insights/page.tsx](file:///h:/WORK/SeeSum/src/app/insights/page.tsx) | RSC 壳 | `InsightsClient` |
| `/locations` | [locations/page.tsx](file:///h:/WORK/SeeSum/src/app/locations/page.tsx) | RSC 壳 | `LocationManager` |
| `/taxonomy` | [taxonomy/page.tsx](file:///h:/WORK/SeeSum/src/app/taxonomy/page.tsx) | RSC 壳 | `TaxonomyManager` |
| `/reminders` | [reminders/page.tsx](file:///h:/WORK/SeeSum/src/app/reminders/page.tsx) | RSC 壳 | `ReminderCenterList` |
| `/trash` | [trash/page.tsx](file:///h:/WORK/SeeSum/src/app/trash/page.tsx) | RSC 壳 | `TrashManager` |
| `/settings` | [settings/page.tsx](file:///h:/WORK/SeeSum/src/app/settings/page.tsx) | RSC 壳 | `CurrencySettings` 等 |

## 7.2 全局外壳

### `src/app/layout.tsx`

- 引入 `remixicon/fonts/remixicon.css` 与 `src/app/globals.css`。
- 在 `<head>` 注入预水合脚本(主题与暗色模式)。
- `<body>` 内挂 `Suspense` 包裹的 `RefreshIndicator` 与 `AppShell`。

### `src/components/app-shell.tsx`

- 渲染侧栏品牌、展开 / 收起图标按钮、分组导航和主区域；外观控件位于设置页，不再放在侧栏底部。
- 监听 `document.body.dataset.seesumSection` 与自定义事件 `seesum-section-change`,在 `pathname.startsWith("/assets/")` 且 section 为 `subscriptions` 时高亮"订阅服务"项。
- 导航高亮规则: `activeSection` 优先,否则 `pathname` 匹配。

### `src/components/theme-switcher.tsx`

- 在「设置 → 显示偏好」直接展示 4 个主题与明暗模式按钮，带 `data-theme-choice` / `data-mode-choice` 属性；点击立即生效，不再使用侧栏弹层。
- 主题: `forest / soft-blue / cafe-beige / fresh-white`。
- 模式: `light / dark`。

## 7.3 首页 `/`

文件: [src/app/page.tsx](file:///h:/WORK/SeeSum/src/app/page.tsx)

布局:
- 顶部:页面标题 + 「新增资产」入口(`/assets`)。
- 概览大卡片:当前持有资产总额、当前日均成本、累计购入金额、资产数量。
- 状态条:服役中 / 已退役 / 已卖出 / 丢失(进度条宽度按比例)。
- 双列网格:
  - 左侧 `TrendChartCard` 累计价值曲线(`thisYearTrend` + `allTrend`)。
  - 右侧 `CategoryPie` 分类饼图。
- 列表双列:「最近新增资产」「高价值资产」(均链接到详情)。
- 右侧 `aside.insight-panel`:
  - 「今日洞悉」标题
  - 订阅支出汇总(年度 / 本月)
  - `DashboardInsightsPanel`(最多 4 条,超出显示「还有 X 条事项」)

数据: `await getDashboard()` 全部由 `src/lib/metrics.ts` 提供,使用 `prisma.aggregate` / `groupBy` 优化。

## 7.4 资产管理 `/assets`

组件: `AssetManager`

关键功能:
- 列表 + 筛选:状态、分类、标签、位置(默认包含子位置)、关键字搜索。
- 排序: 购买日期、添加时间、价格、日均成本、分类分组。
- 卡片菜单: 右键 / 长按,统一由 `useContextMenu()` 处理。
- Drawer 操作: 新增 / 编辑(`AssetDrawer` + `AssetForm`)、维护记录/附加项(`AssetRecordDrawer`)、删除/置入回收站。
- 搜索防抖 + 筛选请求 `AbortController` 取消(走 `request-abort.ts` 的 `isAbortError`)。

## 7.5 资产详情 `/assets/[id]`

- 服务端读取 `asset` + 全部关系(维护、附加项、附件、提醒)。
- 头部: 状态、目标(金额/天数)、操作按钮(`AssetDetailActions`)。
- 概览区: 当前日均成本、目标进度、剩余天数。
- 维护/附加项列表: 内联编辑/删除走专用子路由。
- 附件: 卡片化预览,直链 `uploads/[...path]`。

## 7.6 订阅服务 `/subscriptions`

组件: `SubscriptionManager`

- 与资产管理共用 `Asset` 表;`isSubscription = true` 区分。
- 卡片字段: 名称、当前周期(`billingCycleLabel`)、下次续费、年度/月度成本、状态徽章。
- 列表分组/筛选: 状态(`subStatus`)、周期、价值评分、自动续费。
- 详情入口跳 `/assets/[id]`(共享详情页)。

## 7.7 订阅详情

- `subscription-detail-page.tsx`: 主体 RSC。
- `use-subscription-detail-actions.ts`: 抽离的交互 hook(上传、状态、账单 Drawer、toast、删除确认)。
- `subscription-bill-drawer.tsx`: 账单录入/编辑。
- 续费信息提醒口径与 `subscription-cost.ts` 一致(年度 ≈ 月度 × 12)。

## 7.8 时间线 `/timeline`

组件: `TimelineFilterToolbar` + RSC 数据 + 客户端筛选

- 按 `purchaseDate / soldDate / retiredDate / lostDate` 拆成事件。
- 筛选: 时间范围、事件类型、分类、状态、排序、资产名搜索。
- 卡片可直跳资产详情。

## 7.9 趋势分析 `/insights`

组件: `InsightsClient` + `DailyCostAnalysis` + `TrendChartCard` + `charts.tsx`

- 累计价值曲线(自适应步长)。
- 日均成本对数趋势(最多 120 个采样点,带目标参考线)。
- 排序排行(日均成本 TOP 5)。

## 7.10 位置管理 `/locations`

组件: `LocationManager` + `LocationTreeSelect`

- 树状 CRUD,父子关系通过 `parentId` 维护。
- 子树筛选能力: `descendantLocationIds` 在 `locations.ts`。
- 支持"包含子位置"深度筛选。

## 7.11 分类与标签 `/taxonomy`

组件: `TaxonomyManager`

- 分类: 启用/禁用、图标/颜色、删除前迁移资产。
- 标签: 多维度分组(`group` 字段)、合并、排序。
- 元数据查询: `GET /api/meta` 单独加载,避免跟随资产筛选反复拉取。

## 7.12 提醒中心 `/reminders`

组件: `ReminderCenterList`

- 系统项(订阅续费/保修到期)与手动项(`CUSTOM`)统一显示。
- 状态徽章:`overdue / today / upcoming / normal`。
- 操作: 标记完成 / 忽略 / 删除(CUSTOM 可物理删)。
- 数据由 `src/lib/reminder-center.ts` 的 `buildReminderCenterItems` 聚合。

## 7.13 回收站 `/trash`

组件: `TrashManager`

- 列表: 已软删除的资产/订阅。
- 操作: 恢复 / 永久清空(后者用 `DELETE /api/trash/[id]`)。
- 永久清空是物理删除,UI 上需要二次确认。

## 7.14 设置 `/settings`

- `settings/layout.tsx` 提供左侧分组导航、右侧详情；窄屏改为顶部横向导航。
- `/settings` 显示偏好：直接选择主题色、浅色 / 暗色 (`ThemeSwitcher`)，以及货币/取整开关 (`CurrencySettings`，通过 `seesum_currency_rounding` Cookie)。
- `/settings/data` 数据与备份：导出 JSON → `GET /api/export`，并说明附件与恢复边界。
- `/settings/game-integrations` 游戏数据源；`/settings/mcp` AI 与 MCP；`/settings/about` 关于 SeeSum。

## 7.15 通用组件

### `CustomSelect`

- 替代原生 `<select>`,统一样式 + 键盘/鼠标交互。
- 支持树形空格排版、禁用状态、防遮挡。
- 可被 `FormData` 收集(通过 hidden input)。

### `DatePicker`

- 替代 `<input type="date">`。
- 使用 `src/app/globals.css` 中的 `.seesum-date-*` / `.seesum-calendar-*` 类。
- 通过 hidden input 提交,仍兼容现有 `FormData` 流程。
- 已有日期用 `isoDate(...)` 格式化传入。

### `Icon`

- 包装 `remixicon` 字体,统一 `size` 语义(常见: `card / tag / nav`)。

### `charts.tsx`

- 通用 `CategoryPie`、`Tooltip` 等。
- Tooltip 强制设置 `contentStyle` / `itemStyle` / `labelStyle` / `wrapperStyle`,确保暗色模式可读。
- 所有颜色来自 CSS 变量(`var(--chart-category-*)`、`var(--chart-primary)` 等)。

### `skeleton.tsx`

- 列表/详情骨架屏,与主题色一致。

### `refresh-indicator.tsx`

- 顶部 loading bar(`next/navigation` 的 `usePathname` 监听)。

## 7.16 设计语言与排版

- **排版**: 优先使用优雅的圆角等线体,数字精细自适应。
- **数字格式化**: 全部走 `format.ts` 的 `currency` / `dateText`,不要在组件里拼字符串。
- **状态文本**: 使用 `statusLabel` / `reminderTypeLabel` / `billingCycleLabel` 统一。
- **日期控件**: 一律 `DatePicker`,禁用 `<input type="date">`。
- **下拉**: 一律 `CustomSelect` / `LocationTreeSelect`,禁用原生 `<select>`。

## 7.17 数据流约定(客户端)

1. 组件内发起 fetch: 使用 `AbortController` + `request-abort.ts`。
2. 写操作完成后: `await router.refresh()` 触发 RSC 重渲染。
3. 错误处理: 优先用 SeeSum 风格 Drawer / 面板 / 轻量错误提示 / toast,**不**用 `alert/prompt`。
4. 上下文菜单: 卡片右键/长按用 `useContextMenu()`。
