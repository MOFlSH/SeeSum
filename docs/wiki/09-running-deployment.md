# 09. 运行与部署

## 9.1 系统要求

- Node.js 20+(推荐 24,Dockerfile 使用 `node:24-alpine`)。
- npm(随 Node 一同安装)。
- 操作系统: Windows / macOS / Linux 均可。
- 可选: Docker / Docker Compose(生产/远程部署)。

## 9.2 本地首次运行

```bash
# 1. 安装依赖 + 初始化 SQLite + 灌入种子
npm run setup

# 2. 启动开发服务器(自动开 http://127.0.0.1:9668)
npm run dev:open
```

`npm run setup` 实际执行 `npm install && npm run db:push && npm run db:seed`:

- `db:push` 走 `prisma/init-db.cjs`(或 `init-db.ts`),把 Schema 同步到 `data/seesum.db`,包含必要的 `ALTER TABLE` 补丁。
- `db:seed` 用 `tsx` 跑 `prisma/seed.ts`,灌入示例分类/标签/位置/资产/订阅。

## 9.3 一键启动脚本

| 系统 | 脚本 | 行为 |
| :--- | :--- | :--- |
| Windows | `start-seesum.cmd` | 双击启动 |
| Windows | `start-seesum-silent.vbs` | 静默启动(无 CMD 窗口) |
| Windows | `start-seesum.ps1` | PowerShell 启动 |
| macOS / Linux | `sh start-seesum.sh` | 等价 `dev:open` |
| 跨平台 | `npm run dev:open` | 调用 `scripts/start-server.cjs` |

`scripts/start-server.cjs` 的职责:

1. 检查 `node_modules/next`,缺失则 `npm install`。
2. 检查 `data/seesum.db`,缺失则 `npm run db:push`。
3. 检查端口 9668 是否被占用(可能已在运行),被占用则直接打开浏览器。
4. spawn `next dev --hostname 127.0.0.1 --port 9668`。
5. 等待 `http://127.0.0.1:9668` 可达(最多 90s)后调用 `open` / `start` / `xdg-open` / `wslview` 打开浏览器。
6. 监听 `SIGINT` / `SIGTERM` 优雅退出子进程。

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
- 启动命令: `sh -c "node prisma/init-db.cjs && npx tsx prisma/seed.ts && node server.js"`

### 9.7.2 Dockerfile 三阶段

| 阶段 | 镜像 | 任务 |
| :--- | :--- | :--- |
| `deps` | node:24-alpine | `npm install`(基于 `package.json` + `package-lock.json`) |
| `builder` | node:24-alpine | 拷贝 node_modules + 源码 → `npx prisma generate` → `npm run build` |
| `runner` | node:24-alpine | 仅复制 `.next/standalone`、`.next/static`、`prisma/`、`node_modules/`、`package.json`;创建 `data/` 与 `uploads/`;暴露 `3000` |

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
| Prisma 报错 "table not found" | `npm run db:push` |
| 修改 schema 后无变化 | `npm run db:generate` + `npm run db:push` |
| 端口 9668 被占用 | `start-server.cjs` 会自动检测,被占用则直接打开浏览器 |
| Docker 启动后空白 | 检查 `data/` 目录权限、是否被 `.gitkeep` 覆盖 |
| 类型错误 | `npx tsc --noEmit`,修复后再 build |
