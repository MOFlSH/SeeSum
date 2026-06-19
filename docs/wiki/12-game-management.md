# 12. 游戏管理系统

## 12.1 系统概述

游戏管理系统是 SeeSum 在实物资产与订阅管理之外的第三个功能域，允许用户管理实体游戏（卡带/光盘）和数字游戏的所有权、游玩进度与成本，并通过外部数据源自动补全元数据、封面和 Steam 库游戏。

### 核心能力

| 能力 | 说明 |
| :--- | :--- |
| 游戏资产 CRUD | 创建、状态流转、编辑、软删除（回收站）、卖出回血 |
| 外部数据搜索 | 同时搜索 Steam Store / RAWG / IGDB，归一化候选后导入 |
| 元数据同步 | 从外部重新拉取开发商/发行商/类型/简介等元数据，不覆盖用户已编辑字段 |
| 封面缓存 | 下载远程封面到本地 `uploads/games/`，缩放为 300×400 webp 缩略图 |
| Steam 库导入 | 通过 Steam Web API 拉取已拥有游戏列表，供用户逐条导入 |
| API 配置管理 | 在 `/settings/game-integrations` 页面管理三方 API Key，加密存储本地 |

## 12.2 数据模型

### Game（核心模型）

`prisma/schema.prisma` → `model Game`

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `id` | String (cuid) | 主键 |
| `title` | String | 游戏标题 |
| `originalTitle` | String? | 外文原名（IGDB 提供） |
| `platform` | String | Steam / Switch / PS5 / PS4 / Xbox / Epic / GOG / AppStore / Other |
| `mediaFormat` | GameMediaFormat (enum) | Digital / Cartridge / Disc / SubscriptionIncluded / Borrowed / Gift |
| `status` | GameStatus (enum) | WISHLIST / BACKLOG / PLAYING / FINISHED / COMPLETED / PAUSED / DROPPED / SOLD / ARCHIVED |
| `price` | Float | 购入价（CNY） |
| `purchaseDate` | DateTime? | 购入日期 |
| `store` | String? | 购买商店（Steam / Nintendo eShop 等） |
| `region` | String? | 区服（CN / HK / JP / US / EU 等） |
| `purchaseChannel` | String? | 购买渠道（淘宝 / 京东 / 二手） |
| `orderNumber` | String? | 订单号 |
| `sellPrice` | Float? | 卖出价格 |
| `sellDate` | DateTime? | 卖出日期 |
| `sellChannel` | String? | 卖出渠道 |
| `playtimeMinutes` | Int? | 游玩时长 |
| `developer` | String? | 开发商 |
| `publisher` | String? | 发行商 |
| `genre` | String? | 类型（逗号分隔） |
| `releaseDate` | String? | 发售日期 |
| `description` | String? | 游戏简介 |
| `coverPath` | String? | 本地封面路径（以 `/uploads/` 开头） |
| `externalCoverUrl` | String? | 远程封面 URL（候选导入时保存） |
| `imageSyncedAt` | DateTime? | 封面最后同步时间 |
| `notes` | String? | 用户备注 |
| `deletedAt` | DateTime? | 软删除时间戳（非空表示已删除） |
| `createdAt` / `updatedAt` | DateTime | 审计字段 |

**关系**：
- `externalLinks` → `GameExternalLink[]`（外部平台链接）
- `addOns` → `GameAddOn[]`（DLC / 追加内容）

### GameExternalLink

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `id` | String (cuid) | 主键 |
| `gameId` | String | 外键 → Game |
| `source` | String | 数据源：steam / rawg / igdb |
| `externalId` | String | 外部平台上的 ID |
| `url` | String? | 外部平台上的商店页 URL |
| `rawSnapshot` | String? | 候选原始快照 JSON（trim 后仅保留标题/年份/平台等核心字段） |
| `createdAt` / `updatedAt` | DateTime | 审计字段 |

