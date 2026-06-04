# 订阅管理优化升级设计规范 (Subscription Management Upgrade Spec)

本文档定义了 SeeSum 订阅管理系统的全面升级设计方案，实现“存储兼容、业务分离、体验独立”的架构目标。

## 1. 背景与目标
当前 SeeSum 中的订阅服务与实物资产混用相同的详情页、表单和逻辑，导致大量无关概念（如序列号、保修、位置、维护记录）污染了订阅服务的管理体验。
本轮升级的核心目标是在不破坏数据库底层 `Asset` 统一存储的前提下，在产品体验和代码逻辑层进行彻底分流，重构出独立的订阅控制台。

---

## 2. 数据库设计变更
底层继续复用 `Asset` 表，通过 `isSubscription` 进行区分。新增订阅特有字段（Nullable）及 `SubscriptionBill` 账单记录表。

### 2.1 Prisma Schema (`prisma/schema.prisma`)
```prisma
model Asset {
  // ... 已有字段保持不变 ...
  isSubscription     Boolean             @default(false)
  billingCycle       BillingCycle?
  nextRenewalDate    DateTime?
  autoRenew          Boolean             @default(false)
  
  // ================= 新增订阅特有字段 =================
  subStatus          String?             // trialing, active, paused, cancelled, expired, lifetime
  paymentMethod      String?             // 付款方式
  serviceUrl         String?             // 官网/服务入口 URL
  manageUrl          String?             // 管理订阅链接 URL
  usageFrequency     String?             // daily, weekly, monthly, rarely, unused
  valueRating        Int?                // 1 到 5 星
  worthKeeping       String?             // keep, observe, cancel
  
  // ================= 新增关系关联 =================
  subscriptionBills  SubscriptionBill[]  // 订阅账单记录
  // ===============================================
  
  // ... 已有关系和索引 ...
}

model SubscriptionBill {
  id            String    @id @default(cuid())
  assetId       String
  asset         Asset     @relation(fields: [assetId], references: [id], onDelete: Cascade)
  
  billDate      DateTime  // 扣费日期
  amount        Float     @default(0) // 扣费金额
  currency      String    @default("CNY") // 货币
  periodStart   DateTime? // 账单周期开始时间
  periodEnd   DateTime? // 账单周期结束时间
  status        String    @default("paid") // upcoming, paid, failed, refunded, skipped
  paymentMethod String?   // 付款方式
  note          String?   // 备注说明
  
  createdAt     DateTime  @default(now())
  updatedAt     DateTime  @default(now()) @updatedAt

  @@index([assetId, billDate])
  @@index([assetId, status])
}
```

### 2.2 本地数据库初始化补丁与幂等性检查 (`prisma/init-db.ts` 与 `prisma/init-db.cjs`)
为保证脚本在多次运行时不因 `ALTER TABLE` 报错，必须在执行补丁前进行字段存在性检查。

**1. 创建账单表 SQL：**
```sql
CREATE TABLE IF NOT EXISTS "SubscriptionBill" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "assetId" TEXT NOT NULL,
  "billDate" DATETIME NOT NULL,
  "amount" REAL NOT NULL DEFAULT 0,
  "currency" TEXT NOT NULL DEFAULT 'CNY',
  "periodStart" DATETIME,
  "periodEnd" DATETIME,
  "status" TEXT NOT NULL DEFAULT 'paid',
  "paymentMethod" TEXT,
  "note" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SubscriptionBill_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "SubscriptionBill_assetId_billDate_idx" ON "SubscriptionBill"("assetId", "billDate");
CREATE INDEX IF NOT EXISTS "SubscriptionBill_assetId_status_idx" ON "SubscriptionBill"("assetId", "status");
```

