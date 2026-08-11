# SeeSum 统计体验优化 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. 每个任务完成后先运行对应验证，再进入下一任务。

**Goal:** 让首页与 `/insights` 复用同一套可信统计口径，并在「统计分析」中统一呈现实物资产、订阅服务和游戏库，同时保持三类金额分域展示。

**Architecture:** 新增 `src/lib/statistics/`，将日期范围、领域计算、数据质量和 DTO 定义为可测试纯函数；Prisma 查询只在服务端查询层执行，页面客户端仅负责 URL 筛选和渲染。保留 `/insights` 路由及现有首页提醒编排，逐步替换 `insights-client.tsx` 和 `metrics.ts` 中的重复聚合，不进行全项目目录重构。

**Tech Stack:** Next.js 15 App Router、React 19、TypeScript、Prisma 7、SQLite、Recharts、Node Test Runner（经 `tsx --test`）、Playwright Chromium。

**Product Source:** `docs/统计页面优化 PRD.md`  
**Test Source:** `docs/统计页面优化测试方案.md`

---

## 1. 实施原则

1. 先锁定口径和测试，再修改 UI。
2. 所有依赖「今天」的纯函数必须接收 `now`，测试中禁止直接依赖系统时间。
3. 首页、统计页、资产/订阅/游戏顶部摘要不得各自实现同名指标公式。
4. P0 不新增生命周期事件表；无法由现有日期可靠还原的历史记录进入数据质量提示。
5. 不把实物投入、订阅支出和游戏投入相加为单一总额。
6. 客户端只接收聚合 DTO 和有限排行，不接收全量资产关系后再计算。
7. Schema 新增索引时同步更新：
   - `prisma/schema.prisma`
   - `prisma/init-db.cjs`
   - `prisma/init-db.ts`
8. 构建前停止 `next dev`，避免 `.next` 刷新导致当前开发页样式失效。

---

## 2. 目标目录与职责

```text
src/lib/statistics/
├── types.ts                    # 查询参数、DTO、数据质量类型
├── range.ts                    # 预设日期、自定义范围、粒度、对比周期
├── asset-statistics.ts         # 实物资产纯计算
├── subscription-statistics.ts  # 订阅纯计算
├── game-statistics.ts          # 游戏纯计算
├── repository.ts               # 窄字段 Prisma 查询
├── service.ts                  # 领域编排、失败隔离、首页摘要
└── test-fixtures.ts            # 纯函数固定测试数据

src/components/statistics/
├── statistics-shell.tsx        # URL 状态、切换过渡、页面骨架
├── statistics-domain-tabs.tsx  # 总览/实物/订阅/游戏
├── statistics-range-filter.tsx # 预设范围与 DatePicker
├── statistics-kpi-grid.tsx     # 通用 KPI 展示
├── statistics-data-quality.tsx # 数据缺口提示
├── statistics-chart-card.tsx   # 图表标题、口径、空状态
├── statistics-rank-list.tsx    # 排行及下钻
└── statistics-content.tsx      # 各业务域内容编排

tests/e2e/
├── statistics.spec.ts
└── statistics-accessibility.spec.ts
```

现有文件处理：

- `src/app/insights/page.tsx`：改为解析 URL、调用统计服务、渲染新统计壳。
- `src/components/insights-client.tsx`：新页面稳定后删除，不保留双算法。
- `src/lib/metrics.ts`：保留首页提醒与最近列表编排，数字指标改用统计服务。
- `src/lib/game-metrics.ts`：复用新游戏纯函数；移除简单平均公式。
- `src/components/charts.tsx`：保留通用图表，增加单位、语义色、可控图例能力。
- `src/styles/insights.css`：继续作为首页与统计域样式入口，新增 `.statistics-*` 前缀。

---

## 3. 核心类型契约

在 `src/lib/statistics/types.ts` 中先定义稳定契约，页面不得直接依赖 Prisma 类型：

