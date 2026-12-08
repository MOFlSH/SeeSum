# 01. 项目总览与架构

## 1.1 产品定位

SeeSum 是一款桌面优先的个人实物全周期资产管理与订阅服务追踪 Web 应用,核心理念是帮助用户算清"每一件物品和服务的真实持有成本",通过日均成本、生命周期、目标管理等指标,引导理性消费与断舍离。

设计审美上坚持"克制、自然、桌面优先":

- 浅暖灰背景 (`--snow` 系) + 白色悬浮卡片
- 低饱和度森林绿 (`--forest`) 作为主色
- 极细边框 (`1px solid var(--line)`) + 弱阴影
- 大圆角但不过度
- 避免高饱和渐变、玻璃拟态、厚阴影与"后台报表式"传统 UI

## 1.2 核心特性

详见根目录 `README.md` 与 `PRODUCT.md`,按模块归纳:

- **实物资产全周期追踪**: 名称、状态、购买渠道、订单号、序列号、保修期限、存放位置、目标(金额/天数)、买卖/退役/丢失日期。
- **软件订阅服务**: 与资产共用 `Asset` 表,通过 `isSubscription = true` 区分;支持自定义账单周期、自动续费、下次续费日期、首笔账单自动生成。
- **增值维护与附加项**: `MaintenanceRecord` + `AddOn`,各自 `includeInCost` 开关独立控制是否计入总投入。
- **资产生命周期时间线** (`/timeline`): 购入/卖出/退役/丢失事件聚合。
- **树状层级位置空间** (`/locations`): 无限层级,支持"包含子位置"深度筛选。
- **分类与标签大盘** (`/taxonomy`): 分类启用/禁用、迁移资产;标签多维度分组、合并。
- **自定义下拉**: 替代原生 `<select>`,统一 SeeSum 美学,支持树形空格排版、防遮挡。
- **价格四舍五入取整**: 同构 Cookie `seesum_currency_rounding`,支持 RSC 与客户端水合。
- **日均成本对数剖析**: 自适应等距对数坐标轴,真实流畅渲染摊薄曲线;含目标金额参考线。
- **目标双向设定**: 目标持有成本(元/天) 或 目标使用寿命(年/月/天),支持单位自适应。
- **资产排序/分组**: 按购买日期、添加时间、价格、日均成本、分类分组。
- **安全回收站** (`/trash`): 软删除 + 一键还原 + 彻底清空。
- **多媒体附件**: 发票/照片/说明书卡片化预览与直链查看(`/uploads/[...path]` 直读)。
- **本地优先**: 全部数据驻留本地 SQLite,支持导出与 Docker 部署。

## 1.3 整体架构

```text
┌────────────────────────────────────────────────────────────────────┐
│                       Browser (Desktop)                            │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐            │
│  │  Sidebar │  │  Pages   │  │  Drawers │  │ Charts   │  RemixIcon │
│  └─────┬────┘  └────┬─────┘  └────┬─────┘  └────┬─────┘            │
│        └────────────┴─────────────┴──────────────┘                  │
│              Next.js Client (RSC + 'use client' components)        │
└──────────────────────┬─────────────────────────────────────────────┘
                       │ HTTP (fetch + AbortController)
┌──────────────────────┴─────────────────────────────────────────────┐
│                Next.js 15 (App Router) — RSC                       │
│  src/app/                                                          │
│  ├─ layout.tsx  ── AppShell, 主题预注入脚本                         │
│  ├─ page.tsx    ── /  资产总览 (服务端渲染 + getDashboard)          │
│  ├─ assets/, subscriptions/, timeline/, insights/,                 │
│  │  locations/, taxonomy/, reminders/, trash/, settings/           │
│  └─ api/        ── REST endpoints (route.ts)                       │
└──────────────────────┬─────────────────────────────────────────────┘
                       │ Prisma 7
┌──────────────────────┴─────────────────────────────────────────────┐
│            Service / Domain Layer  (src/lib/*)                     │
│  · metrics.ts        聚合仪表盘                                      │
│  · subscription-service.ts  订阅 DTO + 事务写                       │
│  · cost-utils.ts     总投入/净成本工具                              │
│  · subscription-cost.ts  周期换算                                   │
│  · daily-cost-analysis.ts  对数趋势分析                             │
│  · locations.ts      位置树                                         │
│  · reminder-center.ts 系统+手动提醒聚合                             │
│  · date.ts / format.ts / asset-sort.ts / serialize.ts / ...        │
└──────────────────────┬─────────────────────────────────────────────┘
                       │ @prisma/adapter-better-sqlite3
┌──────────────────────┴─────────────────────────────────────────────┐
│                SQLite  (data/seesum.db)                            │
│  Models: Asset, Category, Tag, AssetTag, Location,                  │
│          MaintenanceRecord, AddOn, Attachment,                      │
│          Reminder, SubscriptionBill                                 │
└────────────────────────────────────────────────────────────────────┘

        ┌──────────────────────────┐
        │  uploads/  本地文件系统    │  (附件、用户上传图片)
        └──────────────────────────┘
```