**2. 在初始化脚本中添加字段检查 Helper（以 ts 为例）：**
```typescript
function columnExists(db: any, tableName: string, columnName: string): boolean {
  const columns = db.prepare(`PRAGMA table_info("${tableName}")`).all();
  return columns.some((col: any) => col.name === columnName);
}

function addColumnIfNotExists(db: any, tableName: string, columnName: string, definition: string) {
  if (!columnExists(db, tableName, columnName)) {
    db.exec(`ALTER TABLE "${tableName}" ADD COLUMN "${columnName}" ${definition}`);
  }
}

// 在初始化末尾安全执行
addColumnIfNotExists(db, "Asset", "subStatus", "TEXT");
addColumnIfNotExists(db, "Asset", "paymentMethod", "TEXT");
addColumnIfNotExists(db, "Asset", "serviceUrl", "TEXT");
addColumnIfNotExists(db, "Asset", "manageUrl", "TEXT");
addColumnIfNotExists(db, "Asset", "usageFrequency", "TEXT");
addColumnIfNotExists(db, "Asset", "valueRating", "INTEGER");
addColumnIfNotExists(db, "Asset", "worthKeeping", "TEXT");
```

---

## 3. 服务隔离层 (`SubscriptionService`)
在 `src/lib/subscription-service.ts` 中封装所有订阅相关的底层数据操作，向上输出解耦的 DTO 结构，避免资产语义泄漏。

### 3.1 核心数据结构与校验范围
```typescript
import { z } from "zod";

export const subscriptionStatusSchema = z.enum(["trialing", "active", "paused", "cancelled", "expired", "lifetime"]);
export type SubscriptionStatus = z.infer<typeof subscriptionStatusSchema>;

export const usageFrequencySchema = z.enum(["daily", "weekly", "monthly", "rarely", "unused"]);
export type UsageFrequency = z.infer<typeof usageFrequencySchema>;

export const worthKeepingSchema = z.enum(["keep", "observe", "cancel"]);
export type WorthKeeping = z.infer<typeof worthKeepingSchema>;

export const billStatusSchema = z.enum(["upcoming", "paid", "failed", "refunded", "skipped"]);
export type SubscriptionBillStatus = z.infer<typeof billStatusSchema>;

export type SubscriptionBillDTO = {
  id: string;
  billDate: string;
  amount: number;
  currency: string;
  periodStart?: string | null;
  periodEnd?: string | null;
  status: SubscriptionBillStatus;
  paymentMethod?: string | null;
  note?: string | null;
};

export type SubscriptionDTO = {
  id: string;
  assetCode?: string | null;
  name: string;
  description?: string | null;
  status: SubscriptionStatus;
  price: number;
  currency: string;
  billingCycle: string;
  startDate?: string | null; // 底层映射为 purchaseDate
  nextRenewalDate?: string | null; // 底层映射为 nextRenewalDate
  autoRenew: boolean;
  provider?: string | null; // 底层映射为 purchaseChannel
  paymentMethod?: string | null; // 底层映射为 paymentMethod
  serviceUrl?: string | null;
  manageUrl?: string | null;
  usageFrequency?: UsageFrequency | null;
  valueRating?: number | null;
  worthKeeping?: WorthKeeping | null;
  notes?: string | null; // 备注
  tags: { id: string; name: string; color: string }[];
  bills: SubscriptionBillDTO[];
  metrics: {
    annualizedCost: number | null;
    monthlyEquivalent: number | null;
    totalSpent: number;
    subscribedDays: number | null;
    daysUntilRenewal: number | null;
  };
  createdAt: string;
  updatedAt: string;
};
```

### 3.2 逻辑功能与计算算法
1. **指标计算 (`calculateSubscriptionMetrics`)**：
   * **年化成本 (Annualized Cost)**：
     * `MONTHLY`: Price * 12
     * `QUARTERLY`: Price * 4
     * `HALF_YEARLY`: Price * 2
     * `YEARLY`: Price
     * `WEEKLY`: Price * 52
     * `ONE_TIME` / `LIFETIME`: 不计算年化成本，返回 null。
   * **折算月费 (Monthly Equivalent)**：
     * `YEARLY`: Price / 12
     * `QUARTERLY`: Price / 3
     * `HALF_YEARLY`: Price / 6
     * 其他周期根据价格格式化直接返回或返回 null。
     * 无论如何，金额展示统一经 money 格式化，避免浮点数精度直接暴露在 UI。
   * **累计支出 (Total Spent)**：
     * 累加所有状态为 `paid` 的账单金额。
     * `refunded` 账单退款属于简单退款模式（A 方式）：退款时直接将原账单状态变更为 `refunded`，计算累计支出时直接过滤剔除该笔账单金额（不予计入）。
   * **已订阅天数 (Subscribed Days)**：
     * 从起始日期 (`purchaseDate`) 至今的天数。如果是未来日期，则返回 0 或已使用天数。