```typescript
export type StatisticsScope = "overview" | "assets" | "subscriptions" | "games";
export type StatisticsPreset = "month" | "30d" | "90d" | "year" | "all" | "custom";
export type StatisticsComparison = "none" | "previous" | "year-over-year";
export type StatisticsGranularity = "day" | "week" | "month" | "quarter" | "half-year";

export type StatisticsFilters = {
  scope: StatisticsScope;
  preset: StatisticsPreset;
  from: Date;
  to: Date;
  comparison: StatisticsComparison;
};

export type MetricValue = {
  key: string;
  label: string;
  value: number | null;
  unit: "currency" | "count" | "hours" | "percent" | "currency-per-day" | "currency-per-hour";
  basis: "snapshot" | "period" | "cumulative" | "estimate";
  asOf?: string;
  comparison?: { absolute: number; percent: number | null; message?: string };
};

export type SeriesPoint = {
  key: string;
  label: string;
  from: string;
  to: string;
  values: Record<string, number>;
};

export type DataQualityIssue = {
  code: string;
  domain: "assets" | "subscriptions" | "games";
  count: number;
  message: string;
  href?: string;
};

export type DomainStatistics = {
  metrics: MetricValue[];
  trends: Record<string, SeriesPoint[]>;
  distributions: Array<{
    key: string;
    name: string;
    value: number;
    count?: number;
    color?: string;
    href?: string;
  }>;
  rankings: Array<{
    key: string;
    title: string;
    value: number;
    unit: MetricValue["unit"];
    subtitle?: string;
    href: string;
  }>;
  quality: DataQualityIssue[];
};

export type StatisticsReport = {
  meta: {
    generatedAt: string;
    scope: StatisticsScope;
    preset: StatisticsPreset;
    from: string;
    to: string;
    granularity: StatisticsGranularity;
    comparison: StatisticsComparison;
  };
  overview?: {
    assets: DomainStatistics;
    subscriptions: DomainStatistics;
    games: DomainStatistics;
  };
  domain?: DomainStatistics;
};
```

约束：`StatisticsReport` 不允许出现 `grandTotal`、`combinedTotal` 等跨域合计字段。

---

## 4. 分阶段开发任务

### Task 1：修复测试入口并建立统计测试基线

**Files:**

- Modify: `package.json`
- Create: `src/lib/statistics/test-fixtures.ts`
- Create: `docs/统计页面优化测试方案.md`（本计划已配套交付）

- [ ] **Step 1：先修改测试 scripts**

将现有脚本拆为：

```json
{
  "test:runtime": "node --test scripts/check-node-version.test.cjs scripts/check-native-dependencies.test.cjs",
  "test:unit": "tsx --test \"src/**/*.test.ts\"",
  "test": "npm run test:runtime && npm run test:unit"
}
```

- [ ] **Step 2：验证现有测试入口**

```powershell
npm test
```

Expected：runtime 测试和当前 35 个 TypeScript 测试全部通过。

- [ ] **Step 3：建立固定统计 fixture**

Fixture 的时间固定为 `2026-03-31T00:00:00.000Z`，覆盖：

- ACTIVE / RETIRED / SOLD / LOST 实物资产；
- 计入与不计入成本的附加项、维护记录；
- paid / failed 账单、月付、年付、一次性、取消订阅；
- 数字游戏、实体已卖出游戏、零游玩时长、愿望单、DLC；
- 缺购买日期、缺结束日期、缺账单记录。

- [ ] **Step 4：提交基线**

```powershell
git add package.json src/lib/statistics/test-fixtures.ts docs/统计页面优化测试方案.md
git commit -m "test: establish statistics test baseline" -m "Made-with: Proma"
```

---

### Task 2：实现日期范围、粒度和 URL 参数

**Files:**

- Create: `src/lib/statistics/types.ts`
- Create: `src/lib/statistics/range.ts`
- Create: `src/lib/statistics/range.test.ts`

- [ ] **Step 1：先写失败测试**

至少覆盖：