### GameAddOn

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `id` | String (cuid) | 主键 |
| `gameId` | String | 外键 → Game |
| `name` | String | DLC / 追加内容名称 |
| `price` | Float? | 购入价 |
| `includeInCost` | Boolean | 是否计入游戏总投入成本 |
| `purchaseDate` | DateTime? | 购入日期 |
| `notes` | String? | 备注 |
| `createdAt` / `updatedAt` | DateTime | 审计字段 |

### GameMetadataCache（外部搜索缓存）

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `id` | String (cuid) | 主键 |
| `source` | String | 数据源：steam / rawg / igdb |
| `cacheKey` | String | 缓存键（搜索关键词或 externalId） |
| `payload` | String | JSON 序列化候选结果 |
| `expiresAt` | DateTime | 过期时间（搜索 24h，详情 7d） |
| `createdAt` / `updatedAt` | DateTime | 审计字段 |

Index：`(source, cacheKey)` + `(expiresAt)`

### IntegrationSetting（三方 API 本地配置）

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `id` | String (cuid) | 主键 |
| `provider` | String | steam / rawg / igdb |
| `key` | String | steamWebApiKey / steamId64 / rawgApiKey / igdbClientId / igdbClientSecret / igdbAccessToken |
| `valueEncrypted` | String | AES-GCM 加密后的值 |
| `valuePreview` | String? | 掩码预览（如 abcd••••wxyz） |
| `source` | String | ui / env（配置来源） |
| `lastTestedAt` | DateTime? | 最后测试时间 |
| `lastStatus` | String? | ok / missing / invalid / failed / untested |
| `lastErrorType` | String? | CONFIG_MISSING / UNAUTHORIZED / RATE_LIMITED / NETWORK_TIMEOUT / PROVIDER_UNAVAILABLE / INVALID_RESPONSE |
| `expiresAt` | DateTime? | 仅 IGDB access token |
| `createdAt` / `updatedAt` | DateTime | 审计字段 |

Unique Index：`(provider, key)`，Index：`(provider)`

### GameStatus 枚举

```
WISHLIST | BACKLOG | PLAYING | FINISHED | COMPLETED | PAUSED | DROPPED | SOLD | ARCHIVED
```

状态流转规则：
- PLAYING 和 FINISHED 有专用的「标记为在玩 / 标记为已通关」按钮
- SOLD 仅限 Cartridge / Disc 载体
- ARCHIVED 表示归档，不再参与日常统计

### GameMediaFormat 枚举

```
Digital | Cartridge | Disc | SubscriptionIncluded | Borrowed | Gift
```

- Switch / PS5 / PS4 / Xbox 平台必须选择 Digital / Cartridge / Disc 之一

## 12.3 目录结构

