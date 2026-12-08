# 03. 数据模型

> 来源: [prisma/schema.prisma](file:///h:/WORK/SeeSum/prisma/schema.prisma)
> 维护: 修改本节前请同步 [prisma/init-db.cjs](file:///h:/WORK/SeeSum/prisma/init-db.cjs) 与 [prisma/init-db.ts](file:///h:/WORK/SeeSum/prisma/init-db.ts) 中的 `CREATE TABLE` 与 `ALTER TABLE` 补丁。

## 3.1 全局约定

- ID 全部使用 `@default(cuid())`。
- 软删除: 关键业务模型(`Asset`)有 `deletedAt DateTime?` 字段,删除走 PATCH `action: "trash"`,真实删除只在 `DELETE` route 或回收站"永久清空"时使用。
- 索引: 高频查询字段都有 `@@index`(`deletedAt`、`isSubscription + deletedAt`、`status`、`categoryId`、`updatedAt` 等)。
- 颜色字符串字段(`Category.color`、`Tag.color`)存储 CSS 变量可解析的值,默认森林绿系。
- 货币: 默认 `CNY`,在 `SubscriptionBill` 显式存储 `currency` 字段,实物资产没有显式货币字段(隐式 `CNY`)。

## 3.2 枚举

```prisma
enum AssetStatus { ACTIVE, RETIRED, SOLD, LOST }

enum BillingCycle {
  MONTHLY       // 每月
  QUARTERLY     // 每季度
  HALF_YEARLY   // 每半年
  YEARLY        // 每年
  ONE_TIME      // 一次性买断
  CUSTOM        // 自定义周期
}

enum ReminderType { SUBSCRIPTION_RENEWAL, WARRANTY_EXPIRY, MAINTENANCE, CUSTOM }
enum ReminderStatus { OPEN, DONE, IGNORED }
```

## 3.3 模型详解

### 3.3.1 `Asset`(核心模型 / God Model)

- **业务定位**: 实物资产 与 订阅服务 共用同一张表,通过 `isSubscription: Boolean` 区分。
- **公共字段**:
  - `assetCode` (`@unique`): 形如 `SS-2026-XXXXXXXX` 的资产编码。
  - `name`, `description?`, `status`, `price`, `purchaseDate?`
  - `purchaseChannel?`, `orderNumber?`, `serialNumber?`, `warrantyExpireDate?`
  - `coverImage?`, `notes?`
  - 状态相关日期: `soldDate?`, `soldPrice?`, `retiredDate?`, `lostDate?`
  - 目标(双向): `targetType?`, `targetValue?`, `targetUnit?`, `targetDailyCost?`(Decimal)
  - `deletedAt?`, `createdAt`, `updatedAt`
  - 外键: `categoryId?`, `locationId?`
- **订阅专属字段**(`isSubscription = true` 时使用):
  - `billingCycle?: BillingCycle`
  - `nextRenewalDate?`, `autoRenew: Boolean`
  - `subStatus?`: `trialing | active | paused | cancelled | expired | lifetime`
  - `paymentMethod?`, `serviceUrl?`, `manageUrl?`
  - `usageFrequency?`: `daily | weekly | monthly | rarely | unused`
  - `valueRating?`: 1~5 整数
  - `worthKeeping?`: `keep | observe | cancel`
- **关系**:
  - `category: Category?`(外键 `categoryId`)
  - `location: Location?`(外键 `locationId`)
  - `tags: AssetTag[]`(多对多经 `AssetTag` 中间表)
  - `maintenanceRecords: MaintenanceRecord[]`
  - `addOns: AddOn[]`
  - `attachments: Attachment[]`
  - `reminders: Reminder[]`
  - `subscriptionBills: SubscriptionBill[]`
- **索引**:
  - `@@index([deletedAt])`
  - `@@index([isSubscription, deletedAt])`
  - `@@index([status])`
  - `@@index([categoryId])`
  - `@@index([updatedAt])`

> 已知问题: 字段众多,见审查报告"拆分 Asset God Model"。

### 3.3.2 `Category`

- `name` `@unique`, `slug?` `@unique`, `icon?`, `color`(默认 `#1c3a13`), `description?`
- `sortOrder: Int`, `isEnabled: Boolean`, `isSystem: Boolean`
- 关系: `assets: Asset[]`
- 索引: `@@index([isEnabled, sortOrder])`
- 业务: 用于资产分类大盘(`/taxonomy`);删除前可一键迁移资产。

### 3.3.3 `Tag` / `AssetTag`

- `Tag`:
  - `name` `@unique`, `color`(默认 `#d3fa99`), `group?`, `description?`
  - `sortOrder`, `isSystem`
  - 关系: `assets: AssetTag[]`
  - 索引: `@@index([group, sortOrder])`
- `AssetTag`: 多对多中间表,`@@id([assetId, tagId])`,`onDelete: Cascade`,附加索引 `@@index([tagId])`。

### 3.3.4 `Location`

- 树形自引用:
  - `parentId?` → `Location`(`onDelete` 默认,采用显式 `parent: Location? @relation("LocationTree", fields: [parentId], references: [id])`)
  - `children: Location[]`(`@relation("LocationTree")`)
- `name`, `description?`, `icon?`, `color`(默认 `#6d8c89`), `sortOrder`, `isArchived`
- 关系: `assets: Asset[]`
- 索引: `@@index([parentId])`, `@@index([isArchived, sortOrder])`
- 业务: 在 `/locations` 管理;支持无限层级,列表筛选可"包含子位置"(`src/lib/locations.ts` 的 `descendantLocationIds`)。

### 3.3.5 `MaintenanceRecord`

- 维护记录:`assetId`, `date`, `type`(字符串), `cost`, `includeInCost: Boolean`, `provider?`, `description?`, `attachment?`
- 关系: `asset: Asset`(级联)
- 索引: `@@index([assetId, date])`
- 业务: 维护费用是否计入总投入成本由 `includeInCost` 控制。

### 3.3.6 `AddOn`

- 附加项(耗材/周边):`assetId`, `name`, `type?`, `amount`, `purchaseDate?`, `purchaseChannel?`, `orderNumber?`, `includeInCost`, `description?`, `attachment?`
- **兼容旧字段**: `included: Boolean`(默认 `true`),写入时与 `includeInCost` 同步(`src/lib/cost-utils.ts` 的 `syncAddOnIncludeFlags`)。
- 关系: `asset`(级联)
- 索引: `@@index([assetId, createdAt])`

### 3.3.7 `Attachment`

- 多媒体附件:`fileName`, `filePath`(相对路径), `fileType`, `fileSize`, `assetId`
- 关系: `asset`(级联)
- 索引: `@@index([assetId, createdAt])`
- 业务: 实际文件存于 `uploads/` 目录,通过 `/uploads/[...path]` 路由直读。

### 3.3.8 `Reminder`

- `title`, `type: ReminderType`, `date`, `status: ReminderStatus`(默认 `OPEN`), `assetId?`
- 关系: `asset?`(级联时 `onDelete: SetNull` —— 删除资产时不清掉提醒)
- 索引: `@@index([status, date])`, `@@index([assetId])`
- 业务:
  - 系统生成: `SUBSCRIPTION_RENEWAL`(由 `SubscriptionService` 自动维护),`WARRANTY_EXPIRY`(首页洞悉聚合产生)
  - 用户创建: `CUSTOM`
  - "已知悉"功能只对"系统生成且已逾期"的事项本地记录(`src/lib/dashboard-insight-dismissal.ts`)。

### 3.3.9 `SubscriptionBill`

- 订阅账单记录:`assetId`, `billDate`, `amount`, `currency`(默认 `CNY`)
- 周期: `periodStart?`, `periodEnd?`
- 状态: `status: String`(`upcoming | paid | failed | refunded | skipped`,默认 `paid`)
- `paymentMethod?`, `note?`
- 关系: `asset`(级联)
- 索引: `@@index([assetId, billDate])`, `@@index([assetId, status])`
- 业务:
  - 首次创建订阅时通过 `buildInitialSubscriptionBill` 自动生成首笔 `paid` 账单
  - 新增/更新账单后由 `resolveNextRenewalDateAfterBill` + `refreshRenewalDateFromPaidBillPeriods` 推算下次续费日期
  - 年化/折算月成本口径见 `src/lib/subscription-cost.ts` 与 `src/lib/subscription-service.ts` 的 `calculateMetrics`

## 3.4 关系图(简版)

```text
Category ──< Asset >── Location
                  │
                  ├──< MaintenanceRecord
                  ├──< AddOn
                  ├──< Attachment
                  ├──< Reminder
                  ├──< SubscriptionBill
                  └──> AssetTag >── Tag
```

## 3.5 资产成本口径(详见 `src/lib/cost-utils.ts`)

```text
总投入成本 = price
            + Σ(AddOn.amount    where includeInCost = true)
            + Σ(MaintenanceRecord.cost where includeInCost = true)

净成本(已卖出) = 总投入成本 − soldPrice  (仅当 status = SOLD)

当前持有金额   = price  (status ∈ {ACTIVE, RETIRED})
              = 0      (status ∈ {SOLD, LOST})

日均成本     = (净成本 / inclusiveDays(purchaseDate, endDateForStatus))
```

- `endDateForStatus` 依据 `status` 选 `soldDate` / `retiredDate` / `lostDate` / `new Date()`
- `inclusiveDays` 至少返回 1,避免除零

## 3.6 订阅成本口径(详见 `src/lib/subscription-cost.ts`)

```text
cycle ∈ {WEEKLY, MONTHLY, QUARTERLY, HALF_YEARLY, YEARLY}
  → annual = price × (52 / 12 / 4 / 2 / 1)
  → monthly = annual / 12

cycle = CUSTOM
  → cycleDays = positiveDaysBetween(purchaseDate, nextRenewalDate)
  → annual = price × 365 / cycleDays

cycle = ONE_TIME
  → annual = null, monthly = null

若存在最近一笔 paid 账单(periodStart/periodEnd 都有)
  → annual = bill.amount × 365 / bill.periodDays(覆盖上述)
  → monthly = annual / 12
```

- `subStatus = "lifetime"` 或 `cancelled` 或 `cycle = ONE_TIME` 不计入首页"年度订阅支出"与"今日洞悉"的订阅汇总。

## 3.7 迁移与种子

- `prisma/init-db.cjs` + `prisma/init-db.ts`: 手写 SQLite 初始化脚本(项目同时维护两份,保证 Node 启动前即可建表)。修改 Schema 时需要同步更新。
- `prisma/migrations/20260601190000_add_target_daily_cost/migration.sql`: 已有迁移示例。
- `prisma/seed.ts`: 由 `tsx` 执行的种子数据脚本,通过 `npm run db:seed` 调用。