- 本月从月初到 `now`；
- 30d 含结束日共 30 个自然日；
- 90d、今年、全部；
- 自定义开始日晚于结束日时返回校验错误；
- 结束日晚于今天时截断或拒绝；统一选择“拒绝并返回错误”；
- 上一周期长度完全相同；
- 去年同期处理闰年；
- 全部范围按跨度选择月/季度/半年粒度；
- 无效 `scope`、`preset`、`comparison` 回落默认值。

- [ ] **Step 2：运行 RED**

```powershell
npx tsx --test src/lib/statistics/range.test.ts
```

Expected：FAIL，因为实现文件尚不存在。

- [ ] **Step 3：实现纯函数**

导出：

```typescript
export function parseStatisticsFilters(
  input: Record<string, string | string[] | undefined>,
  now: Date,
  earliestEventDate?: Date | null
): StatisticsFilters;

export function comparisonRange(filters: StatisticsFilters): { from: Date; to: Date } | null;
export function chooseGranularity(from: Date, to: Date): StatisticsGranularity;
export function buildBuckets(filters: StatisticsFilters): Array<{ key: string; from: Date; to: Date; label: string }>;
```

不得在函数内部直接调用 `new Date()` 获取当前时间。

- [ ] **Step 4：运行 GREEN 与类型检查**

```powershell
npx tsx --test src/lib/statistics/range.test.ts
npx tsc --noEmit
```

- [ ] **Step 5：提交**

```powershell
git add src/lib/statistics/types.ts src/lib/statistics/range.ts src/lib/statistics/range.test.ts
git commit -m "feat: define statistics ranges and contracts" -m "Made-with: Proma"
```

---

### Task 3：实现实物资产纯计算

**Files:**

- Create: `src/lib/statistics/asset-statistics.ts`
- Create: `src/lib/statistics/asset-statistics.test.ts`
- Reuse: `src/lib/cost-utils.ts`
- Reuse: `src/lib/date.ts`

- [ ] **Step 1：写核心指标失败测试**

必须断言：

- 当前持有仅包含截至 `to` 仍处于 ACTIVE/RETIRED 的实物资产；
- 当前持有总投入包含 `price + includeInCost add-ons + includeInCost maintenance`；
- 不计入成本的项目不进入总投入；
- 期间新增投入按 Asset/AddOn/Maintenance 各自业务日期进入桶；
- 已卖出/丢失不进入当前持有，但卖出金额进入期间回收；
- ACTIVE 日均成本使用逐资产总投入 ÷ 持有天数后求和；
- 状态趋势输出件数并包含 LOST；
- 缺购买日期不进入趋势，产生质量问题；
- 回收率使用 `soldPrice / totalInvested`。

- [ ] **Step 2：实现输入与输出**

纯函数只接收普通对象：

```typescript
export function buildAssetStatistics(input: {
  assets: AssetStatisticRow[];
  addOns: AssetAddOnStatisticRow[];
  maintenance: AssetMaintenanceStatisticRow[];
  filters: StatisticsFilters;
  buckets: ReturnType<typeof buildBuckets>;
  now: Date;
}): DomainStatistics;
```

- [ ] **Step 3：验证**

```powershell
npx tsx --test src/lib/statistics/asset-statistics.test.ts
npx tsc --noEmit
```

- [ ] **Step 4：提交**

```powershell
git add src/lib/statistics/asset-statistics.ts src/lib/statistics/asset-statistics.test.ts
git commit -m "feat: add physical asset statistics" -m "Made-with: Proma"
```

---

### Task 4：实现订阅纯计算

**Files:**

- Create: `src/lib/statistics/subscription-statistics.ts`
- Create: `src/lib/statistics/subscription-statistics.test.ts`
- Reuse: `src/lib/subscription-cost.ts`

- [ ] **Step 1：写失败测试**

覆盖：

- 期间实际支付只统计 `billDate` 在范围内且 `status === "paid"` 的账单；
- failed、skipped、upcoming 不进入实际支付；
- 已取消订阅过去的 paid 账单仍进入历史实际支付；
- ACTIVE 且非 ONE_TIME/cancelled/lifetime 进入月度、年度估算；
- 最近完整 paid 周期优先于资产配置价；
- 自定义周期按真实天数折算；
- ONE_TIME/lifetime 单独计数，不进入周期估算；
- 无账单产生质量提示，但仍允许展示估算；
- 30 天内待续费排除过期、取消、终身和一次性记录。

