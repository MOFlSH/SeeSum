# 04. 模块组织与目录结构

## 4.1 顶层目录

```text
SeeSum/
├── prisma/                  Prisma Schema + SQLite 初始化 + 种子
├── public/                  静态资源(字体等)
├── scripts/                 启动脚本
├── src/
│   ├── app/                 Next.js App Router
│   ├── components/          客户端组件
│   ├── lib/                 业务/工具纯函数 + 服务层
│   └── styles/              组件级 CSS
├── tests/                   单元测试
├── uploads/                 用户附件目录
├── docs/                    项目文档(含本 wiki)
├── Dockerfile
├── docker-compose.yml
├── next.config.ts
├── prisma.config.ts
├── package.json
├── tsconfig.json
└── start-seesum.cmd / .ps1 / .sh / .vbs   跨平台启动脚本
```

## 4.2 `src/app` — Next.js App Router

按路由分组,每个目录代表一个路由段:

```text
src/app/
├── layout.tsx               根布局(主题注入脚本 + AppShell)
├── globals.css              全局 CSS 入口
├── loading.tsx              全局加载占位
├── page.tsx                 /  资产总览
│
├── assets/
│   ├── page.tsx             /assets  资产管理主界面
│   ├── loading.tsx
│   └── [id]/
│       ├── page.tsx         /assets/[id]  资产详情
│       └── loading.tsx
│
├── subscriptions/
│   ├── page.tsx             /subscriptions  订阅服务主界面
│   └── loading.tsx
│
├── timeline/
│   └── page.tsx             /timeline  资产生命周期时间线
│
├── insights/
│   ├── page.tsx             /insights  趋势分析
│   └── loading.tsx
│
├── locations/page.tsx       /locations   位置管理
├── taxonomy/page.tsx        /taxonomy    分类与标签
├── reminders/page.tsx       /reminders   提醒中心
├── trash/page.tsx           /trash       回收站
├── settings/page.tsx        /settings    设置
│
├── uploads/[...path]/route.ts   附件直读路由
│
└── api/                     REST API
    ├── assets/
    │   ├── route.ts                 GET 列表 / POST 新建
    │   └── [id]/
    │       ├── route.ts             GET / PUT / PATCH(action) / DELETE
    │       ├── maintenance/         POST 列表 / [recordId] DELETE
    │       ├── addons/              POST 列表 / [addonId] DELETE
    │       └── attachments/[id]/    DELETE
    ├── subscriptions/
    │   └── [id]/
    │       ├── route.ts             GET / PUT / DELETE
    │       └── bills/
    │           ├── route.ts         POST
    │           └── [billId]/route.ts PATCH / DELETE
    ├── reminders/[id]/route.ts      PATCH / DELETE
    ├── trash/
    │   ├── route.ts                 GET 列表
    │   ├── [id]/route.ts            PATCH(restore / purge)
    │   └── restore/route.ts         批量恢复
    ├── dashboard/route.ts           仪表盘聚合
    ├── locations/route.ts           位置 CRUD
    ├── meta/route.ts                分类/标签元数据
    ├── taxonomy/route.ts            分类/标签大盘
    ├── export/route.ts              数据导出
    └── upload/route.ts              通用上传
```

### 4.2.1 路由设计要点

- 列表页 `page.tsx` 通常只 `import` 一个 `*Manager` 组件,业务由组件内客户端逻辑完成。
- API 路由遵循 REST 风格,带 `[id]` 走 `Promise<{id: string}>` 异步 params(Next 15 规范)。
- 附件使用通用 `uploads/[...path]/route.ts` 兜底,避免为每个文件类型写路由。

## 4.3 `src/components` — 客户端组件

按功能分文件,全部为 React 组件(部分 RSC,部分 `"use client"`)。

