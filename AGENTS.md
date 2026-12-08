# SeeSum 开发注意事项

## 项目概况

- SeeSum 是一个基于 Next.js App Router、TypeScript、Prisma、SQLite 的个人资产管理应用。
- 设计风格以桌面端为主：浅暖灰背景、白色卡片、低饱和森林绿、细边框、大圆角但不过度、弱阴影。
- 避免高饱和颜色、强渐变、玻璃拟态、厚重阴影，以及传统后台管理系统风格。

## 运行环境约定

- **正式支持 Node.js**：`20.19+`（20 系列）、`22.12+`（22 系列）或 `24+`（`package.json` 的 `engines` 与 Prisma 7 对齐）。
- **推荐**：Node.js 24 LTS（`.nvmrc` / `.node-version` 为 `24`，仅推荐开发版本，不是唯一合法版本）。
- **版本校验**：所有 npm scripts 在真正执行前都会跑 `npm run check:node`；版本不满足时给出明确错误与修复指引。
- **原生模块**：项目使用 `better-sqlite3` 原生模块。切换 Node.js 大版本后必须运行 `npm run setup` 或 `npm run repair:native` 重新编译；`dev:open` 与 `setup` 会自动执行 native 健康检查并在 ABI 不匹配时自动 `repair:native`。
- **Docker**：默认使用 `node:24-alpine`，可通过 `NODE_VERSION` 构建参数切换已验证版本。

## 快速本地运行

### 1. 安装依赖与环境初始化
```bash
npm run setup
```
该命令会自动安装全部 npm 依赖并初始化本地 SQLite 数据库。

### 2. 初始化与更新表结构（当修改 Schema 时）
```bash
# 生成 Prisma Client
npm run db:generate
# 同步更新本地 SQLite 表结构
npm run db:push
```