- [ ] **Step 2：实现纯函数**

```typescript
export function buildSubscriptionStatistics(input: {
  subscriptions: SubscriptionStatisticRow[];
  bills: SubscriptionBillStatisticRow[];
  filters: StatisticsFilters;
  buckets: ReturnType<typeof buildBuckets>;
  now: Date;
}): DomainStatistics;
```

- [ ] **Step 3：验证并提交**

```powershell
npx tsx --test src/lib/statistics/subscription-statistics.test.ts
npx tsc --noEmit
git add src/lib/statistics/subscription-statistics.ts src/lib/statistics/subscription-statistics.test.ts
git commit -m "feat: separate subscription actual and estimated spend" -m "Made-with: Proma"
```

---

### Task 5：实现游戏纯计算并修复加权成本

**Files:**

- Create: `src/lib/statistics/game-statistics.ts`
- Create: `src/lib/statistics/game-statistics.test.ts`
- Modify: `src/lib/game-metrics.ts`
- Modify: `src/components/game-manager.tsx`
- Reuse: `src/lib/game-cost.ts`

- [ ] **Step 1：写失败测试**

固定样例：

```text
数字游戏：真实成本 150，游玩 10 小时
实体已卖出游戏：真实成本 150，游玩 5 小时
零游玩游戏：真实成本 60，游玩 0 小时
```

整体每小时成本必须为 `(150 + 150) / (10 + 5) = 20`；零游玩游戏不进入分子和分母，但产生质量/覆盖率信息。

同时测试：

- 累计投入包含计入成本 DLC；
- 实体游戏真实成本扣除卖出金额；
- WISHLIST 不进入已拥有游戏数和投入；
- 期间投入按 Game 与 GameAddOn 各自购买日期；
- 通关率分母排除 WISHLIST；
- 平台分布可按数量和投入输出。

- [ ] **Step 2：实现并复用**

```typescript
export function buildGameStatistics(input: {
  games: GameStatisticRow[];
  addOns: GameAddOnStatisticRow[];
  filters: StatisticsFilters;
  buckets: ReturnType<typeof buildBuckets>;
  now: Date;
}): DomainStatistics;
```

`game-manager.tsx` 不再自行用 `dailyCostSum / games.length` 作为核心效率指标；列表筛选摘要复用新纯函数或一个由其导出的轻量 `summarizeGames`。

- [ ] **Step 3：验证并提交**

```powershell
npx tsx --test src/lib/statistics/game-statistics.test.ts
npx tsx --test "src/**/*.test.ts"
npx tsc --noEmit
git add src/lib/statistics/game-statistics.ts src/lib/statistics/game-statistics.test.ts src/lib/game-metrics.ts src/components/game-manager.tsx
git commit -m "feat: add weighted game statistics" -m "Made-with: Proma"
```

---

### Task 6：建立服务端查询层与索引

**Files:**

- Create: `src/lib/statistics/repository.ts`
- Create: `src/lib/statistics/service.ts`
- Create: `src/lib/statistics/service.test.ts`
- Modify: `prisma/schema.prisma`
- Modify: `prisma/init-db.cjs`
- Modify: `prisma/init-db.ts`

- [ ] **Step 1：为服务编排写失败测试**

通过注入假的 repository，测试：

- `scope=assets` 不读取游戏明细；
- `scope=overview` 并行读取三个领域摘要；
- 某一领域失败时返回该领域错误状态，其他领域仍可展示；
- 首页摘要和统计页同结束日返回相同指标值；
- DTO 不包含 Prisma 实例、Decimal、Date 对象或全量关系数组；
- 报告不存在跨域合计字段。

- [ ] **Step 2：实现窄字段查询**

Repository 仅查询统计需要字段：

