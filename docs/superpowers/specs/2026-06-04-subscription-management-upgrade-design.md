# 订阅管理优化升级设计规范 (Subscription Management Upgrade Spec)

本文档定义了 SeeSum 订阅管理系统的全面升级设计方案，实现“存储兼容、业务分离、体验独立”的架构目标。

## 1. 背景与目标
当前 SeeSum 中的订阅服务与实物资产混用相同的详情页、表单和逻辑，导致大量无关概念（如序列号、保修、位置、维护记录）污染了订阅服务的管理体验。
本轮升级的核心目标是在不破坏数据库底层 `Asset` 统一存储的前提下，在产品体验和代码逻辑层进行彻底分流，重构出独立的订阅控制台。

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
  periodEnd     DateTime? // 账单周期结束时间
  status        String    @default("paid") // upcoming, paid, failed, refunded, skipped
  paymentMethod String?   // 付款方式
  note          String?   // 备注说明
  
  createdAt     DateTime  @default(now())
  updatedAt     DateTime  @updatedAt

  @@index([assetId, billDate])
}
```

### 2.2 本地数据库初始化补丁 (`prisma/init-db.ts` 与 `prisma/init-db.cjs`)
需要将以下 SQL 逻辑追加至 `init-db.ts` / `init-db.cjs`：
```sql
-- 1. 创建账单表 SubscriptionBill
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
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "SubscriptionBill_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- 2. 为账单表创建索引
CREATE INDEX IF NOT EXISTS "SubscriptionBill_assetId_billDate_idx" ON "SubscriptionBill"("assetId", "billDate");

-- 3. 安全地为 Asset 表追加订阅字段（如果不存在）
ALTER TABLE "Asset" ADD COLUMN "subStatus" TEXT;
ALTER TABLE "Asset" ADD COLUMN "paymentMethod" TEXT;
ALTER TABLE "Asset" ADD COLUMN "usageFrequency" TEXT;
ALTER TABLE "Asset" ADD COLUMN "valueRating" INTEGER;
ALTER TABLE "Asset" ADD COLUMN "worthKeeping" TEXT;
```

---

## 3. 服务隔离层 (`SubscriptionService`)
在 `src/lib/subscription-service.ts` 中封装所有订阅相关的底层数据操作，向上输出统一 of `Subscription` 数据结构，为前端解耦。

### 3.1 核心数据结构 (TypeScript)
```typescript
export type SubscriptionStatus = "trialing" | "active" | "paused" | "cancelled" | "expired" | "lifetime";
export type UsageFrequency = "daily" | "weekly" | "monthly" | "rarely" | "unused";
export type WorthKeeping = "keep" | "observe" | "cancel";

export type SubscriptionBillDTO = {
  id: string;
  billDate: string;
  amount: number;
  currency: string;
  periodStart?: string | null;
  periodEnd?: string | null;
  status: "upcoming" | "paid" | "failed" | "refunded" | "skipped";
  paymentMethod?: string | null;
  note?: string | null;
};