### 3. 本地开发服务器
```bash
npm run dev:open
```
启动脚本会使用 `9668` 端口，并自动打开：[http://127.0.0.1:9668](http://127.0.0.1:9668)

也可以按系统直接运行根目录下的一键脚本：

- Windows 双击：`start-seesum.cmd`
- Windows 静默启动：双击 `start-seesum-silent.vbs`
- PowerShell：`.\start-seesum.ps1`
- macOS / Linux：`sh start-seesum.sh`

### 4. 生产构建与类型检查
```bash
# 类型检查
npx tsc --noEmit
# 编译生产包
npm run build
```

重要：不要在依赖已运行的 `next dev` 页面时直接执行 `npm run build`。构建会刷新 `.next`，可能让开发服务器当前引用的 CSS 资源路径失效，导致页面变成纯文字。如果发生这种情况，重启开发服务即可恢复。

## 数据模型与初始化

- Prisma Schema 位于 `prisma/schema.prisma`。
- 本项目同时维护手写 SQLite 初始化脚本：
  - `prisma/init-db.cjs`
  - `prisma/init-db.ts`
- 修改 Schema 时，需要同步更新两个初始化脚本中的 `CREATE TABLE` 定义，以及针对已有本地数据库的 `ALTER TABLE` 补丁语句。
- 给已有 SQLite 表新增字段时，优先使用可空字段，或 SQLite 可以安全追加的简单默认值。
- Schema 变更后运行 `npm run db:generate`。
- 本地 SQLite 需要新增列时运行 `npm run db:push`。

## 审查报告 v2 后的当前约定

- `docs/SeeSum 项目全面审查报告 v2.md` 中的低风险优化已有部分落地，后续开发不要重复引入旧模式。
- 日期计算已统一到 `src/lib/date.ts`：通用天数差使用 `daysBetween(...)`，需要正数周期天数时使用 `positiveDaysBetween(...)`，作为成本分母时使用 `heldDays(...)` 或 `inclusiveDays(...)`。不要在组件、服务或成本模块中再手写新的 `daysBetween` 变体。
- 计费周期中文标签统一使用 `src/lib/format.ts` 导出的 `billingCycleLabel`。不要在订阅列表、订阅详情或表单中新增局部 `cycleLabels` / `cycleLabelMap`。
- 资产与订阅卡片的右键/长按菜单逻辑已抽到 `src/lib/use-context-menu.ts`。新增列表卡片菜单时复用 `useContextMenu()`，不要在组件内复制触摸定时器、菜单定位和全局点击关闭逻辑。
- 列表筛选请求已使用 `AbortController` 取消过期请求；取消请求属于正常控制流。捕获请求错误时使用 `src/lib/request-abort.ts` 中的 `isAbortError(...)` 过滤预期取消，不要把正常 abort 打到 `console.error`。
- 订阅详情 API 的读取、更新、删除应继续走 `src/lib/subscription-service.ts` 的 `SubscriptionService`。新增订阅相关写操作优先放入 Service 层并配套 Zod 校验与事务，不要在 route 中重新写一套直接 Prisma 更新。
- `src/app/api/assets/[id]/route.ts` 的 PATCH action 已加入事务和 `updateMany` 状态保护。继续扩展 action 时，要保持输入校验、事务边界和 deletedAt 条件，不要恢复到无事务的直接 `asset.update`。
- 首页聚合 `src/lib/metrics.ts` 已将总金额、当前持有、状态计数和分类分布下推到 Prisma `aggregate` / `groupBy`；排行、趋势、提醒等仍使用窄字段 `select`。修改首页指标时继续只读取实际使用字段，并避免在每个趋势点里反复 `filter + reduce` 全资产列表。
- 下列报告建议尚未完全完成：拆分 `Asset` God Model、合并或删除空工具文件、彻底拆分 `getDashboard()`、继续拆分 `subscription-detail-page.tsx` 的渲染区块、将所有资产 PATCH action 迁移到 Service 层、补全组件级测试。相关改动应作为独立任务小步推进。
- 订阅详情页的交互状态和副作用已抽到 `src/components/use-subscription-detail-actions.ts`。后续修改上传、状态更新、账单 drawer、toast、删除确认等交互时优先改 hook；页面组件本体尽量只保留布局和渲染。

## 资产成本规则

- 总投入成本 = 原始购买价 + 已计入成本的附加项金额 + 已计入成本的维护费用。
- 资产详情页的日均成本基于总投入成本计算。
- 如果资产已卖出，真实成本 = 总投入成本 - 卖出价格。
- `MaintenanceRecord.includeInCost` 控制维护费用是否计入总投入。
- `AddOn.includeInCost` 控制附加项金额是否计入总投入。
- `AddOn.included` 是兼容旧代码的字段，写入附加项时应与 `includeInCost` 保持同步。

## 订阅服务规则

- 订阅服务本质上仍存储在 `Asset` 中，`isSubscription = true` 的资产应在导航、高亮、统计和详情页中按订阅服务处理，不应混入实物资产总额。
- 订阅支出统一使用 `src/lib/subscription-cost.ts` 中的 `estimateSubscriptionCosts(...)` 和 `subscriptionCycleDays(...)` 计算，不要在首页、订阅列表、订阅详情中重复手写周期换算。
- 自定义周期订阅必须用 `purchaseDate` 到 `nextRenewalDate` 的实际天数折算年化/月化成本；不能简单按原价、月费或年费兜底。
- 一次性买断、已取消、终身服务不应计入周期性订阅支出。统计周期性支出时优先只统计仍在使用的活跃订阅。
- 修改订阅成本口径时，需要同步检查首页「近期事项」、订阅服务顶部统计、订阅卡片、订阅详情指标和提醒中心里的续费信息。

## 首页洞悉与提醒

- 首页右侧「近期事项」只展示客观、明确、时间敏感的事项：预计付款、权益到期、保修到期及用户主动创建的提醒。未来事项默认展示 30 天内；保修/权益结束后仅保留 7 天，旧保修记录放入折叠历史；付款日期已过及未完成用户提醒保留至已知悉/处理。
- 「近期事项」不要展示主观建议型提醒、价值判断或操作建议文案；已逾期也只展示事实状态。
- 首页近期事项最多展示 4 条，按紧迫程度和日期排序，超过时用「还有 X 条事项」提示剩余数量；无近期事项时显示下一项，并随内容自然收紧高度。金额统计由首页订阅摘要承担。
- 「已知悉 / 知道了」只用于隐藏已看过的系统到期事项，不能删除资产、订阅或真实提醒。用户提醒的完成、改期通过现有提醒 API 持久化；首页新增提醒和记录付款复用已有抽屉。
- 提醒中心不是占位页，应接入系统生成的续费/保修事项和用户创建的提醒记录；系统事项可本地已知悉，用户提醒处理状态应通过 API 持久化。
- 洞悉页、提醒中心等聚合数据改动后，除了页面可访问，还要直接验证聚合函数输出，避免出现页面正常但金额或数量仍为 0 的问题。

## 日期控件规范

- 不要使用原生 `<input type="date">`。
- 所有可编辑日期都使用 `src/components/date-picker.tsx` 中的 `DatePicker`。
- 公共日历样式使用 `src/app/globals.css` 中的 `.seesum-date-*` 和 `.seesum-calendar-*` 类。
- `DatePicker` 内部通过 hidden input 提交值，因此可以继续配合现有 `FormData` 流程。
- 传入已有日期时，使用 `date-picker.tsx` 导出的 `isoDate(...)` 进行格式化。

## 资产详情页交互

- 资产详情页主体是服务端渲染，小型交互使用客户端组件。
- 订阅详情页的标题区、概览、账单记录、凭证与备注等区域应尽量复用实物资产详情页的布局语言和基础样式，保持同一套视觉节奏。
- 图标旁标题、状态标签、次级说明的字重和尺寸要克制统一；避免订阅详情页看起来像另一套产品。
- 维护记录和附加项的新增、编辑、删除使用专用 API：
  - `src/app/api/assets/[id]/maintenance`
  - `src/app/api/assets/[id]/addons`
- 记录变更后调用 `router.refresh()`，让服务端渲染的指标、成本摘要和列表重新计算。
- 主要流程不要使用浏览器 `prompt()` 或 `alert()`。优先使用 SeeSum 风格的 Drawer、面板、轻量错误提示和 toast。

## 性能与数据读取

- 列表页接口应保持轻量，不要默认携带维护记录、附加项、附件等会持续增长的大数组。
- 资产列表、订阅列表只读取卡片和编辑抽屉必要字段；完整关系数据放在详情页或专用接口中按需读取。
- 搜索输入应做防抖，避免每次按键都触发请求。
- 筛选请求应中止过期请求，避免旧响应覆盖新状态。
- 元数据（分类、标签、位置）优先单独加载一次，不要跟随资产筛选反复拉取。
- 首页、洞悉页等聚合页面只 select/include 实际使用的字段，不要偷懒整表 include。
- 常用筛选字段需要维护数据库索引，修改 Prisma 索引时同步更新两个 SQLite 初始化脚本。

## 样式约定

- 全局样式位于 `src/app/globals.css`。
- 滚动条统一使用 `src/styles/scrollbars.css`：透明轨道、细圆角滑块，并随主题变量适配。新增滚动区域复用全局样式，不要再单独覆盖原生滚动条颜色和宽度。
- 选中胶囊切换复用 `src/components/sliding-pills.tsx`，时长与缓动统一维护在 `src/styles/motion.css`；不要为每组按钮复制移动背景逻辑。
- 侧栏布局动效使用 `use-sidebar-motion.ts`，只动画 transform / opacity / clip-path，避免逐帧修改宽度、间距或缩放文字；新增动效须支持中途切换、键盘即时响应和 `prefers-reduced-motion`。
- 全屏抽屉复用 `ViewportPortal` 挂到 `document.body`，避免被页面过渡或侧栏 FLIP 的 transform 改变 fixed 定位；页面入场只淡入，不在页面容器上保留 transform。
- 新增样式尽量使用功能域前缀，避免影响已有页面。
- 优先复用已有基础类：`.card`、`.btn`、`.pill`、`.input`、`.select`、`.textarea`。
- 页面筛选栏和表单中的下拉选择不要直接使用原生 `<select>`，优先使用 `src/components/custom-select.tsx` 中的 `CustomSelect`，保持 SeeSum 的自定义下拉菜单样式与交互一致。
- 新 UI 应保持克制、紧凑、层级清晰，不要堆叠大块表单式卡片。
- 响应式以桌面端为主：宽屏可使用两栏布局，窄屏自动单栏。

## 主题系统与暗色模式

- 主题切换依赖根节点上的 `data-theme` 与 `data-mode`，入口逻辑在 `src/app/layout.tsx` 和 `src/components/theme-switcher.tsx`。新增主题或模式时，要同时检查服务端首屏脚本、客户端状态、localStorage key 和 CSS token。
- 主题色不要只改 `--forest`。每个主题，尤其是暗色主题，都必须成套覆盖表面色与控件色：`--snow`、`--surface`、`--surface-raised`、`--surface-muted`、`--surface-muted-strong`、`--warm`、`--frost`、`--line`、`--control-surface`、`--control-surface-soft`、`--control-line`、`--control-shadow`、`--focus-ring`、`--text`、`--body-text`、`--muted`、`--weak`。否则柔蓝、米咖等主题会继续继承默认森林绿暗色底。
- 不要在组件或 CSS 中硬编码森林绿相关值（例如 `#7fa36f`、`#437d2b`、`#f2f8eb`、`rgba(28, 58, 19, ...)`）。优先使用语义变量：`--forest`、`--forest-soft`、`--chart-primary`、`--chart-category-*`、`--status-*`、`--line`、`--shadow`、`--control-shadow`。
- 内联 style 也要遵守主题变量。订阅卡片、进度条、状态点、价值标签、图表 fallback 色等位置如果使用内联颜色，必须写 `var(...)` 或语义状态变量，不能写固定 hex。
- 暗色模式下不要留下大面积浅底卡片、白色行项目或浅色统计块。卡片、列表项、输入框、时间线统计块、位置/分类管理行、空状态和抽屉表单都应使用当前主题的 surface/control token。
- 清新白的暗色模式底色应保持纯黑灰走向，不带明显蓝、绿、咖等色彩倾向；但图表色不能全是接近的灰，环图分类色需要使用低饱和但可分辨的多色组合。
- Recharts 图表必须使用 CSS 变量作为颜色来源。`src/components/charts.tsx` 中的 tooltip 要同时设置 `contentStyle`、`itemStyle`、`labelStyle` 和 `wrapperStyle`，避免暗色模式下 tooltip 外层变暗但文字仍被 Recharts 默认黑色覆盖。
- 饼图/环图颜色来自 `--chart-category-*`，每个主题的暗色版本都要检查分段区分度、legend 可读性和 tooltip 可读性。不要只检查折线图或柱状图。
- 修改主题后至少抽样检查这些页面的浅色/暗色表现：`/`、`/assets`、`/insights`、`/timeline`、`/subscriptions`、`/locations`、`/taxonomy`。重点看卡片底色、输入/下拉、active pill、状态 badge、图表、tooltip、抽屉和空状态。
- 主题优化只改颜色、背景、边框、阴影、图表色和文字对比时，不应顺手改已有固定版式、网格、间距、字号或交互结构。

## Git 与工作区安全

- 工作区可能存在用户的未提交改动，不要随意回退或覆盖。
- 修改应尽量聚焦在当前需求范围内。
- 如果用户要求在修改前做本地存档，可以使用 `git stash create` + `git stash store` 创建只保存快照、不清空工作区的本地 stash。
