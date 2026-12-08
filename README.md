# 悉数 SeeSum

<p align="center">
  <strong>桌面优先的个人实物全周期资产与订阅管理系统</strong>
</p>

SeeSum 是一款为注重生活质感、数字化消费及实物收藏的个人量身定制的资产全周期追踪管理 Web 应用。设计审美克制，复刻高雅的浅暖灰背景、白色悬浮卡片、低饱和森林绿的护眼自然质感，彻底告别传统臃肿粗糙的后台报表式设计。

帮助您算清每一件物品与服务的真实持有成本（日均成本/使用寿命），引导科学理性的消费与断舍离。

---

## AI agent 与 MCP

可通过支持 MCP 的 AI agent 使用自然语言新增、局部修改实物资产，识别订单截图，并将 agent 抠图后的透明图片保存为附件或封面。支持 HTTP 与本地 stdio 接入，提供令牌认证、只读模式、修改预览和并发冲突检查。识图与抠图由接入的 agent 完成。

入口：**设置 → AI 与 MCP**（`/settings/mcp`）。启用步骤、客户端配置和工具说明见 [MCP 接入文档](docs/MCP.md)。

## 🌟 核心特性

- 📦 **实物资产全周期追踪**：支持一键录入实物，记录购买渠道、状态、存放位置、订单号、序列号及保修期限。
- 📅 **软件服务订阅管理**：独立解耦的订阅面板，自定义账单周期、自动续费标志、下一次续费时间，并提供贴心的续费到期提醒。
- 🛠️ **增值维护与附加项**：可分别录入附加耗材/周边（Add-ons）及维护/保修记录（Maintenance），支持独立开关控制是否计入资产总投入成本。
- 🕰️ **资产时间线回顾**：新增 `/timeline` 资产生命周期时间线，按日期聚合购入、卖出、退役、丢失事件。支持时间范围、事件类型、分类、状态、排序与资产名称搜索筛选，卡片可直达资产详情。
- 📍 **树状层级位置空间管理**：支持无限层级的物理位置分类（如“家里 / 书房 / 书桌”），在资产列表页支持“包含子位置”深度筛选，智能联级追踪所有下级存放空间内的资产。
- 🏷️ **分类与标签独立管理**：提供功能强大的分类与标签大盘（Taxonomy Manager）。支持分类禁用/启用，删除分类时一键迁移资产；支持标签多维度分组（使用频率、使用场景等）与无缝合并。
- 🎨 **全局高保真自定义下拉菜单**：彻底告别原生粗糙的 `<select>` 下拉框，自主封装了 `CustomSelect` 与 `LocationTreeSelect`。适配 SeeSum 的森林绿圆角美学，支持平滑淡入动画、表单原生 `FormData` 提交、树形空格排版、禁用状态保护及防遮挡定位。
- 🪙 **全局价格精度与取整控制**：新增全局“价格四舍五入取整”设置（保留两位小数 vs. 四舍五入到整元），采用同构 Cookie 机制（`seesum_currency_rounding`）读取偏好，无缝支持 RSC 与客户端水合，杜绝 Hydration Mismatch。
- 📊 **日均成本对数剖析（等距对数趋势图）**：
  - **日均成本 = 总投入 / 已持有天数**，比单纯的购买价更能反应真实使用价值。
  - 首创 **自适应等距对数坐标轴（Logarithmic Scale）** 趋势图，规避线性坐标轴在首日“断崖下跌”后后续曲线平直无波的通病，真实流畅地渲染每一天的摊薄曲线。
  - 内嵌式右下角目标金额标注线，精准直观呈现距离“用回本”还有多远。
- 🎯 **双向目标设定**：支持以「目标持有成本（金额，如 ¥10/天）」或「目标使用寿命（期限，如 3年）」双向动态设定使用目标。支持类型切换时智能重置与单位自适应（元/天、年等）。
- 🧭 **资产排序与分组视图**：资产列表支持按购买日期、添加时间、价格、日均成本与分类分组查看，当前资产金额统计会排除已卖出与丢失资产，减少总览误差。
- 🗑️ **安全回收站**：彻底防止误删，支持资产的暂存、一键还原与彻底清空。
- 🗃️ **多媒体附件预览**：资产发票、照片、说明书等多附件卡片式预览与在线直链查看。
- 💾 **本地离线运行与 Docker 部署**：全部数据驻留在本地 SQLite 数据库中，安全无隐私泄露风险。支持一键导出和本地备份。

---

## 🛠️ 技术栈

