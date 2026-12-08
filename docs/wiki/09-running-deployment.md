# 09. 运行与部署

## 9.1 系统要求

- **Node.js**：正式支持 `20.19+`（20 系列）、`22.12+`（22 系列）或 `24+`；推荐 Node.js 24 LTS。`.nvmrc` / `.node-version` 为 `24` 仅表示推荐开发版本，不是唯一合法版本。
- **npm**：随 Node 一同安装。
- **操作系统**：Windows / macOS / Linux 均可。
- **可选**：Docker / Docker Compose（生产/远程部署，默认镜像 `node:24-alpine`）。

> 项目使用 `better-sqlite3` 原生模块。**切换 Node.js 大版本后请运行 `npm run setup` 或 `npm run repair:native`**，让原生模块按当前 Node.js ABI 重新编译；直接复用旧 `node_modules` 会报 `ERR_DLOPEN_FAILED`。

## 9.2 本地首次运行

```bash
# 1. 安装依赖 + 校验/修复原生模块 + 初始化 SQLite + 灌入种子
npm run setup

# 2. 启动开发服务器(自动开 http://127.0.0.1:9668)
npm run dev:open
```

`npm run setup` 实际执行 `npm run check:node && npm install && npm run repair:native && npm run db:generate && npm run db:push && npm run db:seed`：

- `check:node` 校验 Node.js 版本在支持范围内。
- `repair:native` 校验 `better-sqlite3` ABI，不匹配时自动用当前 Node.js 重新编译。
- `db:generate` 生成 Prisma Client。
- `db:push` 走 `prisma/init-db.cjs`（或 `init-db.ts`），把 Schema 同步到 `data/seesum.db`，包含必要的 `ALTER TABLE` 补丁。
- `db:seed` 用 `tsx` 跑 `prisma/seed.ts`，灌入示例分类/标签/位置/资产/订阅。

## 9.3 一键启动脚本

| 系统 | 脚本 | 行为 |
| :--- | :--- | :--- |
| Windows | `start-seesum.cmd` | 双击启动 |
| Windows | `start-seesum-silent.vbs` | 静默启动(无 CMD 窗口) |
| Windows | `start-seesum.ps1` | PowerShell 启动 |
| macOS / Linux | `sh start-seesum.sh` | 等价 `dev:open` |
| 跨平台 | `npm run dev:open` | 调用 `scripts/start-server.cjs` |

`scripts/start-server.cjs` 的职责:

1. 校验 Node.js 版本在支持范围内(`check-node-version.cjs`)。
2. 检查 `node_modules/next`,缺失则 `npm install`。
3. 检查 `better-sqlite3` 原生模块 ABI(`check-native-dependencies.cjs`),缺失/不匹配时自动 `repair:native`,失败则给出清理指引。
4. 检查 `data/seesum.db`,缺失则 `npm run db:push`。
5. 检查端口 9668 是否被占用(可能已在运行),被占用则直接打开浏览器。
6. spawn `next dev --hostname 127.0.0.1 --port 9668`。
7. 等待 `http://127.0.0.1:9668` 可达(最多 90s)后调用 `open` / `start` / `xdg-open` / `wslview` 打开浏览器。
8. 监听 `SIGINT` / `SIGTERM` 优雅退出子进程。

> 端口差异: `npm run dev` 默认 `7334`,`dev:open` 强制 `9668`。直接 `npm run dev` 时不会自动打开浏览器。

## 9.4 Schema 变更流程

```bash
# 1. 编辑 prisma/schema.prisma
# 2. 生成 Prisma Client
npm run db:generate
# 3. 同步到本地 SQLite(自动 ALTER 简单字段;复杂变更需手写 migration)
npm run db:push
# 4. 若引入了无法自动同步的改动,在 prisma/migrations/ 中新建目录并写 migration.sql
# 5. 同步更新 prisma/init-db.cjs 与 prisma/init-db.ts 中的 CREATE / ALTER
```

注意: 仓库同时维护 `prisma/init-db.cjs` 和 `prisma/init-db.ts` 两份手写脚本,任何字段变更都要**同时**改这两份。