export type SubscriptionDTO = {
  id: string;
  assetCode: string;
  name: string;
  description?: string | null;
  status: SubscriptionStatus;
  price: number;
  currency: string;
  billingCycle: string;
  nextRenewalDate?: string | null;
  autoRenew: boolean;
  purchaseDate?: string | null; // 起始日期
  purchaseChannel?: string | null; // 服务商
  paymentMethod?: string | null; // 独立付款方式
  usageFrequency?: UsageFrequency | null;
  valueRating?: number | null;
  worthKeeping?: WorthKeeping | null;
  notes?: string | null; // 备注
  tags: { id: string; name: string; color: string }[];
  bills: SubscriptionBillDTO[];
  createdAt: string;
  updatedAt: string;
};
```

### 3.2 逻辑功能与计算算法
1. **指标计算**：
   * **年化成本 (Annualized Cost)**：
     * 月付: Price * 12
     * 季付: Price * 4
     * 半年付: Price * 2
     * 年付: Price
     * 买断 (`ONE_TIME`) 或 永久 (`LIFETIME`): 显示为买断，不计算年化
   * **折算月费 (Monthly Equivalent)**：年付时折算为 `/ 月`。
   * **累计支出 (Total Spent)**：统计该订阅下所有已扣费 (`status = 'paid'`) 的账单金额之和，扣除退款的金额。
2. **下次续费日期自动推算 (Option A)**：
   * 自动续费开启时，记录新扣费后，将当前的 `nextRenewalDate` 向后平移一个周期：
     * `MONTHLY` -> +1 月
     * `QUARTERLY` -> +3 月
     * `HALF_YEARLY` -> +6 月
     * `YEARLY` -> +1 年
     * `WEEKLY` -> +7 天
3. **续费提醒同步**：
   * 更新 `nextRenewalDate` 时，同步将关联 of `Reminder`（类型为 `SUBSCRIPTION_RENEWAL`）的执行日期往前计算 `N` 天并保存。

---

## 4. 专属 API 接口设计
为了防范传统接口干扰，新增订阅专属 API：

* **`GET /api/subscriptions/[id]`**：获取单个订阅。
* **`PUT /api/subscriptions/[id]`**：修改订阅（包含常规属性与价值评估属性）。
* **`POST /api/subscriptions/[id]/bills`**：记录扣费（创建账单，并自动推算下一次续费日期和更新提醒）。
* **`PUT /api/subscriptions/[id]/bills/[billId]`**：编辑单笔账单状态。
* **`DELETE /api/subscriptions/[id]/bills/[billId]`**：删除单笔账单。

---

## 5. 前端体验与页面重构 (UI/UX)

### 5.1 详情页路由分流 (`src/app/assets/[id]/page.tsx`)
在 Server Component 中，加载数据后判断 `asset.isSubscription`：
* 如果为 `true`：渲染新创建的 `<SubscriptionDetailPage asset={...} />` 组件。
* 如果为 `false`：渲染原有的实物资产详情布局。

### 5.2 订阅控制台布局
独立开发的 `SubscriptionDetailPage` 包含以下模块：

1. **Header (Hero 区)**：
   * 包含返回按钮、图标、服务名称、计费周期和状态 Badge。
   * 突出显示续费提示卡：“**下次续费：2026/06/08 · 剩余 4 天**（预计扣费 ¥120，付款方式：Apple Pay）”。
   * 操作按钮：`[记录扣费]` `[编辑订阅]` `[管理提醒]` `[更多]`（更多下拉菜单包含标记已取消、暂停订阅、删除订阅记录等）。
2. **指标区域 (4 张卡片)**：
   * 周期费用（含年折月提示）、年化成本、累计支出、已订阅天数。
3. **页签区域 (Tabs)**：
   * **「概览」**：
     * 左侧：展示“续费计划”大卡片（下次续费日期、金额、是否自动续费、提醒设置）。
     * 右侧侧栏：
       * 展示“付款信息”（独立付款方式字段）。
       * 弱化版“使用价值评估”卡片（以较小、轻量的小卡片形式渲染使用频率、星级和续费建议，去除了原设计的专门 Tab 以防主客易位）。
       * 标签云。
   * **「账单记录」**：
     * 显示完整的扣费流水，支持添加、修改、退款及删除操作。
   * **「凭证与备注」**：
     * 附件截图列表与自由备注。

### 5.3 独立表单与 Drawer 弹窗
1. **编辑表单 (`SubscriptionForm`)**：
   * 去除“位置”、“保修”、“序列号”等所有实物选项。
   * 新增/修改：订阅状态（trialing, active 等）、周期价格、独立付款方式。
   * **弱化价值评估输入**：合并在表单底部或侧边栏，作为折叠/次要表单项录入。
2. **记录扣费弹窗**：
   * 单独提供记录扣费 Drawer 弹窗，录入扣费日期、周期起止、付款方式、发票凭证，极速提交。