- **框架**：[Next.js 15 (App Router)](https://nextjs.org/) + TypeScript + React 19
- **数据库 ORM**：[Prisma](https://www.prisma.io/)
- **存储**：SQLite (本地轻量关系型数据库)
- **图表**：Recharts (定制化 Log 对数比例图表)
- **样式**：Vanilla CSS (原生现代样式，极致性能与完全掌控)
- **部署**：Docker / Docker Compose

---

## 🚀 快速本地运行

### 0. 系统要求

- **正式支持 Node.js**：`20.19+`（20 系列）、`22.12+`（22 系列）或 `24+`；具体已验证的更高版本见下方兼容性说明。
- **推荐**：Node.js 24 LTS（`.nvmrc` / `.node-version` 默认 `24`，仅表示推荐开发版本）。
- **npm**：随 Node.js 安装。

> 项目使用 `better-sqlite3` 原生模块。**切换 Node.js 大版本后，请运行 `npm run setup` 或 `npm run repair:native`**，让原生模块按当前 Node.js ABI 重新编译；直接复用旧 `node_modules` 会报 `ERR_DLOPEN_FAILED`。

### 1. 安装依赖与环境初始化
```bash
npm run setup
```
该命令会自动检查 Node 版本、安装全部 npm 依赖、校验/修复原生模块并初始化本地 SQLite 数据库。

### 2. 初始化与更新表结构（当修改 Schema 时）
```bash
# 生成 Prisma Client
npm run db:generate
# 同步更新本地 SQLite 表结构
npm run db:push
```

### 2.1 版本与原生模块检查
```bash
# 检查 Node.js 是否在支持范围内
npm run check:node
# 检查 better-sqlite3 原生模块 ABI 是否匹配当前 Node.js
npm run check:native
# 用当前 Node.js 重新编译/修复原生模块
npm run repair:native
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

---

## 🐳 Docker 一键部署

在项目根目录下，直接使用 Docker Compose 启动容器：
```bash
docker compose up --build -d
```
启动后，容器内部的 SQLite 数据将保存在宿主机根目录下的 `data/`，附件将保存在 `uploads/` 中，便于日常无感备份。

Docker 镜像默认使用 **Node 24 LTS**（`node:24-alpine`）作为基线。需要切换其他已验证的 Node 版本时，通过 `NODE_VERSION` 构建参数指定：
```bash
# 例如切换到 Node 25（Windows PowerShell 语法）
$env:NODE_VERSION="25-alpine"; docker compose up --build -d
# macOS / Linux
NODE_VERSION=25-alpine docker compose up --build -d
```

## 🛠️ 故障排查

| 现象 | 解决 |
| :--- | :--- |
| `EBADENGINE` | 当前 Node.js 低于支持下限（20.19.0 / 22.12.0）。运行 `node --version` 确认，并切换到支持范围内的版本（推荐 24 LTS）。 |
| `ERR_DLOPEN_FAILED` / `NODE_MODULE_VERSION` | `better-sqlite3` 原生模块与当前 Node.js ABI 不匹配（常见于切换大版本后复用旧 `node_modules`）。运行 `npm run repair:native`（`dev:open` 与 `setup` 会自动尝试）。 |
| 修复后仍失败 | 在项目根目录手动删除 `node_modules` 后重新 `npm run setup`。**此操作不会影响 `data/` 与 `uploads/`**。 |
| Docker 启动空白 | 检查 `data/` 目录权限、是否被 `.gitkeep` 覆盖；或尝试 `docker compose up --build` 重新构建。 |

---

## 🎨 界面视觉约定

SeeSum 拥有一套经过深思熟虑、自洽的极简视觉规范：
- **背景**：浅暖灰色 (`var(--snow)`、`#fffffb`、`#f8f9f4` 等)。
- **卡片**：白色圆角卡片，配合极细边框 (`1px solid var(--line)`) 和极弱深林绿半透明阴影，避免传统黑白阴影的肮脏感。
- **主色调**：低饱和度森林绿 (`var(--forest)`、`#6f8f62` 等)，提供优雅自然的质感。
- **排版**：优先使用优雅的圆角等线体，对数字采用精细自适应渲染。

---

## 🧾 当前版本亮点

### v1.3.0
- 新增资产时间线页面与首页、侧边栏入口，可回顾购入、卖出、退役、丢失等关键生命周期节点。
- 优化资产列表排序、分类分组、当前资产金额统计与订阅删除流程，订阅服务删除改为进入回收站。
- 修正日均成本与卖出资产真实成本口径，图表 tooltip 与金额展示统一格式化，避免长小数暴露。
- 强化 SeeSum 自定义下拉规范，筛选栏和表单下拉优先使用 `CustomSelect`。

---

## 📄 授权协议

本项目基于 MIT 协议开源。