## 9.5 类型检查与构建

```bash
# 类型检查
npx tsc --noEmit

# 编译生产包(standalone)
npm run build
```

> **重要**: 不要在 `next dev` 运行时直接 `npm run build`。构建会刷新 `.next`,导致 dev server 引用的 CSS 资源路径失效,出现"页面变成纯文字"的现象。遇到此情况,重启 dev 即可恢复。

## 9.6 生产模式

```bash
npm run build         # 生成 .next/standalone
npm start             # 启动 next start(默认 3000)
```

环境变量:
- `DATABASE_URL=file:./data/seesum.db`(默认)
- `PORT`、`HOSTNAME`(由 `start-server.cjs` 注入;生产可忽略)

## 9.7 Docker 部署

### 9.7.1 一键启动

```bash
docker compose up --build -d
```

`docker-compose.yml` 关键点:

- 服务名: `seesum`
- 端口映射: `3000:3000`
- 数据卷: `./data → /app/data`、`./uploads → /app/uploads`(便于备份)
- 构建参数: `NODE_VERSION`(默认 `24-alpine`,即 Node 24 LTS)
- 启动命令: `sh -c "node prisma/init-db.cjs && npx tsx prisma/seed.ts && node server.js"`

切换 Node 版本:

```bash
# macOS / Linux
NODE_VERSION=25-alpine docker compose up --build -d
# Windows PowerShell
$env:NODE_VERSION="25-alpine"; docker compose up --build -d
```

### 9.7.2 Dockerfile 三阶段

| 阶段 | 镜像 | 任务 |
| :--- | :--- | :--- |
| `deps` | node:${NODE_VERSION}（默认 24-alpine） | `npm ci`(基于 lockfile,`--no-audit --no-fund`) |
| `builder` | node:${NODE_VERSION}（默认 24-alpine） | 拷贝 node_modules + 源码 → `npx prisma generate` → `npm run build` |
| `runner` | node:${NODE_VERSION}（默认 24-alpine） | 仅复制 `.next/standalone`、`.next/static`、`prisma/`、`node_modules/`、`package.json`;创建 `data/` 与 `uploads/`;暴露 `3000` |

### 9.7.3 数据备份

- `data/seesum.db`:整个文件即完整数据库,定期 `cp` 到备份目录即可。
- `uploads/`:同步 rsync 即可。
- 升级: 拉取新代码 → `docker compose up --build -d`(注意:DB schema 变更需要在容器内重跑 `init-db.cjs` 或迁移脚本)。

## 9.8 启动端口速查

| 场景 | 端口 | URL |
| :--- | :--- | :--- |
| `npm run dev:open` | 9668 | http://127.0.0.1:9668 |
| `npm run dev` | 7334 | http://127.0.0.1:7334 |
| `npm start` | 3000 (Next.js 默认) | http://127.0.0.1:3000 |
| Docker | 3000 (容器) | http://127.0.0.1:3000 |

## 9.9 常见问题

| 现象 | 解决 |
| :--- | :--- |
| 启动后页面变纯文字 | 见 9.5;重启 dev 即可 |
| `EBADENGINE` | 当前 Node.js 低于支持下限。运行 `node --version` 确认版本，切换到支持范围（20.19+ / 22.12+ / 24+，推荐 24 LTS） |
| `ERR_DLOPEN_FAILED` / `NODE_MODULE_VERSION` | `better-sqlite3` 与当前 Node.js ABI 不匹配。运行 `npm run repair:native`;`dev:open`/`setup` 会自动尝试 |
| 原生模块修复后仍失败 | 删除 `node_modules` 后重新 `npm run setup`（不会影响 `data/` 与 `uploads/`） |
| Prisma 报错 "table not found" | `npm run db:push` |
| 修改 schema 后无变化 | `npm run db:generate` + `npm run db:push` |
| 端口 9668 被占用 | `start-server.cjs` 会自动检测,被占用则直接打开浏览器 |
| Docker 启动后空白 | 检查 `data/` 目录权限、是否被 `.gitkeep` 覆盖 |
| 类型错误 | `npx tsc --noEmit`,修复后再 build |
