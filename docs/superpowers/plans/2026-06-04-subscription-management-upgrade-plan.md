# 订阅管理优化升级 实施方案 (Subscription Management Upgrade Plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 基于“存储兼容、业务分离、体验独立”的原则，对 SeeSum 的订阅管理系统进行全面升级，彻底分流订阅服务与实物资产的体验和后端逻辑。

**Architecture:** 
1. 数据库层面在 `Asset` 统一主表上新增订阅字段，并引入专属的 `SubscriptionBill` 账单流水表。
2. 逻辑层面新增 `SubscriptionService` 进行 DTO 封装、周期的月份加减和指标精度计算。
3. API 与 UI 层面分流出专属的 `/api/subscriptions` 接口路由、`SubscriptionDetailPage` 控制台页面、以及专用的 `SubscriptionForm`。

**Tech Stack:** Next.js (App Router), TypeScript, Prisma Client, SQLite (better-sqlite3), Tailwind CSS, Zod.

---

### Task 1: 数据库结构与初始化脚本更新

**Files:**
- Modify: `prisma/schema.prisma`
- Modify: `prisma/init-db.ts`
- Modify: `prisma/init-db.cjs`

- [ ] **Step 1: 修改 `prisma/schema.prisma` 模型定义**
  
  在 `prisma/schema.prisma` 的 `Asset` 模型中加入以下字段，并新增 `SubscriptionBill` 模型：
  
  ```prisma
  // Modify Asset model in prisma/schema.prisma
  model Asset {
    // ... 原有字段 ...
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
    updatedAt     DateTime  @default(now()) @updatedAt
  
    @@index([assetId, billDate])
    @@index([assetId, status])
  }
  ```

- [ ] **Step 2: 在 `prisma/init-db.ts` 中实现幂等性检查并创建新表**
  
  打开 `prisma/init-db.ts`，在首部定义 `columnExists` 和 `addColumnIfNotExists` 辅助函数，并将 `SubscriptionBill` 表创建与 `Asset` 字段扩展加入到数据库脚本中。
  
  ```typescript
  // Helper to check if a column exists in SQLite
  function columnExists(db: any, tableName: string, columnName: string): boolean {
    const columns = db.prepare(`PRAGMA table_info("${tableName}")`).all();
    return columns.some((col: any) => col.name === columnName);
  }
  
  function addColumnIfNotExists(db: any, tableName: string, columnName: string, definition: string) {
    if (!columnExists(db, tableName, columnName)) {
      db.exec(`ALTER TABLE "${tableName}" ADD COLUMN "${columnName}" ${definition}`);
    }
  }
  ```
  并在 `db.exec` 创建表的语句最后，加入 `SubscriptionBill` 表定义：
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
  并在最后的 `for (const sql of [...])` 循环后添加字段迁移函数调用：
  ```typescript
  addColumnIfNotExists(db, "Asset", "subStatus", "TEXT");
  addColumnIfNotExists(db, "Asset", "paymentMethod", "TEXT");
  addColumnIfNotExists(db, "Asset", "serviceUrl", "TEXT");
  addColumnIfNotExists(db, "Asset", "manageUrl", "TEXT");
  addColumnIfNotExists(db, "Asset", "usageFrequency", "TEXT");
  addColumnIfNotExists(db, "Asset", "valueRating", "INTEGER");
  addColumnIfNotExists(db, "Asset", "worthKeeping", "TEXT");
  ```

- [ ] **Step 3: 对 `prisma/init-db.cjs` 进行相同改造**
  
  使用 CJS 语法对 `prisma/init-db.cjs` 进行完全相同的修改以保持两端一致。

- [ ] **Step 4: 执行 DB 升级生成与本地数据库更新**
  
  在终端中执行以下命令以完成 Prisma 生成与数据库结构补丁推送。
  
  Run: `npm run db:generate`
  Expected: Prisma Client 生成成功，没有类型错误。
  
  Run: `npm run db:push`
  Expected: SQLite 初始化脚本与 Schema 自动推送到本地数据库，没有表结构冲突错误。

- [ ] **Step 5: 提交更改**
  
  ```bash
  git add prisma/schema.prisma prisma/init-db.ts prisma/init-db.cjs
  git commit -m "db: update schema and init scripts for subscription upgrade"
  ```

---

### Task 2: 实现订阅核心服务层 (SubscriptionService)

**Files:**
- Create: `src/lib/subscription-service.ts`

