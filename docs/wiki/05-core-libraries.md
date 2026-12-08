# 05. 核心库函数

> 本节按"领域"分组,梳理 `src/lib/*` 中关键函数/对象的签名、行为与边界。详细函数级说明请直接看源文件。

## 5.1 持久化入口 — `prisma.ts`

```ts
// src/lib/prisma.ts
export const prisma: PrismaClient
```

- 使用 `globalThis.prisma` 缓存(Next.js HMR 复用)。
- 通过 `PrismaBetterSqlite3({ url: ... })` 适配器接入 better-sqlite3。
- `log`: 开发环境 `["error", "warn"]`,生产仅 `["error"]`。
- 默认数据库文件: `process.env.DATABASE_URL ?? "file:./data/seesum.db"`,注意适配器会去掉 `file:` 前缀后传入 better-sqlite3。

> 任何 lib/服务要操作数据库都应 `import { prisma } from "@/lib/prisma"`。**不要**在 route 或组件中 `new PrismaClient()`。

## 5.2 日期工具 — `date.ts`

| 函数 | 行为 |
| :--- | :--- |
| `parseDate(value)` | 把字符串解析为 `Date`,无效返回 `null` |
| `endDateForStatus({status, soldDate, retiredDate, lostDate})` | 根据 `status` 返回合适的"结束日期" |
| `daysBetween(start, end?)` | 通用天数差,至少 0;`end` 缺省为 `new Date()` |
| `positiveDaysBetween(start, end?)` | 正数周期天数,<=0 时返回 `null`(供成本分母) |
| `heldDays(start, end?)` | 至少 1,避免除零(供日均成本) |
| `inclusiveDays(start, end?)` | 至少 1 的"包含两端"逻辑(默认 +1 天) |

> 约定: 任何新的"日期差"需求必须复用上述函数,不要在组件/服务中手写新的 `daysBetween` 变体。

## 5.3 文本/货币格式化 — `format.ts`

| 导出 | 类型 | 用途 |
| :--- | :--- | :--- |
| `statusLabel` | `Record<string,string>` | `ACTIVE → 服役中` 等 |
| `reminderTypeLabel` | `Record<string,string>` | `SUBSCRIPTION_RENEWAL → 订阅续费` 等 |
| `billingCycleLabel` | `Record<string,string>` | 订阅周期中文标签(统一入口) |
| `currency(value?)` | `(value?: number \| null) => string` | 走 `Intl.NumberFormat`;根据 cookie `seesum_currency_rounding` 决定是否"四舍五入到整元" |
| `dateText(value?)` | `(value?: string \| Date \| null) => string` | `yyyy-MM-dd` 中文本地化 |
| `daysBetween(start, end?)` | 包装 `date.ts` 的版本,保证至少 1 |
| `assetEndDate(asset)` | 包 `endDateForStatus`,但**带资产字段** |
| `dailyCost(asset)` | 计算单资产日均成本(走 `cost-utils` 的 `netCostAfterSale`) |

> `getCurrencyFormatPreference()`: 通过 `next/headers.cookies` 或 `document.cookie` 同步读取,在 RSC 与客户端一致。
> 服务端 fallback 来自 `require("next/headers")`;若调用失败返回 `false`(即默认不四舍五入)。

## 5.4 成本工具 — `cost-utils.ts`

| 函数 | 用途 |
| :--- | :--- |
| `resolveIncludeInCost({ includeInCost, included, cost, amount })` | 决定该项是否计入总投入:优先 `includeInCost`,回退 `included`,最后看金额是否 > 0 |
| `syncAddOnIncludeFlags(includeInCost)` | 写入 `AddOn` 时同步 `includeInCost` 与旧字段 `included` |
| `totalInvestedCost({ price, addOns, maintenanceRecords })` | 总投入 = `price + Σ(includeInCost=true 的 addOn) + Σ(includeInCost=true 的 maintenance)` |
| `netCostAfterSale({ totalCost, status, soldPrice })` | 已卖出: `totalCost - soldPrice`;其他: `totalCost` |
| `currentAssetAmount({ status, price, soldPrice })` | 卖出/丢失返回 0,其他返回 `price` |

> 资产详情页"日均成本"基于 `totalInvestedCost` 计算;`status = SOLD` 时基于 `netCostAfterSale`。

## 5.5 订阅成本 — `subscription-cost.ts`

| 函数 | 用途 |
| :--- | :--- |
| `subscriptionCycleDays(asset)` | 周期固定天数(MONTHLY=30, QUARTERLY=90, HALF_YEARLY=180, YEARLY=365, CUSTOM 用 `positiveDaysBetween(purchaseDate, nextRenewalDate)`, ONE_TIME = `null`) |
| `estimateSubscriptionCosts(asset)` | 返回 `{ annual, monthly }`;优先使用最近一笔 `paid` 账单的 `amount × 365 / periodDays` 倒推,缺失时按 `price × 倍数` 估算;CUSTOM 按实际天数折算;ONE_TIME 返回 `{ null, null }` |

