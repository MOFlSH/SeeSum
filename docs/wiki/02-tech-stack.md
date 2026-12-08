# 02. 技术栈与依赖

## 2.1 运行时

- **Node.js**: 正式支持 `20.19+`（20 系列）、`22.12+`（22 系列）或 `24+`，与 Prisma 7 的运行时要求对齐（见 `package.json` 的 `engines`）。推荐 Node.js 24 LTS；`.nvmrc` / `.node-version` 为 `24` 仅表示推荐开发版本。
- **包管理器**: `npm` (项目未启用 pnpm/yarn,`package-lock.json` 是唯一 lockfile)。
- **数据库**: SQLite 嵌入式,通过 `better-sqlite3` 原生模块驱动;切换 Node.js 大版本后需 `npm run repair:native` 重新编译。

## 2.2 核心框架

| 名称 | 版本 | 作用 |
| :--- | :--- | :--- |
| [Next.js](https://nextjs.org) | ^15.3.3 | App Router 框架,`output: "standalone"` 用于 Docker |
| [React](https://react.dev) | ^19.1.0 | UI 运行时,使用 Server Components + 客户端组件 |
| TypeScript | ^5.8.3 | 类型系统,严格模式 `strict: true` |

## 2.3 数据层

| 名称 | 版本 | 作用 |
| :--- | :--- | :--- |
| `@prisma/client` | ^7.8.0 | 类型化 ORM 客户端 |
| `prisma` (CLI) | ^7.8.0 | Schema 工具与 migration |
| `@prisma/adapter-better-sqlite3` | ^7.8.0 | Prisma 7 的 better-sqlite3 适配器 |
| `better-sqlite3` | ^12.10.0 | 原生 SQLite 驱动 |
| `@types/better-sqlite3` | ^7.6.13 | better-sqlite3 类型 |
| `zod` | ^3.25.32 | 订阅相关 API 的入参校验 |

注意: 项目使用 `PrismaClient` 配合 `PrismaBetterSqlite3` 适配器初始化(`src/lib/prisma.ts`)。`datasource db` 走 SQLite provider,数据库连接字符串在运行时通过 `process.env.DATABASE_URL` 注入(默认 `file:./data/seesum.db`)。

## 2.4 客户端能力

| 名称 | 版本 | 作用 |
| :--- | :--- | :--- |
| `recharts` | ^2.15.3 | 图表(柱状/折线/饼图),所有颜色使用 CSS 变量 |
| `remixicon` | ^4.9.1 | 图标字体,见 `src/components/icon.tsx` |
| `sharp` | ^0.34.5 | 服务端图片处理(封面缩略等) |

## 2.5 开发/构建

| 名称 | 版本 | 作用 |
| :--- | :--- | :--- |
| `@types/node` | ^22.15.24 | Node 类型 |
| `@types/react` | ^19.1.6 | React 类型 |
| `@types/react-dom` | ^19.1.5 | ReactDOM 类型 |
| `tsx` | ^4.19.4 | 运行 TS 脚本(`prisma/seed.ts`、本地测试) |

未引入(有意保持轻量):

- **测试框架**: 没有引入 vitest/jest,见 `tests/` 下的 `*.test.ts` 文件,使用 `tsx` + 自写断言运行(详见 [11 测试](11-testing.md))。
- **UI 组件库**: 无第三方 UI 库,所有 UI 自行实现,符合"克制/自然"的设计语言。
- **状态管理**: 无 Redux/Zustand 等;客户端状态通过 `useState`/`useContext`/URL 状态 + 重新 RSC 维护。
- **CSS 预处理**: 无 Sass/Less,直接使用原生 CSS + 自定义属性。

## 2.6 npm scripts

来源: [package.json](file:///h:/WORK/SeeSum/package.json)

| 命令 | 作用 |
| :--- | :--- |
| `npm run setup` | 检查 Node 版本 → 安装依赖 → 修复原生模块 → 初始化 SQLite + 灌入种子数据,首次使用必跑 |
| `npm run check:node` | 校验 Node.js 是否在支持范围（Prisma 7 兼容矩阵） |
| `npm run check:native` | 检查 `better-sqlite3` 原生模块 ABI 是否匹配当前 Node.js |
| `npm run repair:native` | 使用当前 Node.js 重新编译/重装 `better-sqlite3` |
| `npm run test:node` | 运行 Node 版本检查单元测试 |
| `npm run test:native` | 运行原生模块检查单元测试 |
| `npm run test` | 运行全部脚本单元测试（`test:node` + `test:native`） |
| `npm run dev` | `next dev --port 7334` 原始 dev 命令(注:实际项目常用 `dev:open`) |
| `npm run dev:open` | 通过 `scripts/start-server.cjs` 启动,自动检查依赖/原生模块/数据库并打开 `http://127.0.0.1:9668` |
| `npm run build` | `prisma generate` + `next build`(standalone 模式) |
| `npm run start` | `next start`,用于生产模式 |
| `npm run lint` | `next lint` |
| `npm run db:generate` | `prisma generate`,重新生成客户端 |
| `npm run db:push` | `node prisma/init-db.cjs`,把 Schema 同步到本地 SQLite(包含 ALTER 补丁) |
| `npm run db:seed` | `tsx prisma/seed.ts`,灌入示例数据 |

> 注意: 实际开发端口是 `9668` 而不是 `dev` script 中的 `7334`,差异由 `scripts/start-server.cjs` 显式指定 `--port 9668` 决定。如果直接 `npm run dev`,会使用 `7334`,且不会自动打开浏览器。

## 2.7 关键配置文件

| 文件 | 作用 |
| :--- | :--- |
| `next.config.ts` | `output: "standalone"` 便于 Docker 镜像精简;`serverActions.bodySizeLimit = "20mb"` 允许较大附件表单提交 |
| `tsconfig.json` | 严格 TS,路径别名 `@/*` → `./src/*` |
| `prisma.config.ts` | Prisma 7 配置 |
| `Dockerfile` | 三阶段:`deps` → `builder` → `runner`,镜像通过 `ARG NODE_VERSION` 参数化,默认 `node:24-alpine` + 暴露 `3000` |
| `docker-compose.yml` | 挂载 `data/` 与 `uploads/` 到宿主机,启动时自动 `init-db.cjs` + `seed.ts`;通过 `NODE_VERSION` 环境变量透传构建参数 |
| `.env` | 包含 `DATABASE_URL=file:./data/seesum.db` 等本地配置 |

## 2.8 外部 API 依赖

无。SeeSum 完全是本地应用,无第三方在线 API,无统计 SDK,无 CDN 依赖。