- [ ] **Step 1: 编写 `src/lib/subscription-service.ts` 数据类型与校验 Schema**
  
  定义 `SubscriptionStatus`、`UsageFrequency`、`WorthKeeping`、`SubscriptionBillStatus` 的 Zod schema，以及转换 DTO 和计算指标的业务逻辑：
  
  ```typescript
  import { PrismaClient, Asset, SubscriptionBill, Tag, AssetTag } from "@prisma/client";
  import { z } from "zod";
  import { prisma } from "./prisma";
  
  // Zod schemas
  export const subscriptionStatusSchema = z.enum(["trialing", "active", "paused", "cancelled", "expired", "lifetime"]);
  export const usageFrequencySchema = z.enum(["daily", "weekly", "monthly", "rarely", "unused"]);
  export const worthKeepingSchema = z.enum(["keep", "observe", "cancel"]);
  export const billStatusSchema = z.enum(["upcoming", "paid", "failed", "refunded", "skipped"]);
  
  export type SubscriptionStatus = z.infer<typeof subscriptionStatusSchema>;
  export type UsageFrequency = z.infer<typeof usageFrequencySchema>;
  export type WorthKeeping = z.infer<typeof worthKeepingSchema>;
  export type SubscriptionBillStatus = z.infer<typeof billStatusSchema>;
  
  // DTOs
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
    startDate?: string | null;
    nextRenewalDate?: string | null;
    autoRenew: boolean;
    provider?: string | null;
    paymentMethod?: string | null;
    serviceUrl?: string | null;
    manageUrl?: string | null;
    usageFrequency?: UsageFrequency | null;
    valueRating?: number | null;
    worthKeeping?: WorthKeeping | null;
    notes?: string | null;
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

- [ ] **Step 2: 编写日期与指标计算逻辑**
  
  在 `src/lib/subscription-service.ts` 中实现月份加减防漂移与核心指标计算函数：
  
  ```typescript
  export function addBillingCycle(date: Date, cycle: string): Date | null {
    const d = new Date(date);
    switch (cycle.toUpperCase()) {
      case "WEEKLY":
        d.setDate(d.getDate() + 7);
        return d;
      case "MONTHLY":
        d.setMonth(d.getMonth() + 1);
        return d;
      case "QUARTERLY":
        d.setMonth(d.getMonth() + 3);
        return d;
      case "HALF_YEARLY":
        d.setMonth(d.getMonth() + 6);
        return d;
      case "YEARLY":
        d.setFullYear(d.getFullYear() + 1);
        return d;
      default:
        return null;
    }
  }
  
  export function calculateMetrics(asset: any, bills: SubscriptionBill[]): SubscriptionDTO["metrics"] {
    const price = asset.price ?? 0;
    const cycle = asset.billingCycle ?? "MONTHLY";
    
    // 1. Annualized Cost
    let annualizedCost: number | null = null;
    if (cycle !== "ONE_TIME" && cycle !== "LIFETIME") {
      switch (cycle.toUpperCase()) {
        case "WEEKLY": annualizedCost = price * 52; break;
        case "MONTHLY": annualizedCost = price * 12; break;
        case "QUARTERLY": annualizedCost = price * 4; break;
        case "HALF_YEARLY": annualizedCost = price * 2; break;
        case "YEARLY": annualizedCost = price; break;
      }
    }
    
    // 2. Monthly Equivalent
    let monthlyEquivalent: number | null = null;
    if (cycle !== "ONE_TIME" && cycle !== "LIFETIME") {
      switch (cycle.toUpperCase()) {
        case "WEEKLY": monthlyEquivalent = (price * 52) / 12; break;
        case "MONTHLY": monthlyEquivalent = price; break;
        case "QUARTERLY": monthlyEquivalent = price / 3; break;
        case "HALF_YEARLY": monthlyEquivalent = price / 6; break;
        case "YEARLY": monthlyEquivalent = price / 12; break;
      }
    }
    
    // Round to 2 decimals safely
    if (annualizedCost !== null) annualizedCost = Math.round(annualizedCost * 100) / 100;
    if (monthlyEquivalent !== null) monthlyEquivalent = Math.round(monthlyEquivalent * 100) / 100;
    
    // 3. Total Spent (Excluding refunded bills)
    const totalSpent = bills
      .filter(b => b.status === "paid")
      .reduce((sum, b) => sum + (b.amount ?? 0), 0);
      
    // 4. Subscribed Days
    let subscribedDays: number | null = null;
    if (asset.purchaseDate) {
      const start = new Date(asset.purchaseDate);
      const end = new Date();
      const diff = end.getTime() - start.getTime();
      subscribedDays = Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));
    }
    
    // 5. Days until renewal
    let daysUntilRenewal: number | null = null;
    if (asset.nextRenewalDate && asset.subStatus !== "lifetime" && asset.subStatus !== "expired") {
      const today = new Date();
      today.setHours(0,0,0,0);
      const next = new Date(asset.nextRenewalDate);
      next.setHours(0,0,0,0);
      daysUntilRenewal = Math.ceil((next.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    }
    
    return {
      annualizedCost,
      monthlyEquivalent,
      totalSpent: Math.round(totalSpent * 100) / 100,
      subscribedDays,
      daysUntilRenewal
    };
  }
  ```

- [ ] **Step 3: 编写数据转换与 CRUD 方法**
  
  实现 `toSubscriptionDTO(asset)` 以及增删改的数据库底层封装。特别是在更新/创建账单时校验 `bill.assetId === subscriptionId`。
  
  ```typescript
  export function mapToDTO(asset: any): SubscriptionDTO {
    const bills = (asset.subscriptionBills ?? []).map((b: any) => ({
      id: b.id,
      billDate: b.billDate.toISOString(),
      amount: b.amount,
      currency: b.currency,
      periodStart: b.periodStart?.toISOString() ?? null,
      periodEnd: b.periodEnd?.toISOString() ?? null,
      status: b.status as SubscriptionBillStatus,
      paymentMethod: b.paymentMethod,
      note: b.note
    }));
  
    const statusVal = subscriptionStatusSchema.safeParse(asset.subStatus).success 
      ? (asset.subStatus as SubscriptionStatus) 
      : (asset.status === "ACTIVE" ? "active" : "expired");
  
    const freqVal = usageFrequencySchema.safeParse(asset.usageFrequency).success 
      ? (asset.usageFrequency as UsageFrequency) 
      : null;
      
    const worthVal = worthKeepingSchema.safeParse(asset.worthKeeping).success 
      ? (asset.worthKeeping as WorthKeeping) 
      : null;
  
    return {
      id: asset.id,
      assetCode: asset.assetCode,
      name: asset.name,
      description: asset.description,
      status: statusVal,
      price: asset.price,
      currency: asset.currency ?? "CNY",
      billingCycle: asset.billingCycle ?? "MONTHLY",
      startDate: asset.purchaseDate?.toISOString() ?? null,
      nextRenewalDate: asset.nextRenewalDate?.toISOString() ?? null,
      autoRenew: asset.autoRenew,
      provider: asset.purchaseChannel,
      paymentMethod: asset.paymentMethod,
      serviceUrl: asset.serviceUrl,
      manageUrl: asset.manageUrl,
      usageFrequency: freqVal,
      valueRating: asset.valueRating,
      worthKeeping: worthVal,
      notes: asset.notes,
      tags: (asset.tags ?? []).map((t: any) => ({
        id: t.tag.id,
        name: t.tag.name,
        color: t.tag.color
      })),
      bills,
      metrics: calculateMetrics(asset, asset.subscriptionBills ?? []),
      createdAt: asset.createdAt.toISOString(),
      updatedAt: asset.updatedAt.toISOString()
    };
  }
  
  export const SubscriptionService = {
    async getById(id: string): Promise<SubscriptionDTO | null> {
      const asset = await prisma.asset.findUnique({
        where: { id, isSubscription: true, deletedAt: null },
        include: {
          tags: { include: { tag: true } },
          subscriptionBills: { orderBy: { billDate: "desc" } }
        }
      });
      if (!asset) return null;
      return mapToDTO(asset);
    },
  
    async update(id: string, data: any): Promise<SubscriptionDTO> {
      // 过滤与映射为 Asset 字段后保存，自动关联 Reminder 的更新
      const updateData: any = {
        name: data.name,
        description: data.description,
        price: data.price,
        purchaseDate: data.startDate ? new Date(data.startDate) : null,
        nextRenewalDate: data.nextRenewalDate ? new Date(data.nextRenewalDate) : null,
        autoRenew: data.autoRenew,
        purchaseChannel: data.provider,
        paymentMethod: data.paymentMethod,
        serviceUrl: data.serviceUrl,
        manageUrl: data.manageUrl,
        subStatus: data.status,
        usageFrequency: data.usageFrequency,
        valueRating: data.valueRating,
        worthKeeping: data.worthKeeping,
        notes: data.notes,
      };
      
      const asset = await prisma.asset.update({
        where: { id },
        data: updateData,
        include: {
          tags: { include: { tag: true } },
          subscriptionBills: { orderBy: { billDate: "desc" } }
        }
      });
      return mapToDTO(asset);
    },
  
    async addBill(subscriptionId: string, bill: any): Promise<SubscriptionDTO> {
      await prisma.subscriptionBill.create({
        data: {
          assetId: subscriptionId,
          billDate: new Date(bill.billDate),
          amount: Number(bill.amount),
          currency: bill.currency ?? "CNY",
          periodStart: bill.periodStart ? new Date(bill.periodStart) : null,
          periodEnd: bill.periodEnd ? new Date(bill.periodEnd) : null,
          status: bill.status ?? "paid",
          paymentMethod: bill.paymentMethod,
          note: bill.note
        }
      });
  
      // 如果开启自动续费，则更新 nextRenewalDate
      const sub = await prisma.asset.findUnique({ where: { id: subscriptionId } });
      if (sub && sub.autoRenew && sub.nextRenewalDate) {
        const nextDate = addBillingCycle(sub.nextRenewalDate, sub.billingCycle ?? "MONTHLY");
        if (nextDate) {
          await prisma.asset.update({
            where: { id: subscriptionId },
            data: { nextRenewalDate: nextDate }
          });
        }
      }
  
      return (await this.getById(subscriptionId))!;
    },
    
    async updateBill(subscriptionId: string, billId: string, data: any): Promise<SubscriptionDTO> {
      // 严格检查资产归属
      const bill = await prisma.subscriptionBill.findFirst({
        where: { id: billId, assetId: subscriptionId }
      });
      if (!bill) throw new Error("Bill not found or does not belong to subscription");
      
      await prisma.subscriptionBill.update({
        where: { id: billId },
        data: {
          billDate: data.billDate ? new Date(data.billDate) : undefined,
          amount: data.amount !== undefined ? Number(data.amount) : undefined,
          periodStart: data.periodStart ? new Date(data.periodStart) : undefined,
          periodEnd: data.periodEnd ? new Date(data.periodEnd) : undefined,
          status: data.status,
          paymentMethod: data.paymentMethod,
          note: data.note
        }
      });
      return (await this.getById(subscriptionId))!;
    },
    
    async deleteBill(subscriptionId: string, billId: string): Promise<SubscriptionDTO> {
      const bill = await prisma.subscriptionBill.findFirst({
        where: { id: billId, assetId: subscriptionId }
      });
      if (!bill) throw new Error("Bill not found or does not belong to subscription");
      
      await prisma.subscriptionBill.delete({ where: { id: billId } });
      return (await this.getById(subscriptionId))!;
    }
  };
  ```

- [ ] **Step 4: 运行类型检查以确保服务层文件无语法错误**
  
  Run: `npx tsc --noEmit`
  Expected: TypeScript 编译无服务层相关的类型错误。

- [ ] **Step 5: 提交更改**
  
  ```bash
  git add src/lib/subscription-service.ts
  git commit -m "feat: implement SubscriptionService for mappings and metrics"
  ```

---

### Task 3: 独立订阅 API 路由开发

**Files:**
- Create: `src/app/api/subscriptions/[id]/route.ts`
- Create: `src/app/api/subscriptions/[id]/bills/route.ts`
- Create: `src/app/api/subscriptions/[id]/bills/[billId]/route.ts`

- [ ] **Step 1: 开发 `/api/subscriptions/[id]` 获取、修改与删除接口**
  
  创建 `src/app/api/subscriptions/[id]/route.ts`：
  
  ```typescript
  import { NextResponse } from "next/server";
  import { SubscriptionService } from "@/lib/subscription-service";
  import { prisma } from "@/lib/prisma";
  
  export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const sub = await SubscriptionService.getById(id);
    if (!sub) return NextResponse.json({ error: "Subscription not found" }, { status: 404 });
    return NextResponse.json(sub);
  }
  
  export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const body = await req.json();
    try {
      const sub = await SubscriptionService.update(id, body);
      return NextResponse.json(sub);
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : "Update failed" }, { status: 500 });
    }
  }
  
  export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    try {
      await prisma.asset.update({
        where: { id },
        data: { deletedAt: new Date() }
      });
      return NextResponse.json({ success: true });
    } catch (e) {
      return NextResponse.json({ error: "Delete failed" }, { status: 500 });
    }
  }
  ```

- [ ] **Step 2: 开发账单记录接口 `/api/subscriptions/[id]/bills`**
  
  创建 `src/app/api/subscriptions/[id]/bills/route.ts`：
  
  ```typescript
  import { NextResponse } from "next/server";
  import { SubscriptionService } from "@/lib/subscription-service";
  
  export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const body = await req.json();
    try {
      const sub = await SubscriptionService.addBill(id, body);
      return NextResponse.json(sub);
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : "Failed to add bill" }, { status: 500 });
    }
  }
  ```

- [ ] **Step 3: 开发账单修改删除接口 `/api/subscriptions/[id]/bills/[billId]`**
  
  创建 `src/app/api/subscriptions/[id]/bills/[billId]/route.ts`：
  
  ```typescript
  import { NextResponse } from "next/server";
  import { SubscriptionService } from "@/lib/subscription-service";
  
  export async function PUT(req: Request, { params }: { params: Promise<{ id: string; billId: string }> }) {
    const { id, billId } = await params;
    const body = await req.json();
    try {
      const sub = await SubscriptionService.updateBill(id, billId, body);
      return NextResponse.json(sub);
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : "Update failed" }, { status: 500 });
    }
  }
  
  export async function DELETE(req: Request, { params }: { params: Promise<{ id: string; billId: string }> }) {
    const { id, billId } = await params;
    try {
      const sub = await SubscriptionService.deleteBill(id, billId);
      return NextResponse.json(sub);
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : "Delete failed" }, { status: 500 });
    }
  }
  ```

- [ ] **Step 4: 运行类型检查以验证 API 文件定义**
  
  Run: `npx tsc --noEmit`
  Expected: 类型通过，无编译报错。

- [ ] **Step 5: 提交更改**
  
  ```bash
  git add src/app/api/subscriptions
  git commit -m "feat: add API endpoints for subscriptions and subscription bills"
  ```

---

### Task 4: 详情页路由分流与订阅详情页开发 (SubscriptionDetailPage)

**Files:**
- Modify: `src/app/assets/[id]/page.tsx`
- Create: `src/components/subscription-detail-page.tsx`

- [ ] **Step 1: 开发订阅详情页 Server/Client 混合 UI 组件**
  
  创建 `src/components/subscription-detail-page.tsx`：根据升级规范的 Hero 设计渲染下次续费提示卡、四张核心指标卡（含有周期、年折月），弱化评估模块（放至概览右侧侧栏），以及完整的“账单记录”流水和凭证备注页签。
  (将在具体任务实现时填充精美、响应式的 HSL 色调组件，引入 `DatePicker` 编辑扣费)。

- [ ] **Step 2: 在 `src/app/assets/[id]/page.tsx` 中做逻辑分流**
  
  修改详情页路由，加载 Asset 后若 `isSubscription` 为 `true`，则异步获取 DTO 并直接渲染 `SubscriptionDetailPage`，代码解耦。
  
  ```typescript
  // In src/app/assets/[id]/page.tsx
  const isSubscription = asset.isSubscription;
  if (isSubscription) {
    const subscriptionDto = await SubscriptionService.getById(id);
    if (!subscriptionDto) notFound();
    return <SubscriptionDetailPage subscription={subscriptionDto} meta={clientMeta} />;
  }
  // 否则继续原实物资产详情页逻辑 ...
  ```

- [ ] **Step 3: 运行类型检查与基本调试**
  
  Run: `npx tsc --noEmit`
  Expected: 无类型错误。

- [ ] **Step 4: 提交更改**
  
  ```bash
  git add src/app/assets/\[id\]/page.tsx src/components/subscription-detail-page.tsx
  git commit -m "feat: implement route branch and SubscriptionDetailPage component"
  ```

---

### Task 5: 独立订阅表单与扣费交互组件

**Files:**
- Modify: `src/components/subscription-form.tsx`
- Create: `src/components/subscription-bill-drawer.tsx`

- [ ] **Step 1: 重构 `src/components/subscription-form.tsx` 表单字段与首笔扣费交互**
  
  去除实物资产表单字段，用 `provider`、`paymentMethod` 替代旧映射。底部添加：若为新建且首发配置，添加勾选框 `[x] 将起始日期作为首笔扣费记录`。保存时若勾选，则同步调用账单 API 新增一条 paid 的记录。

- [ ] **Step 2: 编写 `SubscriptionBillDrawer` 快捷记录扣费面板**
  
  实现精美的快捷扣费记账面板，供头部“记录扣费”直接弹出并向 `/api/subscriptions/[id]/bills` 提交。

- [ ] **Step 3: 全项目打包与运行验证**
  
  Run: `npm run build`
  Expected: 生产构建完成，无构建和样式异常。

- [ ] **Step 4: 提交更改**
  
  ```bash
  git add src/components/subscription-form.tsx src/components/subscription-bill-drawer.tsx
  git commit -m "feat: complete custom SubscriptionForm and BillDrawer panel"
  ```