> 与 `subscription-service.ts` 中的 `calculateMetrics` 互为"轻量版/重量版":首页等列表场景优先使用本文件的 `estimateSubscriptionCosts`;订阅详情页使用 `calculateMetrics`(额外算 `totalSpent`、`subscribedDays`、`daysUntilRenewal`)。

## 5.6 仪表盘聚合 — `metrics.ts`

主入口: `getDashboard()`,返回首页/总览所需数据,所有数据通过 `Promise.all` 并行加载。

```ts
async function getDashboard(): Promise<{
  metrics: {
    currentHolding: number;        // 当前持有金额(不含订阅、卖出、丢失)
    cumulativePurchase: number;    // 累计购入金额
    activeDailyCost: number;       // 当前日均成本
    assetCount: number;            // 资产总数
    activeCount, retiredCount, soldCount, lostCount: number;
    annualSubscription: number;    // 订阅年度总支出
    monthSubscription: number;     // 订阅月度总支出
  };
  categoryDistribution: Array<{name, value, count}>;
  highValueAssets: Asset[];
  costRank: Asset[];               // 按日均成本降序 top 5
  recentAssets: Asset[];
  subscriptions: Asset[];
  dashboardInsightItems: DashboardInsightItem[];
  thisYearTrend: Array<{name, value}>;
  allTrend: Array<{name, value}>;
}>
```

辅助导出:

- `buildMetricSummary({...})`: 把 `aggregate` / `groupBy` 结果整理成 `metrics`。
- `buildCategoryDistribution(groupedRows, categories)`: 类别分布。
- `cumulativeValueAtMonthEnds(assets, monthEnds, formatName)`: 累计价值曲线。
- `allTrendMonthEnds(assets)`: 智能选择步长(1/2/3/6 月)以保证曲线点数可控。

聚合策略:

- 总金额、当前持有、状态计数、分类分布 → `prisma.aggregate` / `groupBy`。
- 排行、趋势、提醒 → 窄字段 `select`,不在趋势点里反复 `filter + reduce` 全资产列表。
- 订阅支出: 过滤 `status = ACTIVE && cycle ≠ ONE_TIME && subStatus ∉ {cancelled, lifetime}`,走 `estimateSubscriptionCosts`。
- 洞悉项: 30 天窗口(`UPCOMING_WINDOW_DAYS = 30`)聚合"即将续费/保修"和"已逾期"四类,合并后返回。
- 已知悉(`dashboard-insight-dismissal.ts`): 用 `localStorage` 存储已忽略的 `dismissKey`,渲染时过滤。

## 5.7 订阅服务 — `subscription-service.ts`

提供:

- 领域类型 / DTO / Zod schemas(详细见 [03 数据模型](03-data-model.md) §3.3.9 与源文件顶部)。
- 计算函数:
  - `addBillingCycle(date, cycle)`: 周/月/季/半年/年的日期平移,处理月末天数回退(防止 1/31 → 2/31)。
  - `buildInitialSubscriptionBill({...})`: 创建订阅时生成首笔 `paid` 账单。
  - `resolveNextRenewalDateAfterBill(asset, bill)`: 新增/编辑账单后推算 `nextRenewalDate`。
  - `calculateMetrics(asset, bills)`: 详情页所需的年化/折算/累计/订阅天数/距离续费天数。
  - `mapToDTO(asset)`: `Asset` → `SubscriptionDTO`,统一 ISO 化日期、状态/频率枚举校验。
- `SubscriptionService` 对象(`async` 写操作入口):
  - `getById(id)`: 详情查询,内部先在事务内 `refreshRenewalDateFromPaidBillPeriods` 推算续费日期。
  - `update(id, data)`: Zod 校验 + 事务写 + 同步 `SUBSCRIPTION_RENEWAL` 提醒。
  - `addBill(subscriptionId, data)`: 事务内写账单 + 推算续费 + 同步提醒。
  - `updateBill(subscriptionId, billId, data)`: 严格校验 `bill.assetId === id`,写后 `refreshRenewalDateFromPaidBillPeriods`。
  - `deleteBill(subscriptionId, billId)`: 同上,删除后 `refreshRenewalDateFromPaidBillPeriods`。
  - `softDelete(id)`: 软删除订阅(走 `deletedAt`)。
- 内部 helper:
  - `syncReminderDate(tx, assetId, oldRenewal, newRenewal)`: 同步 SUBSCRIPTION_RENEWAL 提醒日期(保持提醒相对提前天数不变)。
  - `refreshRenewalDateFromPaidBillPeriods(tx, subscriptionId)`: 依据最近 paid 账单的 `periodEnd` 修正续费日期与价格。