- 实物：Asset 基础字段、AddOn 投入字段、MaintenanceRecord 投入字段；
- 订阅：订阅基础字段、SubscriptionBill；
- 游戏：Game 基础字段、GameAddOn；
- 排行仅返回前 5/20 项需要的 id、标题、辅助字段。

- [ ] **Step 3：补充日期索引**

建议新增：

```prisma
model Asset {
  @@index([purchaseDate])
}
model AddOn {
  @@index([purchaseDate])
}
model MaintenanceRecord {
  @@index([date])
}
model SubscriptionBill {
  @@index([status, billDate])
}
model GameAddOn {
  @@index([purchaseDate])
}
```

保留已有复合索引，并同步两个手写初始化脚本。

- [ ] **Step 4：生成客户端并验证数据库初始化**

先使用测试数据库，不覆盖用户数据：

```powershell
$env:DATABASE_URL="file:./data/seesum-statistics-plan-test.db"
npm run db:generate
npm run db:push
Remove-Item Env:DATABASE_URL
```

Expected：生成成功、测试数据库包含新增索引。

- [ ] **Step 5：验证并提交**

```powershell
npx tsx --test src/lib/statistics/service.test.ts
npm test
npx tsc --noEmit
git add src/lib/statistics/repository.ts src/lib/statistics/service.ts src/lib/statistics/service.test.ts prisma/schema.prisma prisma/init-db.cjs prisma/init-db.ts
git commit -m "feat: add server-side statistics service" -m "Made-with: Proma"
```

---

### Task 7：重建 `/insights` 统计分析页

**Files:**

- Modify: `src/app/insights/page.tsx`
- Modify: `src/app/insights/loading.tsx`
- Create: `src/components/statistics/statistics-shell.tsx`
- Create: `src/components/statistics/statistics-domain-tabs.tsx`
- Create: `src/components/statistics/statistics-range-filter.tsx`
- Create: `src/components/statistics/statistics-kpi-grid.tsx`
- Create: `src/components/statistics/statistics-data-quality.tsx`
- Create: `src/components/statistics/statistics-chart-card.tsx`
- Create: `src/components/statistics/statistics-rank-list.tsx`
- Create: `src/components/statistics/statistics-content.tsx`
- Modify: `src/components/charts.tsx`
- Modify: `src/styles/insights.css`

- [ ] **Step 1：页面仅消费 StatisticsReport**

`page.tsx` 解析 `searchParams`，调用：

```typescript
const filters = parseStatisticsFilters(searchParams, new Date(), earliestEventDate);
const report = await getStatisticsReport(filters);
```

客户端不得再接收 `assets` 明细进行 `useMemo` 聚合。

- [ ] **Step 2：实现 URL 状态**

支持：

```text
scope=overview|assets|subscriptions|games
preset=month|30d|90d|year|all|custom
from=YYYY-MM-DD
to=YYYY-MM-DD
compare=none|previous|year-over-year
```

通过 `router.replace` 更新，使用 `useTransition` 保留旧内容并显示刷新状态。

- [ ] **Step 3：实现 DatePicker 与校验**

自定义日期复用 `src/components/date-picker.tsx`；校验错误在筛选区内显示，不提交无效 URL。

- [ ] **Step 4：扩展图表**

- 状态趋势改为数量单位；
- 添加 LOST 系列；
- 移除固定 `#f0c94b`、`#a8aaa6`；
- tooltip 根据 unit 格式化，不一律当货币；
- 静态「金额」「最高」不使用 segmented 外观；
- 图例交互留 P1，P0 先保证语义与主题正确。

- [ ] **Step 5：更新 loading 与响应式**

使用 `.statistics-loading-*` 类，避免 inline 固定三列。

- [ ] **Step 6：手工验证 P0 页面**

```powershell
npm run dev:open
```

检查 `/insights` 四个业务域、六种范围、浅色/暗色和窄屏。

- [ ] **Step 7：提交**

```powershell
git add src/app/insights src/components/statistics src/components/charts.tsx src/styles/insights.css
git commit -m "feat: rebuild statistics analysis page" -m "Made-with: Proma"
```

