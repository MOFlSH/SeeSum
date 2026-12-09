# 悉数 SeeSum

<p align="center">
  <strong>桌面优先的个人资产陈列与持有成本追踪系统</strong><br />
  实物资产 · 订阅服务 · 游戏库，放进同一套生命周期语言
</p>

<p align="center">
  <img src="docs/images/readme-dashboard.webp" alt="SeeSum 资产总览界面" width="100%" />
</p>

<p align="center">
  <sub>界面截图使用演示数据；实际数据全部保存在本机 SQLite 与本地附件目录中。</sub>
</p>

<p align="center">
  <sub><strong>纯 AI vibe coding 项目</strong> · 产品构思、界面设计、代码与文档主要由 AI 协作完成，并在真实个人使用中持续迭代。</sub>
</p>

---

## 这是什么

SeeSum（悉数）是一款为个人用户设计的本地优先资产管理应用。它把三块通常分散在不同工具里的内容整理到同一个界面：

- **实物资产**：从购入、使用、维护、附加投入到退役、卖出或丢失的完整生命周期；
- **订阅服务**：账单周期、续费日期、实际已支付与周期支出估算；
- **游戏库**：游戏档案、多平台持有版本、追加消费与愿望单。

核心价值不是"记账"，而是回答一个更具体的问题：**这件东西用回本了吗？** 通过总投入、净成本、日均成本、目标进度和状态分布，SeeSum 让每一件物品与服务的真实持有成本变得可比较、可回看。

设计上保持克制：浅暖灰背景、白色悬浮卡片、低饱和森林绿、细边框与弱阴影。它更像一间安静的陈列柜，而不是传统后台报表。

> **本地优先**是产品机制的一部分：数据库、附件、备份都留在你自己的机器上，不依赖云端账号。

---

## 核心功能

### 资产总览与统计分析

- 当前持有购入金额、当前持有总投入、在用资产日均成本与持有件数；
- 服役中 / 已退役 / 已卖出 / 丢失状态分布；
- 实物、订阅、游戏分域趋势与分类占比；
- `/insights` 提供时间范围、对比周期与分域统计视图，支持趋势、排行和摘要；
- 所有统计只读取实际使用字段，聚合尽量下推到数据库。

### 实物资产

- 名称、分类、标签、位置、购买渠道、订单号、序列号、保修期限；
- 封面、图片与发票等多媒体附件；
- 购买 / 卖出 / 退役 / 丢失日期与状态流转；
- 排序、筛选、分类分组与分页；
- 最近新增、高价值资产与回收站。

### 持有成本与目标

- **总投入成本** = 原始购买价 + 计入成本的附加项 + 计入成本的维护费用；
- 已卖出资产的真实成本会扣除卖出价格；
- **日均成本 = 总投入 / 已持有天数**，比单看购买价更接近真实使用价值；
- 附带等距对数趋势图，避免线性坐标在首日后迅速走平；
- 支持「目标持有成本（元/天）」与「目标使用寿命（年/月/天）」双向目标。

### 维护与附加项

- `MaintenanceRecord` 记录维修、保养、保修等费用；
- `AddOn` 记录耗材、配件、周边等追加投入；
- 两者各自提供「是否计入成本」开关，独立影响总投入；
- 记录变更后自动刷新详情页指标与成本摘要。

### 订阅服务

- 与实物资产共用数据模型，通过 `isSubscription` 区分；
- 支持月付、季付、半年付、年付、自定义周期与一次性买断；
- 维护下次续费日期、自动续费标志与订阅状态；
- 独立账单记录，新增账单后自动推算下一次续费日期；
- 年化 / 月化支出统一由 `estimateSubscriptionCosts(...)` 计算；
- 首页、订阅列表、订阅详情与提醒中心使用同一套成本口径。

### 游戏库

- **档案 + 多持有版本**模型：一个游戏档案可挂多个平台 / 载体版本；
- 支持 Steam / Switch / PS5 / PS4 / Xbox / Epic / GOG / App Store 等平台；
- 区分数字版、卡带、光盘，以及购买、免费领取、赠送、订阅、借用等获得方式；
- 支持卖出、归还、结束访问权等生命周期操作；
- 追加消费（DLC 等）挂靠在具体持有版本下；
- 独立愿望单，转购入时保存目标价快照；
- Steam 库导入预览、RAWG / IGDB / Steam 搜索候选与手动建档；
- 支持档案合并：逐字段选择保留内容，并显式处理双方愿望单；
- Switch 支持按 Title ID 刮削元数据，并通过本地 TitleDB 索引按名称匹配；
- 封面下载与本地缓存，按远程地址生成稳定文件名；
- 统计口径统一使用人民币实际支付金额，不记录游玩时长，也不计算"每小时成本"。

### 时间线与提醒