```text
src/components/
├── app-shell.tsx                       侧边栏 + 主区域
├── asset-cover.tsx                     资产封面图(有/无图回退)
├── asset-detail-actions.tsx            资产详情页操作按钮(状态、删除等)
├── asset-drawer.tsx                    资产新增/编辑抽屉
├── asset-form.tsx                      资产表单(可被 drawer 复用)
├── asset-manager.tsx                   /assets 主列表/筛选/排序
├── asset-record-drawer.tsx             维护记录/附加项录入抽屉
├── attachment-delete-button.tsx        附件删除按钮
├── charts.tsx                          通用图表(CategoryPie, Tooltip 等)
├── currency-settings.tsx               货币/取整设置
├── custom-select.tsx                   替代原生 <select> 的下拉
├── daily-cost-analysis.tsx             日均成本对数趋势组件
├── dashboard-insights-panel.tsx        首页右侧"今日洞悉"面板
├── date-picker.tsx                     自定义日期控件(替代 type=date)
├── icon.tsx                            RemixIcon 渲染包装
├── insights-client.tsx                 趋势分析页客户端逻辑
├── location-manager.tsx                位置管理
├── location-tree-select.tsx            树形位置选择下拉
├── meta-manager.tsx                    分类/标签元数据
├── refresh-indicator.tsx               顶部路由刷新指示
├── reminder-center-list.tsx            提醒中心列表
├── skeleton.tsx                        骨架屏
├── subscription-bill-drawer.tsx        订阅账单录入/编辑抽屉
├── subscription-detail-page.tsx        订阅详情页主体(RSC + 客户端动作)
├── subscription-drawer.tsx             订阅新增/编辑抽屉
├── subscription-form.tsx               订阅表单
├── subscription-manager.tsx            /subscriptions 主列表
├── taxonomy-manager.tsx                分类/标签大盘
├── theme-switcher.tsx                  主题/暗色模式切换
├── timeline-filter-toolbar.tsx         时间线筛选工具栏
├── trash-manager.tsx                   回收站管理
├── trend-chart-card.tsx                首页"对数趋势"卡片
└── use-subscription-detail-actions.ts  订阅详情页交互 hook
```

### 4.3.1 组件设计要点

- **Manager 组件**: 一个文件负责一个主列表/详情/管理页的所有交互(筛选、排序、Drawer、批量操作),便于代码内聚。
- **Drawer 组件**: 任何"录入"型交互都优先以 Drawer 形式呈现,**不**使用浏览器 `alert/prompt`。
- **Hook 抽取**: 大页面的状态/副作用会抽到独立 hook(`use-subscription-detail-actions.ts`)。
- **图表 tooltip**: 强制设置 `contentStyle` / `itemStyle` / `labelStyle` / `wrapperStyle`,保证暗色模式可读(见 `src/components/charts.tsx`)。

## 4.4 `src/lib` — 业务/工具层

这是项目的"业务心脏",所有领域逻辑都在这里,组件层只做"显示"和"轻交互"。

```text
src/lib/
├── prisma.ts                        Prisma 客户端单例(better-sqlite3 适配器)
├── date.ts                          日期工具(daysBetween / heldDays / inclusiveDays)
├── format.ts                        货币/日期/枚举文本格式化(含 cookie 取整)
├── cost-utils.ts                    资产总投入/净成本/当前持有金额
├── subscription-cost.ts             订阅年化/折算月成本
├── daily-cost-analysis.ts           日均成本对数趋势分析
├── metrics.ts                       仪表盘聚合(getDashboard)
├── subscription-service.ts          订阅领域服务(读写 + Zod 校验 + 事务)
├── locations.ts                     位置树构建/扁平化/子节点查找
├── asset-sort.ts                    资产排序定义与执行
├── category-icons.ts                分类图标映射
├── reminder-center.ts               提醒中心聚合(系统+手动)
├── dashboard-insight-dismissal.ts   洞悉页"已知悉"本地状态
├── serialize.ts                     序列化辅助(Date → ISO 等)
├── thumbnail.ts                     缩略图/封面处理
├── timeline.ts                      时间线事件聚合
├── trash.ts                         回收站工具
├── trash-ui.ts                      回收站 UI 状态
├── subscription-trash.ts            订阅回收站逻辑
├── url-validator.ts                 URL 校验(serviceUrl/manageUrl)
├── use-context-menu.ts              右键/长按菜单 hook
├── request-abort.ts                 AbortController 取消 + isAbortError
├── types.ts                         共享类型
│
├── *.test.ts                        与同名 lib 配套的单元测试
└── (zod schemas 在 subscription-service.ts 中导出)
```