---

### Task 8：让首页复用统计服务并更新命名

**Files:**

- Modify: `src/lib/metrics.ts`
- Modify: `src/app/page.tsx`
- Modify: `src/components/trend-chart-card.tsx`
- Modify: `src/components/app-shell.tsx`
- Modify: `src/components/command-palette.tsx`
- Modify: `src/styles/insights.css`
- Create: `src/lib/statistics/dashboard-parity.test.ts`

- [ ] **Step 1：写首页/统计页一致性失败测试**

同一 fixture、同一 `to` 下断言：

- 实物当前持有购入金额一致；
- 实物当前持有总投入一致；
- 订阅月度/年度估算一致；
- 游戏累计投入与整体每小时成本一致。

- [ ] **Step 2：替换首页数字来源**

`metrics.ts` 保留提醒、最近资产、高价值列表编排，但其数字摘要与趋势来自 `getDashboardStatistics()`。

- [ ] **Step 3：更新首页结构**

- 主指标使用「当前持有购入金额」，只统计原始购买价；
- 「当前持有总投入」作为辅助指标，纳入计入成本的附加项和维护费用；
- 两者均不得命名为「资产总值」或「当前价值」；
- 订阅区明确「实际」与「估算」；
- 加入游戏摘要；
- 核心趋势允许切换实物/订阅/游戏，不展示合计；
- 分类标题改为「当前持有实物资产分类」。

- [ ] **Step 4：更新导航命名**

将 AppShell 和命令面板的「趋势分析」改为「统计分析」，路由仍为 `/insights`。

- [ ] **Step 5：验证并提交**

```powershell
npx tsx --test src/lib/statistics/dashboard-parity.test.ts
npm test
npx tsc --noEmit
git add src/lib/metrics.ts src/app/page.tsx src/components/trend-chart-card.tsx src/components/app-shell.tsx src/components/command-palette.tsx src/styles/insights.css src/lib/statistics/dashboard-parity.test.ts
git commit -m "feat: align dashboard with statistics service" -m "Made-with: Proma"
```

---

### Task 9：补齐下钻参数和管理页 URL 恢复

**Files:**

- Modify: `src/components/asset-manager.tsx`
- Modify: `src/components/subscription-manager.tsx`
- Modify: `src/components/game-manager.tsx`
- Modify: `src/app/api/assets/route.ts`（仅在新增必要筛选时）
- Modify: `src/app/api/games/route.ts`（仅在新增必要筛选时）
- Modify: `src/components/statistics/statistics-content.tsx`

- [ ] **Step 1：列出 P0 可直接下钻参数**

```text
/assets?categoryId=&status=&locationId=&tagId=
/subscriptions?status=&billingCycle=&autoRenew=
/games?platform=&status=&mediaFormat=&store=
```

- [ ] **Step 2：让三个 Manager 都在首屏读取 URL**

当前资产页已读取部分参数；订阅和游戏页需要补齐同等能力。URL 只负责初始化，不在组件 mount 后覆盖用户操作。

- [ ] **Step 3：时间维度暂不静默丢弃**

如果列表 API 尚不支持 `from/to`，点击趋势点先打开统计明细或保持在统计页；不得跳转后丢失时间条件。

- [ ] **Step 4：验证并提交**

```powershell
npx tsc --noEmit
npm test
git add src/components/asset-manager.tsx src/components/subscription-manager.tsx src/components/game-manager.tsx src/app/api/assets/route.ts src/app/api/games/route.ts src/components/statistics/statistics-content.tsx
git commit -m "feat: support statistics drill-down filters" -m "Made-with: Proma"
```

---

### Task 10：加入 Playwright E2E 与最终回归

**Files:**

- Modify: `package.json`
- Modify: `package-lock.json`
- Create: `playwright.config.ts`
- Create: `scripts/setup-statistics-e2e.cjs`
- Create: `tests/e2e/statistics.spec.ts`
- Create: `tests/e2e/statistics-accessibility.spec.ts`

- [ ] **Step 1：安装测试依赖**