```
src/
├── app/
│   ├── games/
│   │   ├── page.tsx                 游戏列表页（服务端 + 客户端混合）
│   │   └── [id]/
│   │       └── page.tsx             游戏详情页
│   ├── settings/
│   │   └── game-integrations/
│   │       └── page.tsx             三方 API 配置页
│   └── api/
│       └── games/
│           ├── route.ts             GET 列表 + POST 创建
│           ├── [id]/
│           │   ├── route.ts         GET 详情 + PATCH 状态 + DELETE
│           │   ├── sync-metadata/
│           │   │   └── route.ts     POST 同步元数据
│           │   └── cover/
│           │       └── retry/
│           │           └── route.ts POST 重试封面下载
│           ├── search/
│           │   └── route.ts         GET 外部搜索
│           ├── providers/
│           │   └── status/
│           │       └── route.ts     GET provider 启用状态
│           ├── import-candidate/
│           │   └── route.ts         POST 导入候选（含重复检测）
│           └── import/
│               └── steam-owned/
│                   └── route.ts     POST Steam 库导入
├── settings/
│   └── game-integrations/
│       ├── route.ts                 GET 获取配置视图
│       ├── [provider]/
│       │   └── route.ts             PUT/DELETE/POST 保存/清除/测试
│       └── igdb/
│           └── refresh-token/
│               └── route.ts         POST 刷新 IGDB token
├── components/
│   ├── game-manager.tsx             游戏列表页客户端逻辑
│   ├── game-drawer.tsx              游戏编辑抽屉
│   ├── game-form.tsx                游戏表单
│   ├── game-search-drawer.tsx       搜索导入抽屉
│   ├── game-detail-actions.tsx      详情页操作栏
│   └── game-integrations-manager.tsx API 配置页客户端
└── lib/
    ├── game-service.ts              游戏业务服务层
    ├── game-cost.ts                 游戏成本计算
    ├── game-metrics.ts              游戏统计指标
    ├── types.ts                     类型定义（Game 等）
    └── game-metadata/               外部数据源模块
        ├── config.ts                配置读取
        ├── encryption.ts            AES-GCM 加密工具
        ├── image-cache.ts           封面下载与缩略图
        ├── image-safety.ts          SSRF 保护
        ├── integration-config-service.ts  配置管理服务
        ├── integration-test-service.ts    连接测试服务
        ├── normalize.ts             标题规整/评分/去重
        ├── service.ts               搜索编排引擎
        ├── types.ts                 候选/Provider 类型
        └── providers/
            ├── manual.ts            手动录入（始终可用）
            ├── steam.ts             Steam Store 搜索
            ├── rawg.ts              RAWG 搜索
            └── igdb.ts              IGDB 搜索（含 Twitch OAuth）
```

## 12.4 外部数据源调用流程

### 12.4.1 搜索编排（service.ts）

```
用户输入游戏名
  → GET /api/games/search?q=<query>&platform=<p>&limit=<n>
    → GameMetadataService.search()
      → 1. 读取配置（UI > env > 空）
      → 2. 检查缓存（24h TTL，按 source+cacheKey 命中）
      → 3. 并行调用已启用的 Provider：
           steamProvider.search()
           rawgProvider.search()
           igdbProvider.search()
      → 4. 合并候选（strong/medium 匹配 + 评分 + 排名）
      → 5. 写入缓存
      → 6. 返回 { candidates: NormalizedGameCandidate[], errors: ProviderError[] }
```

### 12.4.2 候选导入流程

```
用户选择候选 + 填写购买信息
  → POST /api/games/import-candidate
    → 1. 重复检测
         - strong: 同 source + externalId 已存在 → 409 + strongMatch=true
         - weak: 同 normalizedTitle + platform + mediaFormat → 409 + weakMatches[]
    → 2. 创建 Game（基础字段 + coverPath/cached 封面）
    → 3. 创建 GameExternalLink（含 rawSnapshot）
    → 4. 异步下载封面（不阻塞响应）
```

### 12.4.3 元数据同步

```
POST /api/games/[id]/sync-metadata
  → 1. 读取 GameExternalLink
  → 2. 调用 provider.getDetails(externalId)
  → 3. 合并（只覆盖 description/genres/developer/publisher/releaseDate，不覆盖用户已编辑字段）
```

### 12.4.4 Provider 适配器接口

```typescript
interface GameMetadataProvider {
  source: GameMetadataSource;  // 'steam' | 'rawg' | 'igdb' | 'manual'
  enabled(): Promise<boolean>;
  search(params: GameSearchParams): Promise<NormalizedGameCandidate[]>;
  getDetails(externalId: string): Promise<NormalizedGameCandidate | null>;
}
```

### 12.4.5 配置优先级

```
UI 保存（IntegrationSetting 表，AES-GCM 加密）
  → 环境变量（.env.local）
    → 空（Provider 标记为未启用，搜索时跳过）
```

IGDB token 缓存优先级：
```
内存变量（同进程）
  → IntegrationSetting 持久化（跨进程）
    → 重新请求 Twitch OAuth
```