> 凡是订阅相关的写操作,都应该走 `SubscriptionService` 而不是直接 `prisma.asset.update`。

## 5.8 位置树 — `locations.ts`

| 函数 | 用途 |
| :--- | :--- |
| `buildLocationTree(locations)` | 平铺 `Location[]` → `{ roots, nodes }`;`sortOrder + 中文 localeCompare` 排序,递归附加 `fullPath` / `depth` |
| `flattenLocationTree(nodes)` | 树 → 平铺(DFS) |
| `locationFullPath(locations, id)` | 取一个 location 的 `家 / 书房 / 书桌` 形式路径 |
| `descendantLocationIds(locations, id)` | 找某节点及其所有后代 id,用于"包含子位置"筛选 |

> 所有引用位置树/全路径的页面都应复用这里,不要在组件里再写一份构建逻辑。

## 5.9 资产排序 — `asset-sort.ts`

集中定义 `name/category/status/purchaseDate/createdAt/price/dailyCost` 等排序规则,导出工具函数供列表页使用,避免每个页面重复实现。

## 5.10 提醒中心 — `reminder-center.ts`

`buildReminderCenterItems({ today, assets, reminders })`:

- 输入: 当前时间、未删除的资产列表(含订阅/保修/续费字段)、用户创建/系统生成的 `Reminder` 记录。
- 输出统一 `ReminderCenterItem`:
  ```ts
  type ReminderCenterItem = {
    id, recordId?, dismissKey?, title, assetName,
    typeLabel, date, statusLabel, href?,
    daysRemaining, urgency, source: "system" | "manual"
  };
  ```
- `urgency`: `overdue | today | upcoming | normal`(基于 `daysUntil`)。
- 系统项(`source: "system"`):
  - 订阅 `nextRenewalDate`(在 `UPCOMING_WINDOW_DAYS = 30` 内)
  - 资产 `warrantyExpireDate`(同上,仅 `status = ACTIVE`)
- 手动项(`source: "manual"`): 来自 `Reminder` 表,`status = OPEN`,`date` 排在前。

## 5.11 仪表盘洞悉"已知悉" — `dashboard-insight-dismissal.ts`

- `DashboardInsightItem`: 仪表盘右侧洞悉列表的最小数据结构。
- 通过 `localStorage` 保存"已知的洞悉项 key"(通常是 `overdue-renewal-{id}` / `overdue-warranty-{id}`)。
- "已知悉"只清除当前用户已经看过的逾期续费/保修信息,**不**删除资产/订阅/真实提醒记录。

## 5.12 请求取消 — `request-abort.ts`

```ts
abortRequest(controller: AbortController)  // 带 reason 触发 abort
isAbortError(error, signal?)              // 统一判定是否是"被取消"
```

- 列表筛选请求应使用 `AbortController`,过期请求调用 `abortRequest`。
- `catch` 块用 `isAbortError` 过滤预期取消,避免污染 `console.error`。

## 5.13 右键/长按菜单 — `use-context-menu.ts`

```ts
const { activeId, position, close, onContextMenu, onTouchStart, onTouchMove, onTouchEnd } = useContextMenu();
```

- 自带触摸长按(默认 `LONG_PRESS_MS = 600`)。
- 内部维护 `setTimeout` ref + 全局 `click` 监听关闭。
- 菜单定位做"防遮挡"(`alignRight` / `alignBottom`)。
- 新增列表卡片菜单时复用 `useContextMenu()`,**不要**在组件内复制定时器、定位、关闭逻辑。

## 5.14 时间线 — `timeline.ts`

- 把 `Asset` 中的 `purchaseDate / soldDate / retiredDate / lostDate` 转成统一 `TimelineEvent`。
- 按时间范围、事件类型、分类、状态、排序、资产名搜索过滤。
- 时间线页(`/timeline`)直接调用此模块,数据在 RSC 中查询并交给客户端筛选器。

## 5.15 回收站 — `trash.ts` / `trash-ui.ts` / `subscription-trash.ts`

- `trash.ts`: 通用软删除/恢复/永久删除工具。
- `trash-ui.ts`: 回收站页面 UI 状态。
- `subscription-trash.ts`: 订阅专用(订阅删除统一走软删除 → 进回收站,与实物一致)。

## 5.16 其他

- `category-icons.ts`: 分类图标映射(R 名)。
- `serialize.ts`: `Date` → ISO 等序列化辅助。
- `thumbnail.ts`: 封面缩略(`sharp`)。
- `url-validator.ts`: 校验 `serviceUrl` / `manageUrl`。
- `types.ts`: 跨模块共享类型(例如 `Location`)。