```powershell
npm install -D @playwright/test
npx playwright install chromium
```

- [ ] **Step 2：建立隔离数据库与 Playwright 环境**

固定使用 `data/seesum-e2e.db`。setup 脚本删除前必须校验 basename，禁止读取或删除 `data/seesum.db`。

增加：

```json
{
  "test:e2e": "node scripts/setup-statistics-e2e.cjs && playwright test",
  "test:e2e:ui": "node scripts/setup-statistics-e2e.cjs && playwright test --ui"
}
```

`playwright.config.ts` 必须同时给测试进程和 `webServer` 注入同一个数据库：

```typescript
const databaseUrl = "file:./data/seesum-e2e.db";
process.env.DATABASE_URL = databaseUrl;

export default defineConfig({
  use: { baseURL: "http://127.0.0.1:7334" },
  webServer: {
    command: "npm run dev",
    url: "http://127.0.0.1:7334",
    env: { ...process.env, DATABASE_URL: databaseUrl },
    reuseExistingServer: false
  }
});
```

这样不会依赖 setup 子进程修改父进程环境变量。运行 E2E 前必须关闭占用 7334 的普通开发服务，防止 Playwright 连接到用户数据库进程。

- [ ] **Step 3：实现 E2E 用例**

覆盖：

- 导航显示「统计分析」；
- 四个业务域与 URL 恢复；
- 本月/30d/90d/今年/全部/自定义；
- 固定 fixture 的三领域关键数值；
- 实际与估算标签；
- 数据质量提示；
- 分类/排行下钻；
- 键盘切换 tabs；
- 360、760、1100、1440px 基础布局；
- 四主题浅色/暗色下关键元素可见。

- [ ] **Step 4：运行完整验证**

停止开发服务后执行：

```powershell
npm test
npm run test:e2e
npx tsc --noEmit
npm run build
```

Expected：全部通过，无 TypeScript 错误，生产构建成功。

- [ ] **Step 5：删除旧算法**

确认新页面与首页稳定后删除：

- `src/components/insights-client.tsx`；
- `metrics.ts` 中已被统计服务替代的重复趋势/金额函数；
- `game-metrics.ts` 中重复纯计算。

再次运行完整验证。

- [ ] **Step 6：提交**

```powershell
git add package.json package-lock.json playwright.config.ts scripts/setup-statistics-e2e.cjs tests/e2e src/components/insights-client.tsx src/lib/metrics.ts src/lib/game-metrics.ts
git commit -m "test: cover statistics experience end to end" -m "Made-with: Proma"
```

---

## 5. P1/P2 后续任务边界

P0 完成并稳定后再进入：

### P1

- 上一周期/去年同期 UI；
- 图例隐藏/显示与 `aria-pressed`；
- 图表表格视图；
- CSV/图片/打印；
- 排行展开至 20 项；
- 更完整的分类、位置、标签、付款方式、商店构成。

### P2

- 生命周期事件表；
- 订阅历史估算快照；
- 游戏游玩时长历史；
- 目标日均成本；
- 用户自定义卡片顺序。

P2 涉及 Schema 新表，必须单独设计、迁移和确认，不与 P0 顺手混做。

---

## 6. 最终 Definition of Done

- [ ] 首页和统计页同名指标来自同一纯函数/服务。
- [ ] 页面不再把购买投入命名为市场「总值」。
- [ ] 三领域没有跨域合计金额。
- [ ] 实物统计纳入计入成本的维护与附加项。
- [ ] 订阅实际账单与周期估算明确分开。
- [ ] 游戏整体每小时成本使用加权公式。
- [ ] 时间趋势按业务事件日期聚合。
- [ ] 缺日期/账单/时长有质量提示。
- [ ] `/insights` URL 可恢复 scope、range、comparison。
- [ ] 客户端不接收全量关系做统计聚合。
- [ ] `npm test`、`npm run test:e2e`、`npx tsc --noEmit`、`npm run build` 全部通过。
- [ ] 首页、统计页在四主题浅/暗模式和目标断点完成回归。
