# SeeSum 项目全面健康度审查报告

> 审查日期：2026-06-02
> 项目版本：v0.1
> 技术栈：Next.js 15 App Router + TypeScript + Prisma + SQLite + React 19

---

## 目录

1. [项目健康度评估](#一项目健康度评估)
2. [架构问题审查](#二架构问题审查)
3. [AI vibe coding 常见问题](#三ai-vibe-coding-常见问题)
4. [性能问题](#四性能问题)
5. [Bug 风险分析](#五bug-风险分析)
6. [工程质量问题](#六工程质量问题)
7. [推荐架构](#七推荐架构)
8. [分阶段重构计划](#八分阶段重构计划)
9. [具体重构建议](#九具体重构建议)
10. [技术债清单](#十技术债清单)

---

## 一、项目健康度评估

| 维度 | 评分 | 说明 |
|---|---|---|
| **架构合理性** | 38/100 | 整体遵循 Next.js App Router 模式正确，但没有分层设计。所有业务逻辑堆积在路由层和组件层，没有 Service/Domain 层抽象。 |
| **可维护性** | 35/100 | 大量 copy-paste 代码、重复逻辑散落、缺少统一错误处理模式。相同函数出现在 6 个文件中。 |
| **扩展性** | 32/100 | 全量数据加载、无分页、客户端侧过滤。资产超过 500 条时整个系统性能会急剧下降。 |
| **性能风险** | 38/100 | Dashboard 全量查询内存计算、Subscription 全量加载+客户端过滤、无列表虚拟化、无数据库查询优化。 |
| **工程规范** | 40/100 | 有 TypeScript strict、有 Prisma、有索引设计意识。但没有输入校验、没有测试、没有错误边界、没有日志体系。 |
| **类型安全** | 35/100 | `any` 在 API 层大量使用、手动维护类型文件与 Prisma 生成的类型重复但不同步。没有 Zod 或类似运行时校验。 |
| **数据一致性** | 42/100 | 有软删除、索引设计合理、有外键约束。但多步写入无事务包裹，`includeInCost`/`included` 双字段同步靠人肉记忆。 |
| **UI/状态复杂度** | 48/100 | 使用了 Next.js App Router + RSC + 客户端混合模式，但大量状态管理在客户端用 `useState`/`useEffect` 拼接，无状态管理方案。 |

**加权综合分：39/100**

### 扣分原因汇总

1. **缺少分层架构**（-15）：没有 Service 层，业务逻辑散落在 API Route 和组件中
2. **代码重复严重**（-12）：`parseDate` 6 处、`includeInCost` 3 种实现、两个 Manager 组件 40% 重复
3. **无输入校验**（-8）：所有 API 入口无 Zod 校验，直接信任用户输入
4. **类型安全弱**（-8）：`any` 泛滥、手动类型与 Prisma 类型不同步
5. **无测试覆盖**（-6）：零测试文件
6. **性能隐患**（-6）：全量查询、无分页、客户端过滤
7. **无错误处理体系**（-4）：无 ErrorBoundary、无统一错误处理
8. **人肉维护冗余**（-2）：双 init-db 文件、`included`/`includeInCost` 双字段

---

## 二、架构问题审查

### 2.1 `parseDate` 函数在 6 个文件中 copy-paste

- **位置：**
  - `src/app/api/assets/route.ts` L5-L7
  - `src/app/api/assets/[id]/route.ts` L5-L7
  - `src/app/api/assets/[id]/addons/route.ts` L4-L6
  - `src/app/api/assets/[id]/addons/[addonId]/route.ts` L4-L6
  - `src/app/api/assets/[id]/maintenance/route.ts` L4-L6
  - `src/app/api/assets/[id]/maintenance/[recordId]/route.ts` L4-L6

- **风险等级：P1**
- **为什么危险：** 如果未来需要处理时区或格式变化（如支持 ISO 8601 含时区），需要修改 6 个文件。当前只做了简单的 `new Date(value)`，对无效日期输入不抛错，静默返回 `Invalid Date`。
- **后续问题：** 某天有人修改了其中 5 处但漏了 1 处，导致行为不一致。
- **建议修复：** 抽取到 `src/lib/date.ts`，导出 `parseDate`。

---

### 2.2 `includeInCost` 逻辑在 3 个 API 文件中实现不同

- **位置：**
  - `src/app/api/assets/route.ts` L9-L13：考虑 `includeInCost` / `included` / `cost`/`amount`
  - `src/app/api/assets/[id]/route.ts` L9-L13：同上（相同版本）
  - `src/app/api/assets/[id]/addons/route.ts` L11：只用 `body.includeInCost !== false`（简化版本，不同行为！）
  - `src/app/api/assets/[id]/maintenance/route.ts` L18：`cost > 0 ? body.includeInCost !== false : Boolean(body.includeInCost)`（第三个版本！）

- **风险等级：P0**
- **为什么危险：** 不同 API 端点对同一业务规则的实现不同，导致：
  - 通过详情页 PATCH 创建维护记录时使用完整版 `includeInCost`
  - 通过专用 maintenance POST 端点使用不同版本
  - 结果：同一字段在不同入口写入的值可能不一致
- **后续问题：** 用户发现同一个维护记录，从详情页创建和从快捷入口创建，"计入成本"的默认行为不一样。
- **建议修复：** 统一到一个 `resolveIncludeInCost(item)` 函数，放在 `src/lib/cost-utils.ts`，所有端点引用同一实现。

---

### 2.3 `AssetManager` 和 `SubscriptionManager` 作为 God Component

- **位置：**
  - `src/components/asset-manager.tsx`（429 行）
  - `src/components/subscription-manager.tsx`（635 行）

- **风险等级：P1**
- **为什么危险：**
  - `AssetManager` 同时负责：数据加载、搜索防抖、筛选、卡片/列表视图切换、右键菜单、触摸长按、编辑/删除/恢复/状态切换/废弃操作
  - `SubscriptionManager` 把上述全部逻辑复制了一份，再加上客户端过滤、过期检测、进度计算
  - 右键菜单/触摸长按逻辑（约 40 行）在两个组件中逐字相同
  - 筛选 UI 模板在两个组件中结构相同
- **后续问题：** 每增加一种操作（如批量选择），需要在两个组件中各改一次。
- **建议修复：** 提取共享原语：`useDebounce`、`useContextMenu`、`useTouchMenu`、卡片视图组件、列表视图组件。

---

### 2.4 没有 service 层，业务逻辑散落在 route handler 和组件中

- **位置：** 所有 `src/app/api/**/route.ts` 文件 + 所有组件文件
- **风险等级：P1**
- **当前数据流：**

```
组件 → fetch → API route → Prisma → DB
```

没有中间层处理业务规则，导致：

- 日均成本计算在 `metrics.ts`、`format.ts`、`daily-cost-analysis.ts` 三个文件中以不同方式重复实现
- 资产总成本 = price + addOns + maintenance 的计算在 server component 和 client component 中各自实现
- 无法在非 HTTP 上下文中复用业务逻辑（如 CLI 脚本、seed 脚本）

- **建议修复：** 引入 `src/services/` 层，所有业务逻辑函数在此定义，API route 只负责 HTTP 协议适配。

---

### 2.5 `init-db.cjs` 和 `init-db.ts` 完全重复

- **位置：** `prisma/init-db.cjs`、`prisma/init-db.ts`
- **风险等级：P2**
- **问题：** 620+ 行完全相同的 SQL 在两个文件中维护。每次加字段需要改两处，而且当前已存在不同步风险：`.ts` 版缺少 `targetType/targetValue/targetUnit` 的 ALTER TABLE 补丁，而 `.cjs` 版有。
- **建议修复：** 删除其中一个，保留 `.cjs` 版（`db:push` 脚本引用它），或让 `.ts` 版引用 `.cjs` 版。

---

### 2.6 `assetEndDate` 和 `analysisEndDate` 函数重复

- **位置：**
  - `src/lib/format.ts` L40-L45：`assetEndDate`
  - `src/lib/daily-cost-analysis.ts` L33-L38：`analysisEndDate`

- **风险等级：P1**
- **问题：** 两个函数实现完全相同的逻辑（根据 status 返回对应的结束日期），但签名不同、返回值处理不同（一个返回 `Date`，一个返回 `new Date()` 兜底）。
- **建议修复：** 合并为一个，放在 `src/lib/date.ts`。

---

## 三、AI vibe coding 常见问题

### 3.1 超大规模 copy-paste：SubscriptionManager 与 AssetManager

**具体证据：**

| 代码片段 | AssetManager 行号 | SubscriptionManager 行号 | 相似度 |
|---|---|---|---|
| `handleContextMenu` | L53-L63 | L53-L65 | 100% |
| `handleTouchStart` | L65-L83 | L67-L85 | 100% |
| `handleTouchMove` | L85-L87 | L87-L89 | 100% |
| `handleTouchEnd` | L89-L91 | L91-L93 | 100% |
| `useEffect` 全局点击监听 | L93-L97 | L95-L99 | 100% |
| 防抖 `useEffect` | L99-L102 | L101-L104 | 100% |
| `load`/`loadMeta` 函数 | L104-L116 | L106-L118 | 95% |
| 卡片 `<article>` 结构 | L246-L391 | L425-L548 | 80% |
| 下拉菜单 DOM | L272-L341 | L451-L490 | 90% |
| 筛选工具栏 | L202-L237 | L320-L390 | 70% |

**修复方案：**

```typescript
// src/hooks/use-context-menu.ts
export function useContextMenu() {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [position, setPosition] = useState<MenuPosition | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  // ... 统一实现
  return { activeId, position, handleContextMenu, handleTouchStart, handleTouchMove, handleTouchEnd };
}
```

---

### 3.2 魔法值散布全项目

| 魔法值 | 位置 | 含义 | 建议常量名 |
|---|---|---|---|
| `220` | `asset-manager.tsx` L100 | 搜索防抖毫秒数 | `DEBOUNCE_SEARCH_MS` |
| `135` | `asset-manager.tsx` L58 | 下拉菜单宽度 | `CONTEXT_MENU_WIDTH` |
| `170` | `asset-manager.tsx` L59 | 下拉菜单预估高度 | `CONTEXT_MENU_HEIGHT` |
| `600` | `asset-manager.tsx` L82 | 长按触发毫秒数 | `LONG_PRESS_MS` |
| `1800` | `asset-detail-actions.tsx` L85 | Toast 自动消失毫秒数 | `TOAST_DURATION_MS` |
| `120` | `daily-cost-analysis.ts` L120 | 图表最大数据点数 | `CHART_MAX_POINTS` |
| `6` | `metrics.ts` L44 | 趋势月份数 | `TREND_MONTHS` |
| `8` | `metrics.ts` L13 | 提醒取最大条数 | `REMINDER_TAKE` |
| `30` | `daily-cost-analysis.ts` L58 | 月=30天 | `DAYS_PER_MONTH` |
| `365` | `daily-cost-analysis.ts` L59 | 年=365天 | `DAYS_PER_YEAR` |

**修复：** 创建 `src/lib/constants.ts`。

---

### 3.3 `JSON.parse(JSON.stringify(...))` 序列化反模式

- **位置：** `src/app/assets/[id]/page.tsx` L64-L67

```typescript
const clientAsset = JSON.parse(JSON.stringify(asset)) as Asset;
const clientMeta = JSON.parse(JSON.stringify({ categories, tags, locations }));
const maintenanceClientRecords = JSON.parse(JSON.stringify(asset.maintenanceRecords));
const addonClientRecords = JSON.parse(JSON.stringify(asset.addOns));
```

**为什么是问题：**

- 这是应对 Prisma 返回 Date 对象无法直接传给 client component 的 workaround
- 丢失类型安全（`as Asset` 强转）
- 序列化/反序列化大对象有性能开销
- 没有语义，接手的开发者不理解为什么这样做
- 重复执行 4 次

**修复：** 封装 `toPlain<T>(data: T): Serialized<T>` 工具函数，并加注释说明原因。

```typescript
// src/lib/serialize.ts
/**
 * 将 Prisma 返回的包含 Date 对象的数据转为 JSON 安全的纯对象，
 * 以便传递给 Client Component。
 * 注意：会丢失 Date 类型，所有日期变为 ISO 字符串。
 */
export function toPlain<T>(data: T): Serialized<T> {
  return JSON.parse(JSON.stringify(data));
}
```

---

### 3.4 手动维护的类型文件与 Prisma 生成类型不同步

- **位置：** `src/lib/types.ts`

**具体问题：**

1. `Asset.targetDailyCost` 定义为 `number | string | null` 联合类型，而 Prisma 中定义是 `Decimal?`。当 `JSON.stringify` 序列化后变成 string，但业务代码需要 number。这种摇摆类型让所有消费者都必须额外做 `Number()` 转换。

2. `MaintenanceRecord.updatedAt` 定义为 `updatedAt?: string` 可选，而 Prisma schema 中是 `DateTime? @updatedAt`。

3. 全量手写类型与 Prisma 自动生成的类型存在事实上的不一致风险——每次 Schema 变更都需要手动同步。

**建议：** 考虑使用 `Prisma.validator` 或 `@prisma/client` 导出的类型来派生 domain types，减少手动维护。

---

### 3.5 `any` 类型在 API 层滥用

| 位置 | 代码 |
|---|---|
| `src/app/api/assets/route.ts` L9 | `function includeInCost(item: any)` |
| `src/app/api/assets/route.ts` L58 | `const body = await request.json();` （无类型） |
| `src/app/api/assets/route.ts` L104 | `(body.maintenanceRecords ?? []).map((item: any) => ...` |
| `src/app/api/assets/[id]/route.ts` L9 | `function includeInCost(body: any)` |
| `src/components/subscription-form.tsx` L43 | `const body: any = { ... };` |

**风险：** 所有 API 输入都没有运行时校验。用户可以发任意 JSON，Prisma 可能在深层抛出非预期异常。

**修复：** 引入 Zod 做输入校验。

---

### 3.6 SubscriptionManager 客户端侧过滤 + 全量加载

`SubscriptionManager` 从 API 获取全量订阅数据后，在客户端用 `useMemo` 做状态/周期/续费模式的过滤。API 层不支持 `status`、`billingCycle`、`autoRenew` 过滤参数，导致：

1. 前端全量拉取
2. 前端计算过滤 + 统计
3. 订阅超过 200 个时，渲染时间明显变长

这是典型 AI vibe coding 模式：先用简单方式跑通功能，然后忘记重构为正确的服务端分页/过滤。

**修复：** API 层支持 `status`、`billingCycle`、`autoRenew` 过滤参数，让服务端做过滤。

---

### 3.7 `cycleLabels` 重复定义

- **位置：**
  - `src/lib/format.ts` L15-L22：`billingCycleLabel`
  - `src/components/subscription-manager.tsx` L264-L271：`cycleLabels`（内联定义）

两个地方定义了完全相同的映射表，但名字不同。

---

### 3.8 `dailyCost` 函数在两个文件中重复实现

- **位置：**
  - `src/lib/format.ts` L47-L50：`dailyCost`（简化版，只考虑 price）
  - `src/lib/daily-cost-analysis.ts`：`buildDailyCostAnalysis`（完整版，考虑 totalCost）

`format.ts` 中的 `dailyCost` 只计算 `price / days`，不考虑 addOns 和 maintenance。而 `daily-cost-analysis.ts` 中的 `buildDailyCostAnalysis` 考虑了 totalCost。但调用方（如 `metrics.ts` L23）使用的 `dailyCost` 只基于 price，导致首页的"当前日均成本"与实际成本不一致。

---

## 四、性能问题

### 4.1 Dashboard 全量查询 + 内存计算

- **位置：** `src/lib/metrics.ts` L5-L6

```typescript
const assets = await prisma.asset.findMany({
  where: { deletedAt: null },
  include: { category: true }
});
```

**分析：** Dashboard 拉取所有资产到 Node.js 内存中，然后：
- 在 JS 中做 `filter(isSubscription)` / `filter(!isSubscription)`
- 在 JS 中 reduce 计算 currentHolding / activeDailyCost / annualSubscription
- 在 JS 中 sort + slice 获取高价值排名和最近资产
- 在 JS 中 loop 生成 6 个月的 trend 数据

**性能收益估算：** 当资产数达到 5000 时，这条查询可能传输数百 MB 数据。改为 SQL 聚合查询可以将数据传输降到几十 KB。

**推荐方案：**
- 用 `prisma.$queryRaw` 或 Prisma 的 `aggregate`/`groupBy` 在 DB 层做聚合
- trend 数据可以预计算或使用 DB 窗口函数

---

### 4.2 所有图表组件无 memo，recharts 全量导入

- **位置：** `src/components/charts.tsx`

```typescript
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
```

recharts 是一个约 500KB 的库，所有图表组件（`ValueTrend`、`SoftAreaChart`、`SoftBarChart`、`StackedStatusChart`、`CategoryPie`、`RankBar`）都没有 `React.memo`，每次父组件 re-render 都会重新渲染所有图表。

**推荐方案：**
- 对图表组件加 `React.memo` + 浅比较
- 考虑 `next/dynamic` 对 recharts 做懒加载（`ssr: false`）

---

### 4.3 资产列表查询每次都 include 不必要的关系数据

- **位置：** `src/app/api/assets/route.ts` L20-L27

```typescript
function assetInclude() {
  return {
    category: true,
    location: { include: { parent: true } },
    tags: { include: { tag: true } },
    reminders: { orderBy: { date: "asc" as const } }
  };
}
```

列表页查询包含了 `reminders`（可能很多条），但列表页只展示卡片/表格，根本不用 reminders 数据。每个资产都多拉了一个 reminders 数组。

虽然 SQLite 是本地文件没有网络延迟，但 Include 多表会触发额外的 SQL 查询。

**修复方案：**

```typescript
// 列表页 —— 只需要展示用字段
function assetListInclude() {
  return {
    category: true,
    location: { include: { parent: true } },
    tags: { include: { tag: true } }
  };
}

// 详情页 —— 才拉全部
function assetDetailInclude() {
  return {
    ...assetListInclude(),
    maintenanceRecords: { orderBy: { date: "desc" } },
    addOns: { orderBy: { createdAt: "desc" } },
    attachments: { orderBy: { createdAt: "desc" } },
    reminders: { orderBy: { date: "asc" } }
  };
}
```

---

### 4.4 Insights 页面大量数据客户端计算

- **位置：** `src/components/insights-client.tsx` L68

当 assets 数组很大（如 5000+ 条）时，每个 range switch 都会触发 O(n*m) 的计算（n = 资产数，m = 时间点数量）。`useMemo` 的依赖 `assets` 是整个资产数组，任何父组件 re-render 都会重新计算。

**推荐方案：** 将聚合计算移到服务端，insights-client 只负责渲染。

---

### 4.5 无列表虚拟化

当前资产卡片列表使用普通的 CSS Grid 渲染所有卡片。当资产数量达到 500+ 时，DOM 节点数会显著增加，影响滚动性能。

**推荐方案：** 引入分页（每页 24-48 条），或使用虚拟滚动。

---

## 五、Bug 风险分析

### 【高概率未来 Bug 1】资产编码竞争条件

- **位置：** `src/app/api/assets/route.ts` L15-L18

```typescript
async function nextAssetCode() {
  const count = await prisma.asset.count();
  return `SS-${new Date().getFullYear()}-${String(count + 1).padStart(4, "0")}`;
}
```

**复现路径：**

1. 两个用户（或两个标签页）同时 POST 创建资产
2. 请求 A 执行 count → 得到 10 → 生成 SS-2026-0011
3. 请求 B 执行 count → 得到 10 → 生成 SS-2026-0011
4. 两个资产得到相同的 assetCode
5. 数据库有 UNIQUE 约束，第二个会报错，用户看到 500

**修复方案：** 使用 `cuid()` 或 UUID 作为 `assetCode`，或者使用数据库事务 + 行锁。或者使用 `INSERT ... RETURNING` 在事务中完成。

---

### 【高概率未来 Bug 2】PUT 更新资产时先删除再创建标签 — 无事务

- **位置：** `src/app/api/assets/[id]/route.ts` L45-L46

```typescript
await prisma.assetTag.deleteMany({ where: { assetId: id } });
await prisma.reminder.deleteMany({ where: { assetId: id, type: "SUBSCRIPTION_RENEWAL" } });
```

**复现路径：**

1. 用户编辑资产，修改标签
2. `deleteMany` 成功执行，所有旧标签被删除
3. `asset.update` 执行时，如果 body 中的 tagIds 为空或解析失败，新的标签不会被创建
4. 结果：资产的所有标签被清空，但用户以为自己只是修改了名称

此外，第 46 行无条件删除所有 `SUBSCRIPTION_RENEWAL` 类型的提醒——即使用户只是在修改资产价格（没有改续费设置），也会丢失提醒记录。

**修复方案：** 用 Prisma 的 `$transaction` 包裹多步操作，或者用 Prisma 的 `set` 关系来原子替换标签。对于提醒，应该只在续费设置变化时才删除重建。

---

### 【高概率未来 Bug 3】Upload API SSRF 风险

- **位置：** `src/app/api/upload/route.ts` L22-L28

```typescript
const url = new URL(sourceUrl);
if (!["http:", "https:"].includes(url.protocol)) ...
const response = await fetch(url);
```

**复现路径：**

1. 用户传入 `url=http://169.254.169.254/latest/meta-data/`（AWS 元数据端点）
2. 或 `url=http://localhost:3000/api/export`（本地服务）
3. 或 `url=http://internal-corp-service/sensitive`
4. 服务器会 fetch 这些内部地址

虽然有协议检查，但没有做 hostname 白名单/黑名单。这是一个真实的 SSRF 漏洞。

**修复方案：** 解析 URL hostname，拒绝 private IP 段和 localhost。

---

### 【高概率未来 Bug 4】`dailyCost` 函数 SOLD 资产 soldPrice 为 null 时的问题

- **位置：** `src/lib/format.ts` L47-L50

```typescript
export function dailyCost(asset: { ... }) {
  const end = assetEndDate(asset);
  const base = asset.status === "SOLD" ? asset.price - (asset.soldPrice ?? 0) : asset.price;
  return base / daysBetween(asset.purchaseDate, end);
}
```

**问题：** 当 status 为 SOLD 但 soldPrice 为 null 时，`base = asset.price - 0 = asset.price`。当 soldPrice 超过 price 时（卖出价比买入价高），base 为负数，dailyCost 也变为负数。UI 上显示 `-¥xxx/天`。

**修复方案：** 对负值做处理，或者至少用 `Math.max(0, base)` 兜底。

---

### 【高概率未来 Bug 5】Meta API upsert 空 ID 隐患

- **位置：** `src/app/api/meta/route.ts` L15-L18

```typescript
const item = await prisma.category.upsert({
  where: { id: body.id ?? "" },
  ...
});
```

当 `body.id` 为空时，`where: { id: "" }` 会在数据库中查找 id="" 的记录。如果恰好有一条记录的 id 是空字符串，会导致意外更新。

**修复方案：** 明确区分 create 和 update 路径。

---

### 【高概率未来 Bug 6】日期计算不处理时区偏移

到处使用的 `new Date(value)` 和 `setHours(0,0,0,0)` 是本地时区操作。如果服务器部署在 UTC 时区但用户在中国，可能会导致日期计算偏差一天。

**修复方案：** 统一使用 `date-fns` 或 `luxon` 处理日期，或者至少使用 UTC 方法。

---

## 六、工程质量问题

### 6.1 TypeScript 类型质量

| 问题 | 说明 |
|---|---|
| `any` 类型 | API route 所有 `request.json()` 返回都是 `any`，然后直接当 object 操作 |
| `as never` 强转 | `src/app/api/assets/route.ts` L44 的 `status as never` 是为绕过 Prisma 类型检查 |
| `as const` 滥用 | `"asc" as const` 多处出现，因为 Prisma 类型推断不准确 |
| 手动类型与 Prisma 类型不同步 | `src/lib/types.ts` 中的 `Asset` 类型与 Prisma 生成的 `Asset` 不完全一致 |

### 6.2 缺少输入校验

每个 API 端点都应该有 Zod schema 做输入校验。当前没有，用户可以发送任意 JSON。

### 6.3 缺少错误处理策略

- 所有 API 的错误处理都是隐式的（依赖 Next.js 默认 500 处理）
- 没有 ErrorBoundary 组件
- `try/catch` 非常稀疏，仅在 `src/app/uploads/[...path]/route.ts` 中有一次

### 6.4 缺少测试

项目没有任何测试文件（`*.test.ts`、`*.spec.ts`、`__tests__` 目录都没有）。

### 6.5 缺少日志体系

除了 Prisma 的 `log: ["error", "warn"]`，没有任何应用级别的日志。

### 6.6 数据库设计问题

1. **`AddOn.included` 冗余字段：** 与 `includeInCost` 语义相同但独立维护，两个布尔字段需要始终保持同步。AGENTS.md 明确规定要同步但靠人肉记忆。
2. **Asset 表字段过多（30+ 列）：** 实体资产和订阅服务混在同一张表，导致大量字段对不同类型无意义（实物资产的 `billingCycle` 为 null，订阅的 `serialNumber` 为 null）。
3. **`Reminder.assetId` 可空但 `onDelete: SetNull`：** 当资产被永久删除时，提醒变为孤立记录。

### 6.7 配置管理

- 只有一个 `.env` 文件，无环境区分
- 没有 `.env.example` 文件
- `DATABASE_URL` 硬编码在 `prisma.ts` fallback 中

---

## 七、推荐架构

### 当前架构

```
src/
├── app/           ← 路由 + 页面（含大量业务逻辑）
│   ├── api/       ← API 路由（业务逻辑直接写在这里）
│   └── .../       ← 页面组件
├── components/    ← 客户端组件（含大量业务逻辑）
└── lib/           ← 工具函数（职责混乱）
```

**问题：** 没有分层。UI、业务逻辑、数据访问全部混在一起。

### 推荐架构

```
src/
├── app/                   ← 路由层（薄层，只做 HTTP 适配）
│   ├── api/               ← API route handlers（调用 service）
│   └── (pages)/            ← 页面（SSR + 组合组件）
├── components/            ← UI 组件（纯展示 + 交互）
│   ├── ui/                ← 基础 UI（Button、Input、Card 等）
│   ├── features/          ← 功能组件（AssetList、SubscriptionCard 等）
│   └── layout/            ← 布局组件（AppShell、Sidebar 等）
├── services/              ← 业务逻辑层（无 UI/HTTP 依赖）
│   ├── asset-service.ts
│   ├── subscription-service.ts
│   ├── cost-calculator.ts
│   ├── metrics-service.ts
│   └── export-service.ts
├── db/                    ← 数据访问层
│   ├── prisma.ts          ← Prisma client 单例
│   └── queries/           ← 复杂查询
├── lib/                   ← 纯工具函数（无业务逻辑）
│   ├── date.ts
│   ├── format.ts
│   ├── cn.ts              ← classname 合并
│   └── constants.ts
├── hooks/                 ← 共享 React hooks
│   ├── use-debounce.ts
│   ├── use-context-menu.ts
│   ├── use-toast.ts
│   └── use-api.ts
├── validation/            ← Zod schemas
│   ├── asset.schema.ts
│   ├── subscription.schema.ts
│   └── meta.schema.ts
└── types/                 ← 共享类型（从 Prisma 衍生）
    └── domain.ts
```

### 各目录职责

| 目录 | 职责 | 允许依赖 |
|---|---|---|
| `app/` | HTTP 路由 + 页面组合 | services, components, validation |
| `components/ui/` | 纯展示，无业务逻辑 | lib |
| `components/features/` | 功能组件，组合 UI + hooks | hooks, lib, ui |
| `components/layout/` | 布局组件 | ui |
| `services/` | 业务逻辑，无 HTTP/UI 依赖 | db, lib, validation |
| `db/` | 数据访问 | lib |
| `lib/` | 纯工具函数 | 无 |
| `hooks/` | React hooks | lib, services（通过 API） |
| `validation/` | Zod schema | lib |
| `types/` | TypeScript 类型定义 | lib |

### 为什么更好

- 路由层只做参数提取和 HTTP 响应
- Service 层可被 API route、Server Component、seed 脚本复用
- Validation 层统一做输入校验
- Hooks 层避免复制粘贴
- 每个目录职责单一，依赖方向清晰

---

## 八、分阶段重构计划

### 第一阶段（低风险高收益）—— 预计 2-3 天

**目标：** 消除最高风险的重复代码和 bug。

**修改内容：**

| # | 任务 | 文件 | 风险 |
|---|---|---|---|
| 1 | 创建 `src/lib/date.ts`，集中 `parseDate` | 新建 + 6 处引用的 API 文件 | 低 |
| 2 | 创建 `src/lib/cost-utils.ts`，统一 `includeInCost` | 新建 + 3 处 API 文件 | 低 |
| 3 | 创建 `src/lib/constants.ts`，消除魔法值 | 新建 + 多处引用 | 低 |
| 4 | 创建 `src/hooks/use-debounce.ts` | 新建 + 2 个 Manager | 低 |
| 5 | 修复 Upload API 的 SSRF 漏洞 | 1 个文件 | 低 |
| 6 | 修复 PUT asset 的无事务标签删除 | 1 个文件 | 中 |
| 7 | 为列表查询 API 创建轻量版 `include` | 1 个文件 | 低 |
| 8 | 删除 `init-db.ts`，统一使用 `init-db.cjs` | 1 个文件删除 | 低 |
| 9 | 合并 `assetEndDate` 和 `analysisEndDate` | 2 个文件 | 低 |

**影响范围：** 多处 API 文件、两个 manager 组件
**预计收益：** P0 风险消除，可维护性提升 20%

---

### 第二阶段（中等改造）—— 预计 3-5 天

**目标：** 消除 God Component 和代码重复。

**修改内容：**

| # | 任务 | 文件 | 风险 |
|---|---|---|---|
| 1 | 提取 `useContextMenu` hook | 新建 + 2 个 Manager | 中 |
| 2 | 提取共享的卡片视图组件 `AssetCard` | 新建 + 2 个 Manager | 中 |
| 3 | 提取共享的筛选工具栏 `FilterToolbar` | 新建 + 2 个 Manager | 中 |
| 4 | Subscription API 支持服务端过滤 | 1 个 API + 1 个组件 | 中 |
| 5 | 引入 Zod 到所有 API 入口 | 所有 API 文件 | 中 |
| 6 | 封装 `JSON.parse(JSON.stringify(...))` 为 `toPlain()` | 新建 + 1 个页面 | 低 |
| 7 | 创建 `src/services/asset-service.ts` | 新建 + 2 个 API | 中 |
| 8 | 创建 `src/services/metrics-service.ts` | 新建 + 1 个 API | 中 |
| 9 | 封装 `useToast` hook | 新建 + 2 个组件 | 低 |

**风险：** 中等。涉及 API 签名变化（加过滤参数），需要改前端调用。

---

### 第三阶段（架构升级）—— 预计 5-7 天

**目标：** 建立清晰的架构分层。

**修改内容：**

| # | 任务 | 说明 |
|---|---|---|
| 1 | 完善 service 层，所有 API route 变为薄适配层 | 提升可测试性 |
| 2 | 将 AssetManager 拆分为 `AssetListPage` + `AssetCardView` + `AssetTableView` | 组件职责单一 |
| 3 | 引入 SQL 聚合查询替代内存计算（Dashboard/统计） | 性能提升 |
| 4 | 添加 ErrorBoundary 和全局错误处理 | 稳定性提升 |
| 5 | 添加测试（至少 service 层和关键工具函数的单元测试） | 重构安全网 |
| 6 | 评估 `AddOn.included` 字段是否可以删除 | 消除数据冗余 |
| 7 | 为大数据量场景添加分页支持 | 扩展性 |
| 8 | 引入日志体系 | 可观测性 |

**长期收益：** 可测试、可扩展、新人可上手。

---

## 九、具体重构建议

### 9.1 统一 parseDate

**当前问题代码模式：** 6 个文件中各自定义：

```typescript
function parseDate(value?: string | null) {
  return value ? new Date(value) : null;
}
```

**推荐实现方式：**

```typescript
// src/lib/date.ts

/**
 * 将字符串或 null 解析为 Date 对象。
 * 无效日期返回 null，而不是静默返回 Invalid Date。
 */
export function parseDate(value?: string | null): Date | null {
  if (!value) return null;
  const date = new Date(value);
  if (isNaN(date.getTime())) return null;
  return date;
}

/**
 * 根据资产状态返回成本计算的截止日期。
 * ACTIVE 状态返回今天，其他状态返回对应日期。
 */
export function analysisEndDate(input: {
  status: string;
  soldDate?: Date | string | null;
  retiredDate?: Date | string | null;
  lostDate?: Date | string | null;
}): Date {
  if (input.status === "SOLD" && input.soldDate) return new Date(input.soldDate);
  if (input.status === "RETIRED" && input.retiredDate) return new Date(input.retiredDate);
  if (input.status === "LOST" && input.lostDate) return new Date(input.lostDate);
  return new Date();
}

/**
 * 计算两个日期之间的天数（含首尾）。
 */
export function inclusiveDays(start?: Date | string | null, end: Date = new Date()): number {
  if (!start) return 0;
  const from = new Date(start);
  from.setHours(0, 0, 0, 0);
  const to = new Date(end);
  to.setHours(0, 0, 0, 0);
  return Math.max(1, Math.floor((to.getTime() - from.getTime()) / 86400000) + 1);
}
```

**为什么更好：**

- 一处定义，6 处引用
- 增加无效日期检测（`new Date("not-a-date")` 不再静默失败）
- 合并了 `assetEndDate` 和 `analysisEndDate` 的重复逻辑
- 所有 API 端点行为统一

---

### 9.2 统一 includeInCost

**当前问题代码模式（3 种不同实现）：**

```typescript
// 版本 A - assets/route.ts（完整版）
function includeInCost(item: any) {
  if (typeof item.includeInCost === "boolean") return item.includeInCost;
  if (typeof item.included === "boolean") return item.included;
  return Number(item.cost ?? item.amount ?? 0) > 0;
}

// 版本 B - addons/route.ts（简化版）
const counted = body.includeInCost !== false;

// 版本 C - maintenance/route.ts（条件版）
includeInCost: cost > 0 ? body.includeInCost !== false : Boolean(body.includeInCost),
```

**推荐实现方式：**

```typescript
// src/lib/cost-utils.ts

export interface IncludeInCostInput {
  includeInCost?: boolean;
  included?: boolean;
  cost?: number;
  amount?: number;
}

/**
 * 解析是否计入成本。
 * 优先级：includeInCost > included > 金额 > 0
 */
export function resolveIncludeInCost(item: IncludeInCostInput): boolean {
  if (typeof item.includeInCost === "boolean") return item.includeInCost;
  if (typeof item.included === "boolean") return item.included;
  const value = item.cost ?? item.amount ?? 0;
  return Number(value) > 0;
}

/**
 * 创建 AddOn 时确保 includeInCost 和 included 同步。
 */
export function syncAddOnIncludeFlags(includeInCost: boolean): {
  includeInCost: boolean;
  included: boolean;
} {
  return { includeInCost, included: includeInCost };
}
```

**为什么更好：**

- 所有 5 个调用点行为完全一致
- `included`/`includeInCost` 同步逻辑集中管理
- 有明确的函数签名，不再用 `any`

---

### 9.3 SSRF 修复

**当前问题代码：**

```typescript
// upload/route.ts L22-L25
const url = new URL(sourceUrl);
if (!["http:", "https:"].includes(url.protocol)) return ...
const response = await fetch(url);
```

**推荐实现：**

```typescript
// src/lib/url-validator.ts

const BLOCKED_HOSTS = ["localhost", "127.0.0.1", "0.0.0.0", "::1"];
const BLOCKED_PREFIXES = [
  "10.", "172.16.", "172.17.", "172.18.", "172.19.", "172.20.",
  "172.21.", "172.22.", "172.23.", "172.24.", "172.25.", "172.26.",
  "172.27.", "172.28.", "172.29.", "172.30.", "172.31.", "192.168."
];

export function isSafeUrl(urlString: string): { safe: boolean; reason?: string } {
  try {
    const url = new URL(urlString);
    if (!["http:", "https:"].includes(url.protocol)) {
      return { safe: false, reason: "仅支持 http/https" };
    }
    const hostname = url.hostname.toLowerCase();
    if (BLOCKED_HOSTS.includes(hostname)) {
      return { safe: false, reason: "不允许访问内部地址" };
    }
    if (BLOCKED_PREFIXES.some((p) => hostname.startsWith(p))) {
      return { safe: false, reason: "不允许访问私有网络地址" };
    }
    return { safe: true };
  } catch {
    return { safe: false, reason: "无效 URL" };
  }
}
```

**在 upload route 中使用：**

```typescript
const check = isSafeUrl(sourceUrl);
if (!check.safe) return NextResponse.json({ error: check.reason }, { status: 400 });
```

---

### 9.4 提取 useContextMenu

**当前问题代码（40 行在 2 个文件中重复）：**

```typescript
// hooks/use-context-menu.ts
import { useState, useRef, useEffect, useCallback } from "react";

interface MenuPosition {
  x: number;
  y: number;
  alignRight: boolean;
  alignBottom: boolean;
}

const MENU_WIDTH = 135;
const MENU_HEIGHT = 170;
const LONG_PRESS_MS = 600;

export function useContextMenu() {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [position, setPosition] = useState<MenuPosition | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    const handler = () => setActiveId(null);
    window.addEventListener("click", handler);
    return () => window.removeEventListener("click", handler);
  }, []);

  const handleContextMenu = useCallback(
    (e: React.MouseEvent, id: string) => {
      e.preventDefault();
      e.stopPropagation();
      const rect = e.currentTarget.getBoundingClientRect();
      setPosition({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        alignRight: e.clientX + MENU_WIDTH > window.innerWidth,
        alignBottom: e.clientY + MENU_HEIGHT > window.innerHeight,
      });
      setActiveId(id);
    },
    []
  );

  const handleTouchStart = useCallback(
    (e: React.TouchEvent, id: string) => {
      const touch = e.touches[0];
      const rect = e.currentTarget.getBoundingClientRect();
      const clientX = touch.clientX;
      const clientY = touch.clientY;
      timerRef.current = setTimeout(() => {
        setPosition({
          x: clientX - rect.left,
          y: clientY - rect.top,
          alignRight: clientX + MENU_WIDTH > window.innerWidth,
          alignBottom: clientY + MENU_HEIGHT > window.innerHeight,
        });
        setActiveId(id);
      }, LONG_PRESS_MS);
    },
    []
  );

  const handleTouchMove = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  const handleTouchEnd = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  return {
    activeId,
    position,
    handleContextMenu,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
  };
}
```

**使用示例：**

```typescript
// AssetManager 中
const { activeId, position, handleContextMenu, handleTouchStart, handleTouchMove, handleTouchEnd } = useContextMenu();

// 在卡片上
<article
  onContextMenu={(e) => handleContextMenu(e, asset.id)}
  onTouchStart={(e) => handleTouchStart(e, asset.id)}
  onTouchMove={handleTouchMove}
  onTouchEnd={handleTouchEnd}
>
```

---

### 9.5 引入 Zod 校验

**当前问题：** 所有 API 入口无输入校验。

**推荐实现：**

```typescript
// src/validation/asset.schema.ts
import { z } from "zod";

export const createAssetSchema = z.object({
  name: z.string().min(1, "名称不能为空").max(200),
  description: z.string().max(2000).nullable().optional(),
  status: z.enum(["ACTIVE", "RETIRED", "SOLD", "LOST"]).default("ACTIVE"),
  price: z.number().min(0).default(0),
  purchaseDate: z.string().nullable().optional(),
  purchaseChannel: z.string().max(200).nullable().optional(),
  orderNumber: z.string().max(100).nullable().optional(),
  serialNumber: z.string().max(100).nullable().optional(),
  warrantyExpireDate: z.string().nullable().optional(),
  coverImage: z.string().nullable().optional(),
  notes: z.string().max(5000).nullable().optional(),
  soldDate: z.string().nullable().optional(),
  soldPrice: z.number().min(0).nullable().optional(),
  retiredDate: z.string().nullable().optional(),
  lostDate: z.string().nullable().optional(),
  isSubscription: z.boolean().default(false),
  billingCycle: z.enum(["MONTHLY", "QUARTERLY", "HALF_YEARLY", "YEARLY", "ONE_TIME", "CUSTOM"]).nullable().optional(),
  nextRenewalDate: z.string().nullable().optional(),
  autoRenew: z.boolean().default(false),
  targetType: z.string().nullable().optional(),
  targetValue: z.number().nullable().optional(),
  targetUnit: z.string().nullable().optional(),
  targetDailyCost: z.number().nullable().optional(),
  locationId: z.string().nullable().optional(),
  categoryId: z.string().nullable().optional(),
  tagIds: z.array(z.string()).default([]),
  renewalReminderDate: z.string().nullable().optional(),
  maintenanceRecords: z.array(z.any()).default([]),
  addOns: z.array(z.any()).default([]),
});

export const patchAssetActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("trash") }),
  z.object({ action: z.literal("status"), status: z.enum(["ACTIVE", "RETIRED", "SOLD", "LOST"]) }),
  z.object({ action: z.literal("restore") }),
  z.object({ action: z.literal("targetDailyCost"), targetDailyCost: z.number().positive().nullable() }),
  z.object({ action: z.literal("cover"), coverImage: z.string() }),
  z.object({
    action: z.literal("maintenance"),
    date: z.string(),
    type: z.string(),
    cost: z.number().min(0).default(0),
    includeInCost: z.boolean().default(true),
    provider: z.string().nullable().optional(),
    description: z.string().nullable().optional(),
    attachment: z.string().nullable().optional(),
  }),
  z.object({
    action: z.literal("addon"),
    name: z.string().min(1),
    type: z.string().nullable().optional(),
    amount: z.number().min(0).default(0),
    purchaseDate: z.string().nullable().optional(),
    purchaseChannel: z.string().nullable().optional(),
    orderNumber: z.string().nullable().optional(),
    includeInCost: z.boolean().default(true),
    description: z.string().nullable().optional(),
    attachment: z.string().nullable().optional(),
  }),
]);
```

**在 API route 中使用：**

```typescript
export async function POST(request: Request) {
  const body = await request.json();
  const parsed = createAssetSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ errors: parsed.error.flatten() }, { status: 400 });
  }
  const data = parsed.data;
  // ... 使用类型安全的数据
}
```

---

### 9.6 引入 ErrorBoundary

```typescript
// src/components/error-boundary.tsx
"use client";

import { Component, type ReactNode } from "react";

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error?: Error;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      return (
        this.props.fallback ?? (
          <div className="card" style={{ padding: 32, textAlign: "center" }}>
            <h2>页面出错了</h2>
            <p className="muted">{this.state.error?.message}</p>
            <button
              className="btn"
              onClick={() => this.setState({ hasError: false })}
            >
              重试
            </button>
          </div>
        )
      );
    }
    return this.props.children;
  }
}
```

---

### 9.7 引入 useToast hook

```typescript
// src/hooks/use-toast.ts
import { useState, useCallback } from "react";

const TOAST_DURATION_MS = 1800;

export function useToast() {
  const [toast, setToast] = useState("");

  const show = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), TOAST_DURATION_MS);
  }, []);

  return { toast, show };
}
```

---

## 十、技术债清单

### 必须立即处理（P0）

| # | 问题 | 当前状态 | 修复后 | 风险 | 若不处理，半年后... |
|---|---|---|---|---|---|
| 1 | Upload API SSRF 漏洞 | 无 hostname 校验 | 加白名单/黑名单 | 高 | 有安全事件风险，内部服务可被探测 |
| 2 | 资产编码竞争条件 | `count() + 1` | 使用事务或 UUID | 中 | 生产环境偶发 500，难以排查 |
| 3 | PUT 路由无事务删除标签 | `deleteMany` → `update` | `$transaction` 包裹 | 高 | 用户数据丢失（标签被清空） |
| 4 | `includeInCost` 三版本不一致 | 3 种实现 | 统一到 `cost-utils.ts` | 高 | 多个入口写入的值矛盾，数据修复成本极高 |
| 5 | 无输入校验 | 无 Zod | 所有 API 入口加 Zod | 高 | 脏数据进入数据库，后续清理困难 |

### 建议近期处理（P1）

| # | 问题 | 当前状态 | 修复后 | 若不处理，半年后... |
|---|---|---|---|---|
| 6 | AssetManager / SubscriptionManager 重复代码 | 40% 重复 | 提取 hooks 和共享组件 | 每次加功能改两处，总会遗漏一处 |
| 7 | `parseDate` 6 处 copy-paste | 6 个文件 | 集中到 `lib/date.ts` | 需要统一改时找不全 |
| 8 | `assetEndDate` / `analysisEndDate` 重复 | 2 个文件 | 合并为一个函数 | 修改逻辑时只改了一处，行为不一致 |
| 9 | Dashboard 全量内存计算 | 拉全部资产 | SQL 聚合查询 | 资产超 1000 时页面明显变慢 |
| 10 | Subscription 客户端过滤 | 全量拉取+前端过滤 | API 层支持过滤参数 | 数据越多越慢 |
| 11 | 列表 include reminders | 拉不需要的数据 | 列表/详情分开 include | 浪费 SQLite 查询 |
| 12 | `any` 类型泛滥 | 多处 `any` | 引入 Zod + 类型推导 | 重构时找不到类型依赖 |
| 13 | 无 ErrorBoundary | 无 | 添加全局 ErrorBoundary | 一个组件崩溃导致整页白屏 |
| 14 | `JSON.parse(JSON.stringify())` 裸用 | 4 次调用 | 封装 `toPlain()` | 开发者不理解意图，可能误删 |

### 未来优化（P2）

| # | 问题 | 当前状态 | 修复后 | 若不处理，半年后... |
|---|---|---|---|---|
| 15 | 双 init-db 文件 | 2 个文件 | 保留 1 个 | 修改 Schema 时可能不同步 |
| 16 | `AddOn.included` 冗余字段 | 2 个布尔字段 | 只保留 `includeInCost` | 某次 bug 修复后两个字段不再同步 |
| 17 | Asset 表字段过多不分表 | 30+ 列 | 评估继承/分表 | 扩展新类型时无处安放字段 |
| 18 | 无测试覆盖 | 0 测试 | service 层 + 工具函数测试 | 重构时没有安全网，回归风险高 |
| 19 | 无分页 | 全量列表 | 服务端分页 | 数据量大的时候列表无法使用 |
| 20 | 缺少日志体系 | 无 | 引入 winston/pino | 线上问题无法追踪 |
| 21 | `dailyCost` 不包含 addOns/maintenance | 两个版本不一致 | 统一使用 totalCost | 首页和详情页的日均成本数字不一致 |
| 22 | 无 `.env.example` | 无 | 创建 | 新人不知道需要哪些环境变量 |
| 23 | recharts 无动态导入 | 全量打包 | `next/dynamic` | 首页 JS bundle 过大 |

---

## 附录：快速修复 Checklist

### 今天就可以做（每项 < 30 分钟）

- [ ] 创建 `src/lib/date.ts`，放入 `parseDate`、`analysisEndDate`、`inclusiveDays`
- [ ] 创建 `src/lib/constants.ts`，放入所有魔法值
- [ ] 创建 `src/lib/cost-utils.ts`，放入 `resolveIncludeInCost`、`syncAddOnIncludeFlags`
- [ ] 修复 Upload API SSRF（加 `isSafeUrl` 检查）
- [ ] 创建 `src/lib/serialize.ts`，封装 `toPlain()`
- [ ] 删除 `prisma/init-db.ts`，只保留 `init-db.cjs`
- [ ] 创建 `.env.example`

### 本周末可以做（每项 1-2 小时）

- [ ] 创建 `src/hooks/use-debounce.ts`
- [ ] 创建 `src/hooks/use-context-menu.ts`
- [ ] 创建 `src/hooks/use-toast.ts`
- [ ] 为所有 API 入口添加 Zod 校验
- [ ] 用 `$transaction` 包裹 PUT 路由的多步操作
- [ ] 列表查询 API 创建轻量版 `include`（去掉 reminders）
- [ ] 创建 `src/components/error-boundary.tsx`
- [ ] 为图表组件添加 `React.memo`

### 下个迭代做

- [ ] 提取 AssetManager 和 SubscriptionManager 中的共享 UI 组件
- [ ] 创建 `src/services/` 层，迁移业务逻辑
- [ ] Subscription API 支持服务端过滤
- [ ] 编写 service 层和工具函数的单元测试
- [ ] 引入 `next/dynamic` 懒加载 recharts
- [ ] 评估 `AddOn.included` 是否可移除