2. **下次续费日期自动推算与月份加法防漂移**：
   * 记录新扣费时，推算算法为：
     * 如果 `bill.periodEnd` 显式存在，则 `nextRenewalDate = periodEnd`。
     * 如果当前 `nextRenewalDate` 为空，以 `billDate` 为基准。
     * 否则，以当前的 `nextRenewalDate` 为基准向后累加一个计费周期。
   * 为防月份月底漂移（例如 1月31日 + 1个月 变成 2月28日，再次相加漂移至 3月28日），系统提供统一的计算函数 `addBillingCycle(date, cycle)`，在此版本做基础防抖，长期可加 Anchor Day 处理。
3. **续费提醒同步**：
   * 更新 `nextRenewalDate` 时，同步检查并更新关联的 `Reminder`（类型为 `SUBSCRIPTION_RENEWAL`）的执行日期。

---

## 4. 专属 API 接口设计
为防止干扰，设计订阅专属路由。涉及账单更新删除时，后端必须严格校验 `bill.assetId === subscription.id`：

* **`GET /api/subscriptions/[id]`**：获取单个订阅及账单。
* **`PUT /api/subscriptions/[id]`**：修改订阅核心配置与价值评估。
* **`POST /api/subscriptions/[id]/bills`**：记录扣费。保存账单后，自动推算下次续费日期及刷新提醒。
* **`PUT /api/subscriptions/[id]/bills/[billId]`**：修改账单。必须校验账单的所有者 `assetId` 匹配。
* **`DELETE /api/subscriptions/[id]/bills/[billId]`**：删除账单。必须校验所有者匹配。
* **`DELETE /api/subscriptions/[id]`**：从 SeeSum 中物理删除订阅记录，包含二次危险确认提示。

---

## 5. 前端体验与页面重构 (UI/UX)

### 5.1 详情页路由分流 (`src/app/assets/[id]/page.tsx`)
Server Component 在获取资产后：
* 若 `asset.isSubscription === true`，分流渲染 `<SubscriptionDetailPage asset={dto} />`。
* 否则，渲染原有的实物资产详情布局。

### 5.2 订阅控制台布局
1. **Header (Hero 区)**：
   * 包含返回按钮、服务图标、服务名称、计费周期和状态 Badge。
   * 突出显示续费提示卡：“**下次续费：2026/06/08 · 剩余 4 天**（预计扣费 ¥120，付款方式：Apple Pay）”。
   * 操作按钮：`[记录扣费]` `[编辑订阅]` `[管理提醒]` `[更多]`（含标记已取消、暂停订阅、删除订阅记录等动作）。
2. **指标区域 (4 张卡片)**：
   * 周期费用（含年折月提示）、年化成本、累计支出、已订阅天数。
3. **页签区域 (Tabs)**：
   * **「概览」**：
     * 左侧：展示“续费计划”大卡片（下次续费日期、金额、是否自动续费、提醒设置）。
     * 右侧侧栏：
       * 展示“付款信息”（独立付款方式）。
       * 弱化版“使用价值评估”卡片（以轻量侧栏卡形式呈现使用频率、星级和续费建议，不单独设 Tab，保持信息聚焦）。
       * 标签云。
   * **「账单记录」**：
     * 显示完整的扣费流水，支持添加、修改、退款及删除操作。
   * **「凭证与备注」**：
     * 附件截图列表与自由备注。

### 5.3 独立表单与首笔账单创建逻辑
1. **编辑表单 (`SubscriptionForm`)**：
   * 彻底剥离位置、序列号等实物项，以 startDate、provider、paymentMethod 录入。
   * 新增/修改：订阅状态（trialing, active 等）、周期价格。
   * 提供“记录首笔扣费”选项：若 `startDate <= today` 且 `price > 0`，表单默认勾选 `[x] 将起始日期作为首笔扣费记录`。勾选保存后将自动创建首笔 `paid` 状态的账单记录。