## 12.5 API 路由清单

### 游戏 CRUD

| 方法 | 路径 | 说明 |
| :--- | :--- | :--- |
| GET | `/api/games` | 列表支持筛选/排序/关键词搜索，不支持 include 维护记录 |
| POST | `/api/games` | 创建游戏（含 Zod 校验） |
| GET | `/api/games/[id]` | 详情 |
| PATCH | `/api/games/[id]` | 更新状态/字段 |
| DELETE | `/api/games/[id]` | 软删除（deletedAt = now） |

### 外部数据集成

| 方法 | 路径 | 说明 |
| :--- | :--- | :--- |
| GET | `/api/games/search` | 搜索外部数据源，支持 q/platform/limit |
| GET | `/api/games/providers/status` | 返回各 provider 启用/禁用状态 |
| POST | `/api/games/import-candidate` | 导入候选（含重复检测+409 冲突响应） |
| POST | `/api/games/[id]/sync-metadata` | 同步元数据 |
| POST | `/api/games/[id]/cover/retry` | 重试封面下载 |
| POST | `/api/games/import/steam-owned` | Steam 库导入 |

### 三方 API 配置管理

| 方法 | 路径 | 说明 |
| :--- | :--- | :--- |
| GET | `/api/settings/game-integrations` | 获取脱敏配置视图 |
| PUT | `/api/settings/game-integrations/[provider]` | 保存配置 |
| DELETE | `/api/settings/game-integrations/[provider]` | 清除 UI 配置（回落 env） |
| POST | `/api/settings/game-integrations/[provider]` | 测试连接 |
| POST | `/api/settings/game-integrations/igdb/refresh-token` | 刷新 IGDB token |

## 12.6 页面与组件

### 游戏列表页 `/games`