- `/timeline` 按日期聚合购入、卖出、退役、丢失与游戏事件；
- 支持时间范围、事件类型、分类、状态、排序与名称搜索；
- `/reminders` 汇总系统生成的续费 / 保修事项与用户主动创建的提醒；
- 首页「近期事项」只展示客观、明确、时间敏感的事项，最多 4 条；
- 系统到期事项支持本地「已知悉」，用户提醒的处理状态通过 API 持久化。

### 整理与数据

- 无限层级的位置树，支持"包含子位置"深度筛选；
- 分类启用 / 禁用、删除时迁移资产；
- 标签分组、使用频率统计与合并；
- 软删除回收站，支持一键还原与彻底清空；
- JSON 业务备份导出（附件只保留索引，不包含文件本身）。

### 外观与主题

- 八套低饱和主题：forest、soft-blue、cafe-beige、fresh-white、red-graphite、rose-pine、duotone-snow、catppuccin；
- 每套主题均支持浅色 / 暗色模式；
- 所有颜色通过 CSS 语义变量维护，图表、tooltip、状态标签、抽屉与空状态保持同一套语言；
- 侧栏折叠、选中胶囊、页面入场等动效尊重 `prefers-reduced-motion`。

### AI agent 与 MCP

可通过支持 MCP 的 AI agent 用自然语言新增、局部修改实物资产，识别订单截图，并将 agent 处理后的透明图片保存为附件或封面。

- 入口：**设置 → AI 与 MCP**（`/settings/mcp`），在页面中一键开启并生成令牌，无需手改配置文件；
- 支持 HTTP 与本地 stdio 接入；
- 提供令牌认证与轮换、只读模式、资产总览、订阅读取、修改预览与并发冲突检查；
- 识图与抠图由接入的 agent 完成，SeeSum 不内置大模型，也不需要配置模型 API Key。

启用步骤、客户端配置与工具说明见 [MCP 接入文档](docs/MCP.md)。

---

## 技术栈

