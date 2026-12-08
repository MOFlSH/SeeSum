# 10. 开发约定

> 摘自 [AGENTS.md](file:///h:/WORK/SeeSum/AGENTS.md) 与现有代码风格,目的是让新加入的开发者避免重蹈已被识别出的反模式。

## 10.1 核心设计基调

- **桌面优先**,克制、自然、紧凑、层级清晰;不要堆叠大块表单式卡片。
- **资产成本口径**:
  - 总投入 = 原始购买价 + 已计入的附加项 + 已计入的维护费用。
  - 日均成本 = 总投入 / 已持有天数(`inclusiveDays`)。
  - 资产已卖出: 真实成本 = 总投入 − 卖出价格。
  - `MaintenanceRecord.includeInCost` 与 `AddOn.includeInCost` 控制是否计入总投入。
  - `AddOn.included` 是兼容旧代码的字段,写入时与 `includeInCost` 同步(`syncAddOnIncludeFlags`)。
- **订阅口径**:
  - 订阅本质仍是 `Asset`,`isSubscription = true` 在导航、统计、详情中按订阅处理,**不**混入实物资产总额。
  - 订阅支出统一使用 `subscription-cost.ts` 的 `estimateSubscriptionCosts` / `subscriptionCycleDays`,**不要**在首页/列表/详情中重复手写周期换算。
  - 自定义周期订阅必须用 `purchaseDate → nextRenewalDate` 的实际天数折算年化/月化;**不能**简单按原价/月费/年费兜底。
  - 一次性买断、已取消、终身服务**不**计入周期性订阅支出;统计周期性支出时优先只统计仍在使用的活跃订阅。
  - 修改订阅成本口径时,需同步检查首页"今日洞悉"、订阅顶部统计、订阅卡片、订阅详情指标、提醒中心的续费信息。

## 10.2 日期控件

- 禁止原生 `<input type="date">`。
- 统一使用 `src/components/date-picker.tsx` 的 `DatePicker`。
- 公共日历样式走 `.seesum-date-*` / `.seesum-calendar-*`。
- 传入已有日期用 `isoDate(...)` 格式化。

## 10.3 自定义下拉

- 列表筛选栏和表单下拉**不**用原生 `<select>`,统一 `CustomSelect` / `LocationTreeSelect`。

## 10.4 列表与请求性能

- 列表接口保持轻量,**不**默认携带维护记录/附加项/附件等大数组。
- 资产列表/订阅列表只读卡片和编辑抽屉必要字段;完整关系在详情页或专用接口按需读取。
- 搜索输入做防抖,避免每次按键都请求。
- 筛选请求使用 `AbortController` 取消过期请求。
- 元数据(分类、标签、位置)单独加载一次,**不要**跟随资产筛选反复拉取。
- 首页/洞悉页等聚合页面只 `select / include` 实际使用字段,**不要**偷懒整表 include。
- 常用筛选字段需建索引;修改 Prisma 索引时同步更新两份 SQLite 初始化脚本。

## 10.5 资产详情页交互

- 主体 RSC;小型交互走客户端组件。
- 订阅详情页与实物资产详情页**必须**复用同一套布局语言、状态标签、基础样式,避免"看起来像另一套产品"。
- 维护记录/附加项的 CRUD 走专用 API(`/api/assets/[id]/maintenance`、`/api/assets/[id]/addons`)。
- 变更后调用 `router.refresh()` 让服务端渲染的指标重新计算。
- **不**使用浏览器 `prompt()` / `alert()`;统一用 SeeSum 风格 Drawer、面板、轻量错误提示、toast。

## 10.6 资产/订阅 PATCH action 模式

- 资产 PATCH 已加事务 + `updateMany` 状态保护;继续扩展 action 时保持:
  - 输入校验(合法值)
  - 事务边界
  - `deletedAt` 条件
  - 错误时抛哨兵错误,被 route catch 映射成 JSON
- 订阅详情 API 的读取/更新/删除应继续走 `SubscriptionService`;新增订阅写操作优先放在 Service 层并配套 Zod 校验与事务,**不要**在 route 中重新写一套直接 Prisma 更新。

## 10.7 首页洞悉与提醒

- "今日洞悉"只展示客观、明确、时间敏感的事项(即将续费、保修即将到期、已逾期续费、已逾期保修、订阅支出汇总)。
- **不**展示主观建议、价值判断、操作建议文案;已逾期也只展示事实状态。
- 最多展示 4 条,超出用"还有 X 条事项"提示。
- "已知悉"只清除用户已看过的逾期续费/保修信息,**不**删除资产/订阅/真实提醒记录。
- 提醒中心是真实功能页:**不**是占位;系统项可本地已知悉,用户提醒处理状态应通过 API 持久化。
- 洞悉/提醒/首页聚合数据改动后,不仅要页面可访问,还要直接验证聚合函数输出,避免"页面正常但金额/数量仍为 0"的问题。

## 10.8 主题与暗色模式(详见 [08 样式主题](08-styling-theming.md))

- 入口逻辑在 `layout.tsx` + `theme-switcher.tsx`;新增主题或模式要同时检查:
  - 服务端首屏脚本
  - 客户端状态
  - localStorage key
  - CSS token
- 主题色**不**只改 `--forest`,要成套覆盖全部 surface/control token。
- 颜色**不**写硬编码 hex,统一用语义变量;内联 style 也需遵守。
- 暗色模式不留大面积浅底卡片/白色行项目。
- 主题优化只改颜色、背景、边框、阴影、图表色、文字对比;**不**顺手改版式/网格/间距/字号/交互结构。

## 10.9 命名与拆分

- 新增日期差需求 → 复用 `src/lib/date.ts`。
- 新增计费周期中文标签 → 复用 `format.ts` 的 `billingCycleLabel`。
- 新增列表卡片菜单 → 复用 `useContextMenu()`,**不**在组件内复制定时器/定位/关闭逻辑。
- 新增订阅相关写操作 → 走 `SubscriptionService`。
- 新增聚合函数 → 只读取实际使用字段,避免 `filter + reduce` 全资产列表。
- 新增样式 → 优先功能域前缀,避免污染。

## 10.10 工作区安全

- 工作区可能存在用户的未提交改动,不要随意回退或覆盖。
- 修改尽量聚焦在当前需求范围。
- 若用户要求在修改前做本地存档,可以使用 `git stash create` + `git stash store`(只保存快照,不清空工作区)。
- **不要**主动 `git add .` / `git add -A`(可能误带敏感文件或大二进制)。
- 未经用户许可**不**做任何 `commit` / `push` / `rebase -i` / `reset --hard` / `clean -f` 等破坏性操作。

## 10.11 不要做的事

- 不要写新的 `daysBetween` 变体。
- 不要在订阅/首页/详情中手写周期换算。
- 不要用原生 `<select>` 或 `<input type="date">`。
- 不要用 `alert/prompt`。
- 不要在 RSC 中 import `window` / `document` 顶层调用。
- 不要在 CSS / 内联 style 中写森林绿相关硬编码值。
- 不要在 `next dev` 运行时直接 `npm run build`。
- 不要在 route 中重新实现 `SubscriptionService` 已有的写操作。
- 不要恢复无事务的 `asset.update`。
- 不要在异常处理时把正常的 `AbortError` 打到 `console.error`。