## 1.4 渲染策略

- **服务端组件(RSC)优先**: 列表页(`/assets`, `/subscriptions`)、总览页(`/`)都通过 RSC 直接调用 `src/lib/*` 服务层函数获取数据,首屏直出。
- **客户端组件负责交互**: Drawer、CustomSelect、ContextMenu、上传、筛选防抖等放在 `src/components/*` 的 `"use client"` 文件中。
- **数据变更后**: 由客户端调用 API → 服务端事务写入 → 完成后 `router.refresh()` 触发 RSC 重渲染。

## 1.5 主题/暗色模式

- 入口: `src/app/layout.tsx` 中通过内联 `<script>` 在水合前从 `localStorage` 读取 `seesum-theme` / `seesum-mode`,并设置到 `<html data-theme data-mode>`。
- 切换: `src/components/theme-switcher.tsx` 暴露 `data-theme-choice` / `data-mode-choice` 按钮,事件委托到 document。
- CSS: 主题色通过 CSS 自定义属性集中定义在 `src/app/globals.css` 与 `src/styles/foundation.css`,暗色模式走 `data-mode="dark"` 选择器。

## 1.6 关键设计模式

- **God Model `Asset`**: 实物资产与订阅共用同一张表,通过 `isSubscription` 区分。这是经过权衡的设计,带来了字段膨胀问题,见 `docs/SeeSum 项目全面审查报告 v2.md` 中"拆分 Asset God Model"的待办。
- **Service 层 + Zod 校验**: 订阅相关写操作集中在 `SubscriptionService` 中,使用 Zod schema 校验,所有变更走 `prisma.$transaction`。
- **统一日期工具**: 所有天数/周期计算统一通过 `src/lib/date.ts` (`daysBetween` / `positiveDaysBetween` / `heldDays` / `inclusiveDays`)。
- **请求取消**: 列表筛选使用 `AbortController` + `src/lib/request-abort.ts` 的 `isAbortError` 区分正常取消与错误。
- **Right-click + 长按菜单**: `src/lib/use-context-menu.ts` 提供统一 `useContextMenu()`。
- **CSS 变量驱动主题**: 任何颜色都不写死 hex,统一用 `var(--forest)` / `var(--surface)` / `var(--status-*)` 等语义变量。
- **软删除**: 全部走 `deletedAt`,不物理删除;回收站支持恢复。

## 1.7 关键运行流程示意

### 1.7.1 启动到首屏

```text
用户执行 npm run dev:open
  └─ scripts/start-server.cjs
       ├─ 检查 node_modules/next,缺失则 npm install
       ├─ 检查 data/seesum.db,缺失则 npm run db:push (prisma/init-db.cjs)
       └─ spawn next dev --hostname 127.0.0.1 --port 9668
            └─ Next.js 读取 prisma/schema.prisma → 生成 client
                 └─ 浏览器访问 http://127.0.0.1:9668
                      └─ src/app/layout.tsx 注入主题脚本
                           └─ AppShell 渲染 Sidebar
                                └─ /  路由 page.tsx 调 getDashboard()
                                     └─ 输出 RSC HTML
```

### 1.7.2 新增资产

```text
用户在 /assets 打开 AssetDrawer
  └─ 提交表单 → POST /api/assets
       └─ route.ts POST: Zod 校验省略,但手写解析 → prisma.asset.create
            └─ 返回完整 Asset DTO
                 └─ 客户端 router.refresh() 重新 RSC
                      └─ /assets 服务端重新拉取列表
```

### 1.7.3 订阅自动续费重算

```text
用户在订阅详情页新增账单 → POST /api/subscriptions/[id]/bills
  └─ SubscriptionService.addBill() 事务:
       ├─ 创建 SubscriptionBill
       ├─ resolveNextRenewalDateAfterBill() 推算下一次续费日期
       ├─ tx.asset.update 更新 nextRenewalDate / price
       └─ syncReminderDate() 同步 SUBSCRIPTION_RENEWAL 提醒
  └─ 返回最新 DTO,客户端刷新页面
```

## 1.8 后续待办(摘录自审查报告 v2)

- 拆分 `Asset` God Model
- 合并/删除空工具文件
- 彻底拆分 `getDashboard()`
- 继续拆分 `subscription-detail-page.tsx` 的渲染区块
- 将所有资产 PATCH action 迁移到 Service 层
- 补全组件级测试