| 层级 | 选择 |
| :--- | :--- |
| 框架 | [Next.js 15 App Router](https://nextjs.org/) + React 19 + TypeScript 5 |
| 数据层 | [Prisma 7](https://www.prisma.io/) + `@prisma/adapter-better-sqlite3` |
| 数据库 | SQLite（本地文件，默认 `data/seesum.db`） |
| 图表 | [Recharts](https://recharts.org/)（颜色全部来自 CSS 变量） |
| 图标 | [RemixIcon](https://remixicon.com/) |
| 校验 | [Zod](https://zod.dev/) |
| 图片处理 | [sharp](https://sharp.pixelplumbing.com/) |
| AI 接入 | [Model Context Protocol SDK](https://modelcontextprotocol.io/) |
| 样式 | 原生 CSS + CSS 自定义属性，无 UI 组件库 |
| 测试 | Node.js `node:test` + `tsx`，关键流程使用 Playwright |
| 部署 | 本地运行 / Docker / Docker Compose |

---

## 快速开始

### 环境要求

- **Node.js**：`20.19+`（20 系列）、`22.12+`（22 系列）或 `24+`；推荐 **Node.js 24 LTS**。
- **npm**：随 Node.js 安装。
- **操作系统**：Windows / macOS / Linux。

> 项目使用 `better-sqlite3` 原生模块。**切换 Node.js 大版本后**，请运行 `npm run setup` 或 `npm run repair:native` 重新编译；直接复用旧 `node_modules` 可能报 `ERR_DLOPEN_FAILED`。

### 1. 安装依赖并初始化数据库

```bash
npm run setup
```

该命令会依次执行：校验 Node 版本 → 安装依赖 → 检查 / 修复原生模块 → 生成 Prisma Client → 初始化 SQLite 表结构 → 灌入种子数据。

### 2. 启动开发服务器

```bash
npm run dev:open
```

启动脚本会使用 `9668` 端口并自动打开 [http://127.0.0.1:9668](http://127.0.0.1:9668)。

也可以直接运行：

```bash
npm run dev   # 7334 端口，不自动打开浏览器
```

### 3. 一键启动脚本

| 系统 | 脚本 |
| :--- | :--- |
| Windows | 双击 `start-seesum.cmd` |
| Windows（静默） | 双击 `start-seesum-silent.vbs` |
| PowerShell | `.\start-seesum.ps1` |
| macOS / Linux | `sh start-seesum.sh` |

### 4. 修改数据库结构

```bash
# 生成 Prisma Client
npm run db:generate

# 同步本地 SQLite 表结构
npm run db:push

# 重新灌入种子数据
npm run db:seed
```

修改 `prisma/schema.prisma` 时，需要同步更新 `prisma/init-db.cjs` 与 `prisma/init-db.ts` 中的建表与补丁语句。

### 5. 类型检查与生产构建

```bash
npx tsc --noEmit
npm run build
npm start
```

> 如果正在使用 `next dev` 访问页面，请避免同时执行 `npm run build`。构建会刷新 `.next`，可能导致开发服务器当前引用的 CSS 路径失效；重启开发服务即可恢复。

### 6. 测试

```bash
npm test          # Node 版本 + 原生模块 + 脚本测试 + 单元测试
npm run test:unit # src/**/*.test.ts 与 tests/*.test.ts
npm run test:e2e  # Playwright 端到端测试（隔离 E2E 数据库）
```

单元测试使用 Node.js 内置 `node:test` 与 `tsx`，不依赖 Vitest / Jest。E2E 测试会先重建 `data/seesum-e2e.db`，不会读写真实业务数据库。

---

## Docker 部署

```bash
docker compose up --build -d
```

- 容器内服务监听 `3000` 端口；
- `data/` 挂载到宿主机，保存 SQLite 数据；
- `uploads/` 挂载到宿主机，保存附件与封面；
- 默认镜像基线为 `node:24-alpine`。

需要切换已验证的 Node 版本时，通过 `NODE_VERSION` 构建参数指定：

```bash
# macOS / Linux
NODE_VERSION=25-alpine docker compose up --build -d

# Windows PowerShell
$env:NODE_VERSION="25-alpine"; docker compose up --build -d
```

---

## 配置

### 环境变量

| 变量 | 用途 | 必需 |
| :--- | :--- | :--- |
| `DATABASE_URL` | SQLite 连接串，默认 `file:./data/seesum.db` | 否 |
| `SEESUM_MCP_TOKEN` | MCP 访问令牌，至少 32 字符；也可在设置页生成 | 否 |
| `SEESUM_MCP_READ_ONLY` | 将 MCP 限制为只读模式；设置页开关优先 | 否 |
| `SEESUM_MCP_ALLOWED_ORIGINS` | 允许的 MCP 来源，逗号分隔 | 否 |
| `STEAM_WEB_API_KEY` | Steam Web API（库导入） | 否 |
| `RAWG_API_KEY` | RAWG 搜索 | 否 |
| `IGDB_CLIENT_ID` / `IGDB_CLIENT_SECRET` | IGDB 搜索 | 否 |
| `SEESUM_SECRET_KEY` | 三方密钥的 AES-GCM 加密密钥 | 否，缺省自动生成本地密钥文件 |
| `NLIB_API_BASE` | nlib 服务地址 | 否 |
| `SWITCH_TITLE_DB_BASE` / `SWITCH_TITLE_DB_URLS` | Switch TitleDB 索引数据源 | 否 |

游戏数据源也可以在 **设置 → 游戏数据源**（`/settings/game-integrations`）中配置，页面保存的配置优先于环境变量。

### 数据存储

```text
data/
├── seesum.db          # 业务数据库
├── backups/           # 备份文件
├── cache/             # TitleDB 等缓存
└── worktrees/         # 本地工作副本

uploads/               # 附件、封面与游戏图片
```

`data/` 与 `uploads/` 都不应提交到 Git。JSON 备份包含业务数据与附件索引，但**不包含附件文件本身**；完整备份需要同时保留 `uploads/`。

### 安全边界

SeeSum 面向**单用户本地部署**，当前没有账号体系、权限控制或多用户协作。默认假定运行在可信的个人设备或受控网络中，不要把未经额外防护的实例直接暴露到公网。

---

## 项目结构

```text
SeeSum/
├── prisma/                  Prisma Schema、SQLite 初始化脚本、种子数据
├── public/                  静态资源与字体
├── scripts/                 启动、环境检查、MCP stdio 桥接等脚本
├── src/
│   ├── app/                 App Router 页面与 API 路由
│   ├── components/          客户端组件与交互 Hook
│   ├── lib/                 业务服务、成本计算、统计与工具函数
│   └── styles/              主题、组件与功能域样式
├── tests/                   跨模块单元测试与 Playwright E2E
├── docs/                    产品、设计、Wiki 与功能文档
├── uploads/                 用户附件与图片
├── Dockerfile
├── docker-compose.yml
└── package.json
```

主要页面：

| 路径 | 说明 |
| :--- | :--- |
| `/` | 资产总览 |
| `/assets` | 实物资产列表与详情 |
| `/subscriptions` | 订阅服务与账单 |
| `/games` | 游戏库、版本与愿望单 |
| `/insights` | 统计分析 |
| `/timeline` | 资产时间线 |
| `/reminders` | 提醒中心 |
| `/locations` | 位置树管理 |
| `/taxonomy` | 分类与标签 |
| `/trash` | 回收站 |
| `/settings` | 主题、币种、数据源、MCP 与备份 |

---

## 文档

- [代码 Wiki](docs/wiki/00-index.md)：架构、数据模型、模块、API、样式、测试与部署；
- [MCP 接入](docs/MCP.md)：HTTP / stdio 配置、工具说明与安全边界；
- [产品定义](PRODUCT.md)：用户、定位、能力边界与品牌语气；
- [设计规范](DESIGN.md)：视觉语言、组件与主题约定；
- [开发约定](AGENTS.md)：当前项目的工程与交互规范；
- [变更日志](CHANGELOG.md)：版本演进与修复记录。

---

## 授权协议

本项目基于 [MIT](https://opensource.org/licenses/MIT) 协议开源。