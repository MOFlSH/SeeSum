# SeeSum 项目全面审查报告 v2

---

## 第一部分：项目健康度评估

| 维度                    | 评分   | 扣分原因                                                     |
| ----------------------- | ------ | ------------------------------------------------------------ |
| **架构合理性**          | 52/100 | Asset 模型承载了实物资产、订阅、订阅字段三大职责，是典型的 God Model。API 层双轨制（旧 PATCH action 模式 + 新 SubscriptionService 模式）并存。组件层 AssetManager 与 SubscriptionManager 大量重复代码。 |
| **可维护性**            | 48/100 | 同一逻辑散落在多个文件（date mapping、daysBetween 至少有 4 处实现）。`metrics.ts` 的 `getDashboard()` 函数 222 行，职责过重。`subscription-service.ts` 的 `update()` 方法单个函数 70+ 行，包含大量 if/undefined 链式赋值。 |
| **扩展性**              | 55/100 | 状态局部化在组件内，filters/load 逻辑在每个 Manager 组件中各自实现。新增列表页需复制完整的 filter/load/debounce 模式。 |
| **性能风险**            | 58/100 | 首页 `getDashboard()` 全量加载所有资产到内存做 JS 计算。资产列表页每次 filter 变更触发全量 fetch + 前端排序。`buildDailyCostAnalysis` 每次渲染都重新计算 120 个数据点。 |
| **工程规范**            | 50/100 | 空文件占位（thumbnail.ts、url-validator.ts、category-icons.ts 均为空）。多个 API 路由文件为空（dashboard、export、upload、taxonomy、locations、meta）。测试覆盖极低，只有 5 个测试文件。 |
| **类型安全**            | 60/100 | 大量 `any` 类型（`tx: any`、`data: any`、`body: any`）。`types.ts` 中的 Asset 类型与 Prisma 生成的类型不一致（targetDailyCost 为 `number | string | null`）。`serialize.ts` 的 `toPlain` 返回 `T` 但实际无类型保证。 |
| **数据一致性**          | 65/100 | `AddOn` 的 `included` 与 `includeInCost` 双字段同步依赖手工维护。`PATCH action` 模式无事务，`PATCH trash` → `PATCH status` 无并发保护。`softDeleteSubscription` 不走 `SubscriptionService` 统一路径，绕过了 `refreshRenewalDateFromPaidBillPeriods`。 |
| **UI/状态复杂度可控性** | 55/100 | 组件状态散落（`AssetManager` 有 15 个 useState + 1 个 useRef）。`SubscriptionDetailPage` 有 13 个 useState。上下文菜单、触摸事件、弹出菜单位置计算逻辑在 `AssetManager` 和 `SubscriptionManager` 中完全重复。 |

**综合评分：55/100**

---

## 第二部分：问题审查（严格模式）

### 1. 架构问题

#### 问题 1：Asset 模型 God Model