### 4.4.1 库文件组织原则

- 一个领域概念一个文件;同主题聚合的辅助函数集中放(如 `reminder-center.ts`)。
- 同一概念既有 "compute" 函数(纯),又有"持久化/事务"对象(如 `SubscriptionService`)时,集中放在一个文件,导出"compute"与"service"两类 API。
- 所有 lib 文件都假设被 RSC 调用,故不应引用 `window/document` 顶层;如需读取 cookie,`format.ts` 中通过 `typeof window === "undefined"` 区分服务端/客户端。
- 测试文件 `*.test.ts` 与被测代码同目录,使用 `tsx` 直接运行(见 [11 测试](11-testing.md))。

## 4.5 `src/styles` — 组件级 CSS

```text
src/styles/
├── foundation.css       基础变量(颜色/字体/圆角/阴影)、布局工具类
├── components.css       按钮/输入/卡片/标签等基础组件样式
├── assets.css           资产/订阅相关页面样式
├── insights.css         趋势分析、日均成本图表
└── taxonomy-location.css  分类/标签/位置管理页
```

被 `src/app/globals.css` 顺序 import。所有变量集中在 `foundation.css`,主题/暗色模式覆盖通过 `data-theme` / `data-mode` 选择器;**不要**在组件或组件级 CSS 中硬编码 hex 色值。

## 4.6 `prisma/` — 数据库与迁移

```text
prisma/
├── schema.prisma                          Prisma Schema 源
├── init-db.cjs                            手写 SQLite 初始化(同步)
├── init-db.ts                             同上,TypeScript 版
├── seed.ts                                种子数据(tsx 执行)
└── migrations/
    └── 20260601190000_add_target_daily_cost/
        └── migration.sql
```

> 修改 Schema 时务必同时更新两份 `init-db.*` 和种子脚本;新增字段优先用可空或带默认值的简单类型,以便 `ALTER TABLE` 安全追加。

## 4.7 `tests/` — 单元测试

```text
tests/
├── asset-sort.test.ts
├── cost-utils.test.ts
├── metrics-helpers.test.ts
├── request-abort.test.ts
├── subscription-detail-actions.test.ts
├── subscription-trash.test.ts
├── timeline.test.ts
└── trash.test.ts
```

> 配套被测代码的 `*.test.ts` 在 `src/lib/` 内并存;`tests/` 下放置跨模块或更"集成"性质的测试。运行方式见 [11 测试](11-testing.md)。

## 4.8 依赖图(简化)

```text
src/app/* (Pages + API routes)
    │
    ├──> src/components/* (Client UI)
    │         └──> src/lib/* (use cases, hooks, types)
    │
    └──> src/lib/* (server-side business logic)
              │
              ├──> src/lib/prisma.ts (singleton)
              │
              └──> node:fs, node:crypto, next/headers, zod
                     (route.ts 内部直接使用)
```

- **页面** 只 import 组件 + 必要的 `lib/format`、`lib/metrics` 等。
- **组件** 几乎只 import `lib/*` 中的纯函数(格式化、分类、日期)。
- **API route** import `lib/prisma` + 对应 `lib/*` 服务;**不**直接拼 Prisma 调用,应优先走 `SubscriptionService`。
- **lib/prisma** 暴露单例,使用 `globalThis.prisma` 防止 Next.js HMR 重复实例化。

## 4.9 路径别名

`tsconfig.json` 中定义:

```json
"paths": { "@/*": ["./src/*"] }
```

所有源码中的导入使用 `@/components/...`、`@/lib/...`、`@/app/...`,避免相对路径地狱。
