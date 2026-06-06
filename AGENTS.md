# SeeSum 开发注意事项

## 项目概况

- SeeSum 是一个基于 Next.js App Router、TypeScript、Prisma、SQLite 的个人资产管理应用。
- 设计风格以桌面端为主：浅暖灰背景、白色卡片、低饱和森林绿、细边框、大圆角但不过度、弱阴影。
- 避免高饱和颜色、强渐变、玻璃拟态、厚重阴影，以及传统后台管理系统风格。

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

## 资产成本规则

- 总投入成本 = 原始购买价 + 已计入成本的附加项金额 + 已计入成本的维护费用。
- 资产详情页的日均成本基于总投入成本计算。
- 如果资产已卖出，真实成本 = 总投入成本 - 卖出价格。
- `MaintenanceRecord.includeInCost` 控制维护费用是否计入总投入。
- `AddOn.includeInCost` 控制附加项金额是否计入总投入。
- `AddOn.included` 是兼容旧代码的字段，写入附加项时应与 `includeInCost` 保持同步。

## 日期控件规范

- 不要使用原生 `<input type="date">`。
- 所有可编辑日期都使用 `src/components/date-picker.tsx` 中的 `DatePicker`。
- 公共日历样式使用 `src/app/globals.css` 中的 `.seesum-date-*` 和 `.seesum-calendar-*` 类。
- `DatePicker` 内部通过 hidden input 提交值，因此可以继续配合现有 `FormData` 流程。
- 传入已有日期时，使用 `date-picker.tsx` 导出的 `isoDate(...)` 进行格式化。

## 资产详情页交互

- 资产详情页主体是服务端渲染，小型交互使用客户端组件。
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
- 新增样式尽量使用功能域前缀，避免影响已有页面。
- 优先复用已有基础类：`.card`、`.btn`、`.pill`、`.input`、`.select`、`.textarea`。
- 页面筛选栏和表单中的下拉选择不要直接使用原生 `<select>`，优先使用 `src/components/custom-select.tsx` 中的 `CustomSelect`，保持 SeeSum 的自定义下拉菜单样式与交互一致。
- 新 UI 应保持克制、紧凑、层级清晰，不要堆叠大块表单式卡片。
- 响应式以桌面端为主：宽屏可使用两栏布局，窄屏自动单栏。

## Git 与工作区安全

- 工作区可能存在用户的未提交改动，不要随意回退或覆盖。
- 修改应尽量聚焦在当前需求范围内。
- 如果用户要求在修改前做本地存档，可以使用 `git stash create` + `git stash store` 创建只保存快照、不清空工作区的本地 stash。