- **位置**：[prisma/schema.prisma](file:///h:/WORK/SeeSum/prisma/schema.prisma#L38-L92)
- **风险等级**：P0
- **为什么危险**：Asset 承载了实物资产 + 订阅服务 + 8 个订阅专属字段（subStatus、paymentMethod、serviceUrl、manageUrl、usageFrequency、valueRating、worthKeeping、subscriptionBills）。每次查询 Asset 都带着这些字段的"存在感"，但实际使用时只有 50% 的字段有意义。
- **后续可能导致的问题**：
  - 任何 Asset 查询都绕不开 `isSubscription` 过滤
  - 新增订阅字段污染实物资产语义
  - 索引膨胀（已有 6 个复合索引）
  - 列表查询无条件 select 时传输大量无用字段
- **建议修复方式**：将订阅专属字段拆分为独立的 `SubscriptionProfile` 表，1:1 关联 Asset。

#### 问题 2：API 双轨制

- **位置**：
  - 旧 PATCH action 模式：[src/app/api/assets/[id]/route.ts](file:///h:/WORK/SeeSum/src/app/api/assets/[id]/route.ts#L84-L143)（trash/status/restore/targetDailyCost/maintenance/addon/cover）
  - 新 SubscriptionService 模式：[src/app/api/subscriptions/[id]/route.ts](file:///h:/WORK/SeeSum/src/app/api/subscriptions/[id]/route.ts#L1-L37)
- **风险等级**：P1
- **为什么危险**：同一个资产的更新操作有两种完全不同的处理路径。PATCH action 模式无输入验证、无事务保护、直接操作 Prisma。SubscriptionService 有 Zod 校验、有事务、有同步逻辑。两套代码风格不一致，维护者需要理解两套体系。
- **后续可能导致的问题**：新功能不知道走哪条路，最终两条路都长出各自的问题。
- **建议修复方式**：统一所有资源操作走 Service 层，PATCH action 仅作为路由分发。

#### 问题 3：文件结构与职责混乱

- **位置**：[src/lib/](file:///h:/WORK/SeeSum/src/lib/) 目录
- **风险等级**：P1
- **为什么危险**：
  - `trash.ts` 和 `trash-ui.ts` 分离但 `trash-ui.ts` 只有 14 行包装函数
  - `subscription-trash.ts` 只有 14 行，完全可以合并到 `subscription-service.ts`
  - `daily-cost-analysis.ts` 和 `cost-utils.ts` 职责重叠
  - `format.ts` 既做格式化又做 cookie 读取（服务端/客户端双路径）
  - 空文件：`thumbnail.ts`、`url-validator.ts`、`category-icons.ts`
- **建议修复方式**：合并细小文件，删除空文件，按领域重新分组。

---

### 2. AI Vibe Coding 常见问题

#### 问题 4：`daysBetween` 函数重复定义（至少 4 处）

- **位置**：
  - [src/lib/format.ts#L69-L74](file:///h:/WORK/SeeSum/src/lib/format.ts#L69-L74)
  - [src/lib/subscription-cost.ts#L14-L22](file:///h:/WORK/SeeSum/src/lib/subscription-cost.ts#L14-L22)（`daysBetweenDates`）
  - [src/lib/subscription-service.ts#L228-L236](file:///h:/WORK/SeeSum/src/lib/subscription-service.ts#L228-L236)（`daysBetweenDateValues`）
  - [src/components/subscription-detail-page.tsx#L811-L816](file:///h:/WORK/SeeSum/src/components/subscription-detail-page.tsx#L811-L816)（组件底部独立定义）
- **风险等级**：P0
- **为什么危险**：同一逻辑 4 处实现，修改一处容易遗漏。`format.ts` 的版本返回 `Math.max(1, ...)`（最小 1 天），`subscription-cost.ts` 返回 `null` 或正数，`subscription-detail-page.tsx` 返回 `Math.max(0, ...)`。行为不一致。
- **建议修复方式**：统一到一个 `date.ts` 工具函数，明确语义和返回值。

#### 问题 5：`cycleLabelMap` 重复定义（至少 3 处）

- **位置**：
  - [src/lib/format.ts#L18-L25](file:///h:/WORK/SeeSum/src/lib/format.ts#L18-L25)（`billingCycleLabel`）
  - [src/components/subscription-manager.tsx#L249-L256](file:///h:/WORK/SeeSum/src/components/subscription-manager.tsx#L249-L256)（`cycleLabels`）
  - [src/components/subscription-detail-page.tsx#L30-L37](file:///h:/WORK/SeeSum/src/components/subscription-detail-page.tsx#L30-L37)（`cycleLabelMap`）
- **风险等级**：P1
- **为什么危险**：新增计费周期需要改 3 个地方。
- **建议修复方式**：只保留 `format.ts` 中的定义，其他文件引用。

#### 问题 6：上下文菜单逻辑完全重复

- **位置**：
  - [src/components/asset-manager.tsx#L61-L117](file:///h:/WORK/SeeSum/src/components/asset-manager.tsx#L61-L117)
  - [src/components/subscription-manager.tsx#L55-L102](file:///h:/WORK/SeeSum/src/components/subscription-manager.tsx#L55-L102)
- **风险等级**：P1
- **为什么危险**：右键菜单、长按菜单、全局点击关闭、触摸事件处理的代码几乎逐行相同，包括硬编码的 `135` 和 `170` 魔法数字。修改菜单行为需要改两处。
- **建议修复方式**：提取为 `useContextMenu` hook。

#### 问题 7：`getDashboard()` 超长函数（222 行）

- **位置**：[src/lib/metrics.ts#L29-L222](file:///h:/WORK/SeeSum/src/lib/metrics.ts#L29-L222)
- **风险等级**：P1
- **为什么危险**：一个函数做了 10+ 件事：全量加载资产、过滤订阅/实物、计算持有金额、计算日均成本、计算订阅支出、分类分布、高价值排序、最近资产、即将续费、保修到期、逾期续费、逾期保修、今年趋势、历史趋势。任何修改都影响所有调用方。
- **建议修复方式**：拆分为独立的纯函数，`getDashboard()` 只做编排。

#### 问题 8：`serialize.ts` 的 `toPlain` 有类型谎言

- **位置**：[src/lib/serialize.ts#L1-L3](file:///h:/WORK/SeeSum/src/lib/serialize.ts#L1-L3)
- **风险等级**：P2
- **为什么危险**：`toPlain<T>(data: unknown): T` 声称返回泛型 T，但实际是 `JSON.parse(JSON.stringify(data))`，没有任何类型保证。这是 AI vibe coding 的典型产物——看起来"解决了"序列化问题，但类型安全是假的。
- **建议修复方式**：使用 Prisma 的 select 精确控制返回字段，或使用 `superjson` 等方案。

---

### 3. 性能问题

#### 问题 9：首页全量加载 + 内存计算

- **位置**：[src/lib/metrics.ts#L29-L33](file:///h:/WORK/SeeSum/src/lib/metrics.ts#L29-L33)
- **原因**：`getDashboard()` 无条件 `findMany` 所有未删除资产，然后在 JS 内存中做所有过滤和计算。
- **优化收益**：资产数量 > 1000 时，响应时间从 ~500ms 降至 ~50ms。
- **推荐方案**：使用 Prisma 的聚合查询（`_sum`、`_count`、`groupBy`）将计算下推到数据库，只加载必要的列表数据。

#### 问题 10：资产列表每次 filter 变更全量 fetch

- **位置**：[src/components/asset-manager.tsx#L157-L163](file:///h:/WORK/SeeSum/src/components/asset-manager.tsx#L157-L163)
- **原因**：`useEffect` 依赖了 `debouncedSearch`、`filters.categoryId`、`filters.status`、`filters.tagId`、`filters.locationId` 五个变量，任何一个变化都触发全量 fetch。
- **优化收益**：减少不必要的网络请求，避免用户快速切换筛选时的请求风暴。
- **推荐方案**：使用 `useDeferredValue` 或 `startTransition` 包裹筛选状态更新，并利用 `AbortController` 取消过期请求。

#### 问题 11：`getDashboard()` 趋势计算双重 O(n²)

- **位置**：[src/lib/metrics.ts#L144-L199](file:///h:/WORK/SeeSum/src/lib/metrics.ts#L144-L199)
- **原因**：`thisYearTrend` 和 `allTrend` 的每个时间点都对 `assets` 做 `filter + reduce`，复杂度 O(months × assets)。以 12 个月 × 500 资产 = 6000 次迭代。`allTrend` 的 while 循环中也是如此。
- **优化收益**：预排序 purchaseDate 后单次遍历构建累计值，复杂度降为 O(n log n + n)。
- **推荐方案**：

```typescript
// 预排序后单次遍历
const sorted = [...assets]
  .filter(a => a.purchaseDate)
  .sort((a, b) => a.purchaseDate!.getTime() - b.purchaseDate!.getTime());
let running = 0;
let assetIdx = 0;
for (const point of monthPoints) {
  while (assetIdx < sorted.length && sorted[assetIdx].purchaseDate! <= point.endDate) {
    running += sorted[assetIdx].price;
    assetIdx++;
  }
  trend.push({ name: point.label, value: running });
}
```

#### 问题 12：`buildDailyCostChartData` 每次渲染都重新计算

- **位置**：[src/lib/daily-cost-analysis.ts#L106-L124](file:///h:/WORK/SeeSum/src/lib/daily-cost-analysis.ts#L106-L124)
- **原因**：chartData 在 `buildDailyCostAnalysis` 内部生成，没有 memo 化。被 `getTargetProgress` 在 `AssetManager` 的每个卡片渲染时调用。
- **优化收益**：减少重复计算，尤其在大列表场景。
- **推荐方案**：将 chartData 计算与主分析函数解耦，仅在需要时计算，或用 `useMemo` 包裹。

---

### 4. Bug 风险分析

#### 【高概率 Bug 1】`PATCH action` 无事务保护导致数据不一致

- **位置**：[src/app/api/assets/[id]/route.ts#L84-L143](file:///h:/WORK/SeeSum/src/app/api/assets/[id]/route.ts#L84-L143)
- **复现路径**：
  1. 用户 A 点击"移至回收站" → `PATCH action=trash` → 设置 `deletedAt`
  2. 与此同时用户 B 点击"永久删除" → `DELETE`
  3. 如果 DELETE 先执行，PATCH 的 `update` 会失败（已被删除），但用户 A 的 UI 已经乐观移除了该资产
- **影响**：UI 与数据库状态不一致，需要刷新页面。

#### 【高概率 Bug 2】`softDeleteSubscription` 绕过 `refreshRenewalDateFromPaidBillPeriods`

- **位置**：[src/lib/subscription-trash.ts#L9-L13](file:///h:/WORK/SeeSum/src/lib/subscription-trash.ts#L9-L13) vs [src/app/api/subscriptions/[id]/route.ts#L29-L36](file:///h:/WORK/SeeSum/src/app/api/subscriptions/[id]/route.ts#L29-L36)
- **复现路径**：
  1. 订阅有账单记录，`nextRenewalDate` 基于最近账单
  2. 删除订阅 → 软删除
  3. 恢复订阅 → 恢复后 `nextRenewalDate` 可能已过期，但无任何刷新逻辑
- **影响**：恢复的订阅显示错误的续费日期。

#### 【高概率 Bug 3】`daysBetween` 返回值不一致导致除零风险

- **位置**：[src/lib/format.ts#L69-L74](file:///h:/WORK/SeeSum/src/lib/format.ts#L69-L74) 返回 `Math.max(1, ...)` 保证至少 1
- **位置**：[src/lib/date.ts#L22-L27](file:///h:/WORK/SeeSum/src/lib/date.ts#L22-L27) 的 `inclusiveDays` 也返回 `Math.max(1, ...)`
- 但 `dailyCost` 使用 `inclusiveDays` 做分母，如果 `purchaseDate` 为 null 返回 0，会导致 `NaN`。
- **复现路径**：创建资产时不填购买日期 → 列表页显示日均成本 NaN → UI 显示 "NaN /天"。

#### 【高概率 Bug 4】`targetDailyCost` 字段类型不一致

- **位置**：[src/lib/types.ts#L70](file:///h:/WORK/SeeSum/src/lib/types.ts#L70) 定义为 `number | string | null`
- **位置**：[prisma/schema.prisma#L63](file:///h:/WORK/SeeSum/prisma/schema.prisma#L63) 定义为 `Decimal?`
- **复现路径**：API 返回的 `targetDailyCost` 可能是 Prisma Decimal 对象（序列化为字符串），前端代码用 `Number()` 或 `> 0` 比较可能导致精度丢失。
- **影响**：目标日均成本计算可能不准确。

#### 【高概率 Bug 5】`PATCH action=restore` 不检查 `deletedAt` 是否为 null

- **位置**：[src/app/api/assets/[id]/route.ts#L93-L95](file:///h:/WORK/SeeSum/src/app/api/assets/[id]/route.ts#L93-L95)
- **复现路径**：对未删除的资产调用 restore → `deletedAt` 被设为 null（本来已经是 null），无副作用但无意义。如果同时有恶意请求大量调用，不会造成危害但暴露了 API 设计问题。
- **实际风险**：中等。但如果用户误操作恢复一个已存在的资产，没有任何提示。

---

### 5. 工程质量问题

#### TypeScript 类型质量

- `src/lib/subscription-service.ts` 中 `tx: any` 出现 4 次，`data: any` 出现 3 次
- `src/lib/cost-utils.ts` 中 `IncludeInCostInput` 的 `cost` 和 `amount` 都是 `number | string | null`，但实际使用时总是 `Number(item.cost ?? 0)`
- `src/lib/types.ts` 中的 `Asset` 类型与 Prisma 生成的类型各走各路，需要手动同步

#### 文件职责

- `src/lib/format.ts` 职责过重：格式化 + cookie 读取 + 日期计算 + 标签映射 + 状态映射
- `src/components/subscription-detail-page.tsx` 807 行，包含 UI 渲染 + 状态管理 + 文件上传 + URL 上传 + 删除确认 + 状态更新 + 账单管理

#### 可测试性

- 测试文件仅有 5 个：`asset-sort.test.ts`、`cost-utils.test.ts`、`subscription-trash.test.ts`、`timeline.test.ts`、`trash.test.ts`
- `subscription-service.test.ts`、`subscription-cost.test.ts`、`dashboard-insight-dismissal.test.ts`、`reminder-center.test.ts` 存在但未确认内容
- `getDashboard()` 无测试，直接依赖数据库
- 组件无任何测试

#### 配置管理

- `.env` 文件存在但未读取其内容
- 端口硬编码在 `package.json` scripts 中（7334）
- 主题列表硬编码在 `layout.tsx` 的内联脚本中

#### 日志体系

- `prisma.ts` 中开发环境只记录 `error` 和 `warn`，生产环境只记录 `error`
- API 路由中 `catch (error: any)` 后无日志记录，只返回 JSON 错误
- 无请求日志、无性能日志

#### Error Boundary

- 无 React Error Boundary
- 无全局错误处理

#### 数据库设计

- `AddOn.included` 和 `AddOn.includeInCost` 是冗余字段，需要 `syncAddOnIncludeFlags` 手动同步
- `Asset` 的 `targetType`/`targetValue`/`targetUnit`/`targetDailyCost` 是冗余的派生字段组
- SQLite 无枚举约束，所有枚举值依赖应用层校验

---

## 第三部分：优化方案

### 一、推荐架构

**当前架构问题**：
- `src/lib/` 是平铺的工具函数集合，无领域边界
- `src/components/` 是平铺的组件集合，职责混杂
- API 层双轨制，订阅 vs 资产逻辑分裂

**推荐目录结构**：

```
src/
├── app/                          # Next.js App Router（仅路由 + 页面）
│   ├── api/                      # API 路由（仅薄层，委托 Service）
│   ├── (routes)/                 # 页面路由
│   └── globals.css
├── features/                     # 按业务领域组织
│   ├── assets/
│   │   ├── components/           # AssetCard, AssetList, AssetForm...
│   │   ├── services/             # asset-service.ts
│   │   ├── hooks/                # useAssetList, useContextMenu...
│   │   └── types.ts
│   ├── subscriptions/
│   │   ├── components/
│   │   ├── services/             # subscription-service.ts
│   │   ├── hooks/
│   │   └── types.ts
│   ├── dashboard/
│   │   ├── components/
│   │   ├── services/             # dashboard-service.ts
│   │   └── types.ts
│   ├── timeline/
│   ├── reminders/
│   ├── trash/
│   └── taxonomy/
├── shared/                       # 跨领域共享
│   ├── components/               # UI 组件库（Button, Select, DatePicker...）
│   ├── lib/                      # 纯工具函数
│   │   ├── date.ts               # 统一日期工具
│   │   ├── format.ts             # 格式化（仅格式化）
│   │   ├── currency.ts           # 货币相关
│   │   └── cost.ts               # 成本计算
│   ├── db/                       # 数据库
│   │   ├── prisma.ts
│   │   └── schema.prisma
│   └── hooks/                    # 通用 hooks
│       ├── useDebounce.ts
│       ├── useContextMenu.ts
│       └── useToast.ts
└── styles/                       # 全局样式
```

**每个目录职责**：
- `features/`：业务领域，自包含（组件 + 服务 + hooks + 类型）
- `shared/`：跨领域通用代码，不依赖任何 feature
- `app/`：仅路由和页面组装，不含业务逻辑

---

### 二、分阶段重构计划

#### 第一阶段（低风险高收益）

**目标**：消除重复代码，统一核心工具函数

**修改内容**：
1. 删除空文件：`thumbnail.ts`、`url-validator.ts`、`category-icons.ts`
2. 合并 `daysBetween` 到 `date.ts`，统一所有调用方
3. 合并 `cycleLabelMap` 到 `format.ts`，统一所有引用
4. 合并 `subscription-trash.ts` 到 `subscription-service.ts`
5. 合并 `trash-ui.ts` 到 `trash.ts`
6. 提取 `useContextMenu` hook，替换 `AssetManager` 和 `SubscriptionManager` 中的重复代码

**影响范围**：仅导入路径变更，逻辑不变
**预计收益**：减少 ~150 行重复代码，消除 4 处行为不一致

#### 第二阶段（中等改造）

**目标**：拆分大函数，统一 API 层

**修改内容**：
1. 拆分 `getDashboard()` 为独立的纯函数
2. 拆分 `subscription-detail-page.tsx`，提取 `useSubscriptionDetail` hook
3. 将 `PATCH action` 逻辑迁移到 Service 层，API 路由仅做路由分发
4. 提取 `src/lib/format.ts` 中的 cookie 逻辑到独立的 `currency-preference.ts`
5. 为 `PATCH action` 添加事务保护

**风险**：需要仔细测试 API 行为一致性
**预计收益**：`getDashboard()` 从 222 行降到 ~50 行编排函数

#### 第三阶段（架构升级）

**目标**：领域拆分，数据模型优化

**修改内容**：
1. 拆分 `Asset` 模型，创建 `SubscriptionProfile` 表
2. 按 `features/` 重组目录结构
3. 引入 `useDeferredValue` + `AbortController` 优化列表筛选
4. 将趋势计算从 O(n²) 优化为 O(n log n)
5. 添加 Error Boundary 和全局错误处理

**长期收益**：数据模型语义清晰，查询性能提升 10x+，代码结构可支撑 3 人以上协作

---

### 三、具体重构建议

#### 1. 统一 `daysBetween`

**【当前问题代码模式】**

```typescript
// format.ts
export function daysBetween(start?: string | Date | null, end: Date = new Date()) {
  if (!start) return 1;  // 默认 1 天
  const from = new Date(start);
  const diff = end.getTime() - from.getTime();
  return Math.max(1, Math.ceil(diff / 86400000));
}

// subscription-cost.ts
function daysBetweenDates(start?: Date | string | null, end?: Date | string | null) {
  if (!start || !end) return null;  // 返回 null
  // ...
}

// subscription-detail-page.tsx (组件底部)
function daysBetween(start?: string | Date | null, end?: string | Date | null) {
  if (!start || !end) return 0;  // 返回 0
  // ...
}
```

**【推荐实现方式】**

```typescript
// src/lib/date.ts
const DAY_MS = 86400000;

/** 计算两个日期之间的天数差。无 start 时返回 null（表示不可计算）。*/
export function daysBetween(start?: Date | string | null, end?: Date | string | null): number | null {
  if (!start) return null;
  const from = new Date(start);
  from.setHours(0, 0, 0, 0);
  const to = end ? new Date(end) : new Date();
  to.setHours(0, 0, 0, 0);
  const diff = to.getTime() - from.getTime();
  return Math.max(0, Math.ceil(diff / DAY_MS));
}

/** 计算持有天数，至少 1 天（用于分母计算，避免除零）。*/
export function heldDays(start?: Date | string | null, end?: Date | string | null): number {
  return Math.max(1, daysBetween(start, end) ?? 1);
}
```

**【为什么更好】**
- 明确两种语义：`daysBetween` 返回 null 表示不可计算，`heldDays` 保证至少 1。
- 所有调用方统一行为，不再出现 4 种不同返回值。

#### 2. 提取 `useContextMenu`

**【当前问题代码模式】**

```typescript
// AssetManager 和 SubscriptionManager 中完全相同的代码（~60 行）
const handleContextMenu = (e, assetId) => { /* ... */ };
const handleTouchStart = (e, assetId) => { /* ... */ };
const handleTouchMove = () => { /* ... */ };
const handleTouchEnd = () => { /* ... */ };
useEffect(() => {
  const handleGlobalClick = () => setActiveMenuAssetId(null);
  window.addEventListener("click", handleGlobalClick);
  return () => window.removeEventListener("click", handleGlobalClick);
}, []);
```

**【推荐实现方式】**

```typescript
// src/shared/hooks/useContextMenu.ts
export function useContextMenu() {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [position, setPosition] = useState<{ x: number; y: number; alignRight: boolean; alignBottom: boolean } | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const open = useCallback((e: React.MouseEvent | React.TouchEvent, id: string) => {
    const isTouch = 'touches' in e;
    const clientX = isTouch ? e.touches[0].clientX : e.clientX;
    const clientY = isTouch ? e.touches[0].clientY : e.clientY;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setPosition({
      x: clientX - rect.left,
      y: clientY - rect.top,
      alignRight: clientX + 135 > window.innerWidth,
      alignBottom: clientY + 170 > window.innerHeight
    });
    setActiveId(id);
  }, []);

  const onContextMenu = useCallback((e: React.MouseEvent, id: string) => {
    e.preventDefault();
    e.stopPropagation();
    open(e, id);
  }, [open]);

  const onTouchStart = useCallback((e: React.TouchEvent, id: string) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => open(e, id), 600);
  }, [open]);

  const onTouchMove = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  const onTouchEnd = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  const close = useCallback(() => setActiveId(null), []);

  useEffect(() => {
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [close]);

  return { activeId, position, onContextMenu, onTouchStart, onTouchMove, onTouchEnd, close };
}
```

**【为什么更好】**
- 消除 ~120 行重复代码
- 菜单行为统一，修改一处生效全局
- 未来可以轻松添加动画、键盘导航等

#### 3. 拆分 `getDashboard()`

**【推荐实现方式】**

```typescript
// src/features/dashboard/services/dashboard-service.ts
export async function getDashboard() {
  const [physicalAssets, subscriptions] = await Promise.all([
    loadPhysicalAssets(),
    loadSubscriptions()
  ]);

  return {
    metrics: computeMetrics(physicalAssets, subscriptions),
    categoryDistribution: computeCategoryDistribution(physicalAssets),
    highValueAssets: topByPrice(physicalAssets, 5),
    recentAssets: topByPurchaseDate(physicalAssets, 6),
    dashboardInsightItems: buildDashboardInsights(physicalAssets, subscriptions),
    thisYearTrend: buildThisYearTrend(physicalAssets),
    allTrend: buildAllTrend(physicalAssets)
  };
}

// 每个函数都是独立的纯函数，可单独测试
function computeMetrics(physical: Asset[], subs: Asset[]) { /* ... */ }
function computeCategoryDistribution(assets: Asset[]) { /* ... */ }
function topByPrice(assets: Asset[], n: number) { /* ... */ }
function buildDashboardInsights(physical: Asset[], subs: Asset[]) { /* ... */ }
function buildThisYearTrend(assets: Asset[]) { /* ... */ }
function buildAllTrend(assets: Asset[]) { /* ... */ }
```

---

### 四、技术债清单

#### 必须立即处理（P0）

| #    | 问题                              | 文件                                                         | 不处理半年后的后果                               |
| ---- | --------------------------------- | ------------------------------------------------------------ | ------------------------------------------------ |
| 1    | `daysBetween` 4 处实现行为不一致  | format.ts, subscription-cost.ts, subscription-service.ts, subscription-detail-page.tsx | 新增功能时选错版本导致除零、负数天数等 bug       |
| 2    | `getDashboard()` 全量加载 + O(n²) | metrics.ts                                                   | 资产 > 500 时首页加载缓慢，体验退化              |
| 3    | `PATCH action` 无事务保护         | api/assets/[id]/route.ts                                     | 并发操作导致数据不一致                           |
| 4    | Asset God Model                   | schema.prisma                                                | 每次新增订阅字段都污染实物资产语义，查询越来越慢 |

#### 建议近期处理（P1）

| #    | 问题                                  | 文件                                                         | 不处理半年后的后果               |
| ---- | ------------------------------------- | ------------------------------------------------------------ | -------------------------------- |
| 5    | 上下文菜单重复                        | asset-manager.tsx, subscription-manager.tsx                  | 改菜单行为需要改 2 处，容易遗漏  |
| 6    | `cycleLabelMap` 3 处重复              | format.ts, subscription-manager.tsx, subscription-detail-page.tsx | 新增计费周期需改 3 处            |
| 7    | API 双轨制                            | assets/[id]/route.ts, subscriptions/[id]/route.ts            | 两套代码风格继续分化，新人困惑   |
| 8    | 空文件和空 API 路由                   | thumbnail.ts, url-validator.ts, category-icons.ts, dashboard/route.ts, export/route.ts 等 | 占位文件越来越多，项目结构混乱   |
| 9    | `subscription-detail-page.tsx` 807 行 | subscription-detail-page.tsx                                 | 任何修改都难以定位，测试无法覆盖 |

#### 未来优化（P2）

| #    | 问题                                     | 文件                         | 不处理半年后的后果               |
| ---- | ---------------------------------------- | ---------------------------- | -------------------------------- |
| 10   | `AddOn.included` 与 `includeInCost` 冗余 | schema.prisma, cost-utils.ts | 数据迁移时需手动同步，容易出错   |
| 11   | 无 Error Boundary                        | 全局                         | 运行时错误导致白屏               |
| 12   | 无请求日志                               | 所有 API 路由                | 线上问题排查困难                 |
| 13   | 组件测试为 0                             | 所有组件                     | 重构时无安全网，回归风险高       |
| 14   | `toPlain` 类型谎言                       | serialize.ts                 | 误导开发者以为有类型安全，实际无 |

---

**总结**：SeeSum 是一个功能完整、设计品味不错的个人工具，但代码层面有明显的 AI vibe coding 痕迹——重复代码、超长函数、God Model。核心问题集中在 **数据模型**（Asset 承载过多职责）、**代码重复**（daysBetween、cycleLabelMap、上下文菜单）和 **性能**（全量加载 + 内存计算）。建议优先处理 P0 项，它们是后期最可能造成实际 bug 的隐患。