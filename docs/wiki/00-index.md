# SeeSum Code Wiki

> 悉数 SeeSum — 桌面优先的个人实物全周期资产与订阅管理系统

本 Wiki 是 SeeSum 项目的结构化代码文档。它从仓库实际代码出发,梳理项目的整体架构、技术栈、数据模型、模块职责、关键类与函数、依赖关系以及运行方式,帮助新加入的开发者迅速建立对项目的全局认知。

## 项目一句话定义

> 一款基于 Next.js 15 (App Router) + Prisma + SQLite 的个人资产管理 Web 应用,以桌面端为主,克制低饱和度的森林绿视觉语言,围绕"实物资产全周期追踪 + 软件订阅服务管理"两条主线,帮助用户算清每一件物品与服务的真实持有成本(日均成本)。

## 文档导航

| 序号 | 文档 | 内容 |
| :--- | :--- | :--- |
| 01 | [项目总览与架构](01-overview.md) | 产品定位、核心特性、整体架构图、请求/数据流 |
| 02 | [技术栈与依赖](02-tech-stack.md) | 框架、数据库、关键 npm 包、运行时要求 |
| 03 | [数据模型](03-data-model.md) | Prisma Schema、枚举、关系、索引 |
| 04 | [模块组织与目录结构](04-module-structure.md) | 目录树、`src/app` / `src/components` / `src/lib` 划分 |
| 05 | [核心库函数](05-core-libraries.md) | `src/lib/*` 中的关键纯函数与服务模块 |
| 06 | [API 路由](06-api-routes.md) | `/api/*` 下全部 endpoint、请求/响应、事务边界 |
| 07 | [页面与组件](07-pages-components.md) | `src/app/*` 页面与 `src/components/*` 客户端组件 |
| 08 | [样式与主题系统](08-styling-theming.md) | CSS Token、主题/暗色模式、图标与字体 |
| 09 | [运行与部署](09-running-deployment.md) | 本地启动、Docker 部署、常用脚本 |
| 10 | [开发约定](10-conventions.md) | 编码规范、命名、文件/模块拆分原则、注意事项 |
| 11 | [测试](11-testing.md) | 测试文件、运行方式、覆盖范围 |
| 12 | [游戏管理系统](12-game-management.md) | 数据模型、外部数据源、API 配置、安全加密 |

## 项目快照

- **名称**: 悉数 SeeSum
- **版本**: 0.1.0
- **类型**: 私有前端/全栈 Web 应用 (Next.js App Router)
- **主要语言**: TypeScript + React 19
- **数据存储**: 本地 SQLite (`data/seesum.db` 默认) + 本地文件 `uploads/`
- **端口**: 开发环境 `9668`,Docker 部署 `3000`
- **协议**: MIT

## 仓库主要目录速览

```text
SeeSum/
├── prisma/                  Prisma schema、SQLite 初始化脚本、种子数据
├── public/                  静态资源(字体等)
├── scripts/                 本地启动脚本(start-server.cjs)
├── src/
│   ├── app/                 Next.js App Router: 页面 + API 路由
│   ├── components/          客户端组件(React)
│   ├── lib/                 业务/工具纯函数、服务层
│   └── styles/              组件级 CSS(foundation/components/...)
├── tests/                   Vitest 风格的单元测试(由 tsx 直接执行)
├── uploads/                 用户上传的多媒体附件
├── docs/                    项目文档(包含本 wiki)
├── Dockerfile               三阶段 Docker 构建
├── docker-compose.yml       一键启动
├── next.config.ts           standalone 输出 + serverActions 体积
└── package.json             npm scripts 与依赖声明
```

## 阅读建议

1. 先读 [01 总览](01-overview.md) 建立对产品形态与系统边界的整体认识。
2. 再读 [02 技术栈](02-tech-stack.md) 与 [03 数据模型](03-data-model.md),了解运行时依赖和持久化结构。
3. 然后按 [04 模块组织](04-module-structure.md) 走一遍目录树,定位具体模块。
4. 之后根据工作内容选读 [05 核心库](05-core-libraries.md) / [06 API 路由](06-api-routes.md) / [07 页面与组件](07-pages-components.md)。
5. 修改样式、主题、部署、规则前,先看 [08 样式主题](08-styling-theming.md) / [09 运行部署](09-running-deployment.md) / [10 开发约定](10-conventions.md)。
6. 写测试时查阅 [11 测试](11-testing.md)。

> 本 Wiki 由代码分析自动生成,内容均能在仓库中找到对应文件。修改仓库后请同步更新对应章节。