- [game-manager.tsx](file:///h:/WORK/SeeSum/src/components/game-manager.tsx)：客户端逻辑，包含搜索/筛选/排序/分页
  - 搜索防抖 + AbortController 取消过期请求
  - 筛选：platform / mediaFormat / status
  - 排序：title / price / playtimeMinutes / purchaseDate / createdAt
- 每行显示：封面缩略图、标题、状态 pill、平台、载体、购买价、游玩时长、操作按钮
- 顶部按钮：「搜索导入」→ GameSearchDrawer、「新增游戏」→ GameDrawer

### 搜索导入抽屉

- [game-search-drawer.tsx](file:///h:/WORK/SeeSum/src/components/game-search-drawer.tsx)
  - 步骤一：搜索输入（防抖 280ms），显示候选列表（封面、标题、年份、平台、数据源 badge）
  - 步骤二：选中候选后进入购买表单（平台、载体、购买价、日期、商店、区服、初始状态）
  - 重复检测：处理 409 响应，提供「仍然保存」按钮
  - 数据源状态条：显示各 provider 是否可用

### 游戏详情页 `/games/[id]`

- 标题区：封面大图（或空图标）、标题、platform/status pill、操作按钮
- 概览区：卡片式展示购买信息、状态和时间线
- [game-detail-actions.tsx](file:///h:/WORK/SeeSum/src/components/game-detail-actions.tsx)：操作栏组件
  - 编辑 → GameDrawer
  - 标记为在玩 / 已通关
  - 卖出回血（仅 Cartridge/Disc）
  - 同步元数据（有外部链接时）
  - 重试封面（有 externalCoverUrl 时）
  - 移至回收站（删除确认）

### 三方 API 配置页 `/settings/game-integrations`

- 服务端渲染初始视图（`force-dynamic`）
- 顶部状态摘要（可用数据源 / 未配置 / 最近测试时间）
- 三张数据源卡片，每张包含：
  - 字段列表（掩码预览 + 来源标签）
  - 编辑表单（密码模式输入，留空不修改，环境变量字段不可编辑）
  - 测试连接按钮（返回 ok / missing / invalid / failed）
  - 刷新 Token 按钮（仅 IGDB）
  - 清除配置按钮（确认后回落环境变量）
- 底部「本地优先说明」区块

## 12.7 安全与加密

### AES-GCM 加密

- [encryption.ts](file:///h:/WORK/SeeSum/src/lib/game-metadata/encryption.ts)
- 算法：aes-256-gcm，12 字节随机 IV
- 密钥优先级：`SEESUM_SECRET_KEY` 环境变量 → 本地 `data/seesum-secret.key`（首次自动生成）
- 密文格式：base64(IV || ciphertext || authTag)
- 解密失败返回空字符串，不抛错

### SSRF 保护

- [image-safety.ts](file:///h:/WORK/SeeSum/src/lib/game-metadata/image-safety.ts) 复用 [url-validator.ts](file:///h:/WORK/SeeSum/src/lib/url-validator.ts) 的 `fetchSafeRemoteUrl`
- 验证 http/https 协议，阻止 localhost/0.0.0.0 等回环地址
- 图片下载限制：8MB 上限，8s 超时，content-type 必须是 image 类型

### 导出安全

- `GET /api/export` 不包含 `IntegrationSetting` 表，API Key / Client Secret / Access Token 不会随备份导出
- `data/seesum-secret.key` 已加入 `.gitignore`

## 12.8 成本计算

- 游戏总投入成本 = 购入价 + `includeInCost=true` 的 DLC/附加项价格
- 日均成本 = 总投入成本 / 持有天数（使用 `positiveDaysBetween` 或 `heldDays`）
- 卖出后真实成本 = 总投入成本 - 卖出价格
- [game-cost.ts#computeGameCost](file:///h:/WORK/SeeSum/src/lib/game-cost.ts) 导出 `computeGameCost`，详情页通过 `gameMetrics` 调用
- [game-metrics.ts](file:///h:/WORK/SeeSum/src/lib/game-metrics.ts) 提供聚合指标

## 12.9 关键文件速查

| 文件 | 职责 |
| :--- | :--- |
| `src/lib/game-service.ts` | 游戏 CRUD、候选导入、重复检测、元数据同步、封面重试 |
| `src/lib/game-cost.ts` | 游戏成本计算（购入 + DLC + 卖出） |
| `src/lib/game-metrics.ts` | 游戏统计指标 |
| `src/lib/game-metadata/service.ts` | 搜索编排引擎（并行调用 + 缓存 + 合并 + 评分） |
| `src/lib/game-metadata/normalize.ts` | 标题规整、年份提取、候选评分、去重合并 |
| `src/lib/game-metadata/config.ts` | 配置读取（UI > env > 空） |
| `src/lib/game-metadata/encryption.ts` | AES-GCM 加密工具 |
| `src/lib/game-metadata/integration-config-service.ts` | 配置管理（保存/清除/测试/视图） |
| `src/lib/game-metadata/integration-test-service.ts` | 连接测试（Steam/RAWG/IGDB） |
| `src/lib/game-metadata/image-cache.ts` | 封面下载、sharp 缩略图（动态 import） |
| `src/components/game-search-drawer.tsx` | 搜索导入 UI |
| `src/components/game-integrations-manager.tsx` | API 配置 UI |

## 12.10 环境变量

| 变量 | 用途 | 必需 |
| :--- | :--- | :--- |
| `STEAM_WEB_API_KEY` | Steam Web API（库导入） | 可选（也可在设置页 UI 保存） |
| `RAWG_API_KEY` | RAWG 搜索 | 可选 |
| `IGDB_CLIENT_ID` | IGDB 搜索（Twitch） | 可选 |
| `IGDB_CLIENT_SECRET` | IGDB 搜索（Twitch） | 可选 |
| `SEESUM_SECRET_KEY` | AES-GCM 加密密钥 | 可选（自动生成文件密钥） |