# 12. 游戏管理系统

## 12.1 系统概述

游戏管理系统是 SeeSum 在实物资产与订阅管理之外的第三个功能域。v2 采用「档案 + 多持有版本」模型：一个游戏档案（Game）承载标题、评分、游玩状态、备注与外部元数据；同一款游戏在不同平台/载体的购入记录拆分到多个持有版本（GameOwnership），避免同一游戏多平台时评分/状态重复维护。追加消费（DLC 等）挂靠在具体持有版本下。

### 核心能力

| 能力 | 说明 |
| :--- | :--- |
| 档案与持有版本 | 档案（标题/评分/状态/备注）与持有版本（平台/载体/获得方式/金额/卖出）分离，互不重复 |
| 愿望单 | 独立愿望单记录（优先级/目标价格），转购入时原子迁移并保存目标价快照 |
| 生命周期 | 持有版本可卖出（实体）、归还（借用）、结束访问权（订阅），事务 + 状态保护 |
| 外部数据搜索 | 同时搜索 Steam Store / RAWG / IGDB，归一化候选后导入（我的游戏 / 愿望单） |
| Switch 刮削 | 按 16 位 Switch Title ID 从 nlib（`api.nlib.cc`）拉取档案与 icon/banner/截图；nlib 无名称搜索，仅作为补充数据源 |
| Title ID 自动识别 | 按游戏名称在本地标题索引（TitleDB：美服英文 + 港服繁体 + 国行简体）中匹配并带出 TID；索引首次建立约 42 MB，缓存在 `data/cache/`，7 天有效 |
| 元数据同步 | 从外部重新拉取开发商/发行商/类型/简介等，**不覆盖**评分/游玩状态/备注 |
| 封面缓存 | 下载远程封面到本地 `uploads/games/`，缩放为缩略图 |
| Steam 库导入 | 通过 Steam Web API 拉取已拥有列表，预览分类后确认导入；**忽略一切游玩时长** |
| API 配置管理 | 在 `/settings/game-integrations` 页面管理三方 API Key，加密存储本地 |

**口径约定（全站一致）**：不记录、不展示、不统计游玩时长 / 每小时成本 / 日均成本 / 「值得保留」等旧口径；投入金额统一使用人民币实际支付（`paidAmountCny`），原币字段仅作留档。

## 12.2 数据模型

### Game（档案，仅元数据）

`prisma/schema.prisma` → `model Game`

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `id` | String (cuid) | 主键 |
| `title` | String | 游戏标题 |
| `originalTitle` | String? | 外文原名 |
| `sortTitle` | String? | 排序标题 |
| `description` | String? | 简介 |
| `coverImage` / `heroImage` | String? | 本地封面 / 横幅路径 |
| `externalCoverUrl` | String? | 外部原始封面 URL（刷新/重试用） |
| `developer` / `publisher` | String? | 开发商 / 发行商 |
| `releaseDate` | DateTime? | 发售日期 |
| `genres` | String? | 类型（逗号分隔） |
| `playStatus` | GamePlayStatus (enum) | BACKLOG / PLAYING / FINISHED / COMPLETED / PAUSED / DROPPED / ARCHIVED |
| `rating` | Float? | 评分 1.0–10.0（0.5 步进） |
| `notes` | String? | 用户备注 |
| `deletedAt` | DateTime? | 软删除时间戳 |
| `createdAt` / `updatedAt` | DateTime | 审计字段 |

档案**不包含**平台、价格、购入日期等交易字段——全部归持有版本。

### GameOwnership（持有版本）

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `id` | String (cuid) | 主键 |
| `gameId` | String | 外键 → Game |
| `editionName` | String? | 标准版 / 豪华版 / 年度版 |
| `platform` | String | Steam / Switch / PS5 / PS4 / Xbox / Epic / GOG / AppStore / Other |
| `region` | String? | 区服（CN / HK / JP / US / EU 等） |
| `mediaFormat` | GameMediaFormat (enum) | DIGITAL / CARTRIDGE / DISC |
| `acquisitionType` | GameAcquisitionType (enum) | PURCHASED / FREE_CLAIM / GIFT / SUBSCRIPTION / BORROWED |
| `ownershipStatus` | GameOwnershipStatus (enum) | ACTIVE / SOLD / RETURNED / ACCESS_ENDED（默认 ACTIVE） |
| `store` | String? | 购买商店 |
| `purchaseChannel` / `orderNumber` | String? | 购买渠道 / 订单号 |
| `originalPrice` / `originalCurrency` | Float? / String? | 原币金额（仅留档，成对填写） |
| `paidAmountCny` | Float? | **人民币实际支付金额（所有统计统一使用）**；付费购入手动创建必填，Steam 导入可暂为 null 待补全 |
| `purchaseDate` | DateTime? | 购入日期 |
| `soldOriginalPrice` / `soldOriginalCurrency` | Float? / String? | 卖出原币金额 |
| `soldAmountCny` | Float? | 人民币实际回收金额 |
| `soldDate` / `soldChannel` | DateTime? / String? | 卖出日期 / 渠道 |
| `wishTargetPriceSnapshot` / `wishTargetCurrencySnapshot` | Float? / String? | 愿望单转购入时的目标价快照 |
| `deletedAt` | DateTime? | 软删除时间戳 |

生命周期约束（服务层事务 + `updateMany` 状态保护）：
- SOLD：仅 PURCHASED 且实体载体（CARTRIDGE / DISC）可卖出
- RETURNED：仅 BORROWED 可归还
- ACCESS_ENDED：仅 SUBSCRIPTION 可结束访问权
- 卖出日期不得早于购入日期

### GameWish（愿望单，档案唯一）

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `id` | String (cuid) | 主键 |
| `gameId` | String (unique) | 外键 → Game，一个档案至多一条愿望 |
| `desiredPlatform` | String? | 期望平台 |
| `priority` | String | HIGH / MEDIUM / LOW |
| `targetPrice` / `targetCurrency` | Float? / String? | 目标价格（成对填写） |
| `notes` | String? | 备注 |

转购入（`POST /api/games/[id]/wish/acquire`）在单事务内：重读愿望 → 创建持有版本并复制目标价快照 → 删除愿望。

### GameAddOn（追加内容与消费，挂持有版本）

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `id` | String (cuid) | 主键 |
| `ownershipId` | String | 外键 → GameOwnership |
| `name` | String | 名称（DLC / 季票等） |
| `type` | String? | DLC / SeasonPass / Expansion / Upgrade / InGamePurchase / PhysicalBonus / Other |
| `acquisitionType` | String? | 单独购买 / 版本包含 / 季票包含 / 免费领取 / 获赠 / 会员权益；旧记录为 null，不推测来源 |
| `parentAddOnId` | String? | 同一持有版本下的季票，自关联；禁止自身或循环关联 |
| `accessStatus` / `accessExpiresAt` | String? / DateTime? | 可用 / 已失效与独立权益到期日；旧记录保持 null |
| `refunds` | GameAddOnRefund[] | 独立退款流水，原始付款保持不变 |
| `originalAmount` / `originalCurrency` | Float? / String? | 原币金额 |
| `paidAmountCny` | Float | 人民币实际支付金额 |
| `purchaseDate` | DateTime? | 购入日期 |
| `includeInCost` | Boolean | 是否计入持有版本投入 |
| `description` / `attachment` | String? | 备注 / 附件路径 |

### GameAddOnRefund（追加内容退款流水）

- 字段：`id`、`addOnId`、`amountCny`、`refundedAt`、`endsAccess`、`note`、`deletedAt`、`createdAt`、`updatedAt`。
- 支持多次部分退款、修改、软删除与撤销。有效退款累计不能超过实际付款，不能早于已知获得日期或晚于今天；金额最多两位小数。
- `endsAccess=true` 表示退款后不再持有该内容的使用权；移除这条退款会撤销其派生失效状态，不修改人工设置的使用状态。
- 费用被排除于成本时，其退款也不参与成本汇总，但仍保留流水。

### GameExternalLink（外部平台链接，结构不变）

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `id` | String (cuid) | 主键 |
| `gameId` | String | 外键 → Game |
| `source` | String | steam / rawg / igdb / manual |
| `externalId` | String? | 外部平台 ID |
| `url` | String? | 商店页 URL |
| `lastSyncedAt` | DateTime? | 最后同步时间 |
| `rawSnapshot` | String? | 候选原始快照（trim 后仅保留核心字段） |

### GameMetadataCache / IntegrationSetting

结构不变（见下文 12.4 / 12.7），`IntegrationSetting` 用于三方 API 配置，不随备份导出。

### 枚举

```
GamePlayStatus:     BACKLOG | PLAYING | FINISHED | COMPLETED | PAUSED | DROPPED | ARCHIVED
GameOwnershipStatus: ACTIVE | SOLD | RETURNED | ACCESS_ENDED
GameAcquisitionType: PURCHASED | FREE_CLAIM | GIFT | SUBSCRIPTION | BORROWED
GameMediaFormat:    DIGITAL | CARTRIDGE | DISC
GameWishPriority:   HIGH | MEDIUM | LOW
```

旧口径（WISHLIST / SOLD 状态、SubscriptionIncluded / Borrowed / Gift 载体、playtimeMinutes / startedAt / finishedAt / worthKeeping 字段）已在 v2 中移除；愿望单与卖出改为独立记录/状态。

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
        ├── switch-title-index.ts    Switch 标题索引（名称 → Title ID，本地缓存）
        ├── data/ts-characters.ts    繁→简匹配字典（OpenCC TSCharacters，Apache-2.0）
        └── providers/
            ├── manual.ts            手动录入（始终可用）
            ├── steam.ts             Steam Store 搜索
            ├── rawg.ts              RAWG 搜索
            ├── igdb.ts              IGDB 搜索（含 Twitch OAuth）
            └── nlib.ts              按 Switch Title ID 查询（无名称搜索）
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
用户选择候选 + 加入方式（我的游戏 / 愿望单）
  → POST /api/games/import-candidate（destination: "ownership" | "wishlist"）
    → 0. 详情补齐（import-enrichment）：搜索候选通常只有标题、年份和封面，
         indienova 的简介/精确发售日/厂商、Steam 的简介都只在详情接口。
         写入前用 provider.getDetails 补齐 description、精确 releaseDate、
         originalTitle、developer、publisher、genres、coverUrl；
         已有的精确日期与简介不被覆盖，详情失败按原快照继续，不阻断导入。
    → 1. 分类（Task 12 import-service）：
         - NEW_GAME                → 直接导入（创建档案）
         - ADD_OWNERSHIP           → 直接导入（复用档案，追加持有版本）
         - POSSIBLE_DUPLICATE      → 409 + matches，用户确认后带 skipDuplicateCheck 重试
         - EXACT_OWNERSHIP_EXISTS  → 409（同平台版本已存在）
    → 2. 事务内：创建/复用档案 → 创建外部链接 → 创建持有版本或愿望
    → 3. 封面缓存（事务外，失败不阻断导入）
    → 4. 返回 { game, ownership?, wish?, coverDownloaded, warnings }
```

契约：外部候选快照**不含** playtime 等时长字段；元数据同步更新标题/开发商等，但**不覆盖**评分、游玩状态、备注；付费购入缺少 `paidAmountCny` 时返回 warnings 提示补全，绝不虚构价格。

### 12.4.3 元数据同步

```
POST /api/games/[id]/sync-metadata
  → 1. 读取 GameExternalLink
  → 2. 调用 provider.getDetails(externalId)
  → 3. 合并（只覆盖 description/genres/developer/publisher/releaseDate 等元数据，不覆盖评分/游玩状态/备注）
```

### 12.4.3a Steam 库导入（预览 + 确认）

```
POST /api/games/import/steam-owned   → 只读预览：规范化 + 分类（NEW_GAME / ADD_OWNERSHIP / POSSIBLE_DUPLICATE / EXACT_OWNERSHIP_EXISTS），不写库
PUT  /api/games/import/steam-owned   → 单事务应用选中行
```

- 上游可能返回 `playtime_forever` / `rtime_last_played`，但预览只解构 `appid / name / img_icon_url`，响应**绝不包含时间字段**。
- 导入的持有版本为 Steam / DIGITAL / PURCHASED / ACTIVE，`paidAmountCny = null`、无购买日期——Steam 不提供实际支付金额，UI 提示补全，统计质量面板以 `missing-paid-cny` 提示。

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

### 档案与持有版本

| 方法 | 路径 | 说明 |
| :--- | :--- | :--- |
| GET | `/api/games` | 列表（view=library/history/wishlist、筛选、排序、搜索） |
| POST | `/api/games` | 创建档案 |
| GET / PUT / PATCH / DELETE | `/api/games/[id]` | 详情 / 更新 / 状态流转(trash/restore/status/cover) / 软删除 |
| POST | `/api/games/[id]/ownerships` | 添加持有版本 |
| PATCH / DELETE | `/api/games/[id]/ownerships/[ownershipId]` | 更新 / 软删除持有版本 |
| POST | `/api/games/[id]/ownerships/[ownershipId]/sell` | 卖出（仅实体付费版本） |
| POST | `/api/games/[id]/ownerships/[ownershipId]/return` | 归还（仅借用） |
| POST | `/api/games/[id]/ownerships/[ownershipId]/end-access` | 结束访问权（仅订阅） |
| POST | `/api/games/[id]/ownerships/[ownershipId]/addons` | 添加追加消费 |
| PATCH / DELETE | `/api/games/[id]/ownerships/[ownershipId]/addons/[addonId]` | 更新 / 软删除追加内容；PATCH 可用 `targetOwnershipId` 调整到同一游戏下的其他版本 |
| POST | `/api/games/[id]/ownerships/[ownershipId]/addons/[addonId]` | 传入 `{ "action": "restore" }` 撤销删除 |
| POST | `/api/games/[id]/ownerships/[ownershipId]/addons/[addonId]/refunds` | 记录退款，传入 `amountCny`、`refundedAt`、`endsAccess` 和可选备注 |
| PATCH / DELETE / POST | `/api/games/[id]/ownerships/[ownershipId]/addons/[addonId]/refunds/[refundId]` | 更正 / 软删除 / 撤销移除退款（POST 只接受 `action=restore`） |

### 愿望单与合并

| 方法 | 路径 | 说明 |
| :--- | :--- | :--- |
| PUT / DELETE | `/api/games/[id]/wish` | 新增/更新 / 移除愿望单 |
| POST | `/api/games/[id]/wish/acquire` | 愿望转购入（单事务，保存目标价快照） |
| POST | `/api/games/merge` | 档案合并（逐字段选择 + 双愿望显式解析） |

### 外部数据集成

| 方法 | 路径 | 说明 |
| :--- | :--- | :--- |
| GET | `/api/games/search` | 搜索外部数据源（候选列表） |
| GET | `/api/games/lookup` | 按外部 ID 直接查询（`source=nlib&externalId=<Title ID>`） |
| GET / POST | `/api/games/switch-titles` | `GET ?q=` 按名称搜索 Title ID；`POST` 下载 TitleDB 并重建索引 |
| POST | `/api/games/[id]/scrape-nlib` | 为已有档案补 Switch 资料（Title ID + 可选封面，不覆盖标题/评分/备注） |
| POST | `/api/games/import-candidate` | 导入候选（destination 双目的地 + 四级分类） |
| POST | `/api/games/[id]/sync-metadata` | 同步元数据 |
| GET | `/api/games/[id]/cover/candidates` | 获取刮削封面候选（已链接数据源 + 标题搜索结果） |
| POST | `/api/games/[id]/cover` | 上传本地封面（multipart `file`）或保存刮削图片（JSON `url`），统一缓存到本地 |
| POST | `/api/games/[id]/cover/retry` | 重试封面下载 |
| POST / PUT | `/api/games/import/steam-owned` | Steam 库预览 / 应用 |
| GET | `/api/games/metrics` | 游戏统计摘要（type=summary/trend，与首页/洞察同口径） |

### 三方 API 配置管理

| 方法 | 路径 | 说明 |
| :--- | :--- | :--- |
| GET | `/api/settings/game-integrations` | 获取脱敏配置视图 |
| PUT / DELETE | `/api/settings/game-integrations/[provider]` | 保存 / 清除配置 |
| POST | `/api/settings/game-integrations/[provider]` | 测试连接 |
| POST | `/api/settings/game-integrations/igdb/refresh-token` | 刷新 IGDB token |

## 12.6 页面与组件

### 游戏库页 `/games`

- [game-library-shell.tsx](file:///h:/WORK/SeeSum/src/components/games/game-library-shell.tsx)：主壳（我的游戏 / 愿望单双视图、顶部摘要、组合筛选、6 种排序、网格/表格切换、防抖搜索 + AbortController）
- [game-library-list.tsx](file:///h:/WORK/SeeSum/src/components/games/game-library-list.tsx) / [game-card.tsx](file:///h:/WORK/SeeSum/src/components/games/game-card.tsx)：列表与卡片（封面、状态、评分、平台、版本数、累计/当前投入、最近购入）
- [game-wish-list.tsx](file:///h:/WORK/SeeSum/src/components/games/game-wish-list.tsx)：愿望单卡片（优先级、目标价）
- [game-list-state.ts](file:///h:/WORK/SeeSum/src/components/games/game-list-state.ts)：URL 可恢复的状态解析（view/search/筛选/排序）
- 抽屉：[game-catalog-drawer.tsx](file:///h:/WORK/SeeSum/src/components/games/game-catalog-drawer.tsx)（档案）、[game-ownership-drawer.tsx](file:///h:/WORK/SeeSum/src/components/games/game-ownership-drawer.tsx)（持有版本）、[game-wish-drawer.tsx](file:///h:/WORK/SeeSum/src/components/games/game-wish-drawer.tsx)（愿望）、[game-cover-drawer.tsx](file:///h:/WORK/SeeSum/src/components/games/game-cover-drawer.tsx)（封面：本地预览 / 上传替换 / 刮削选图）
- **卡片不展示游玩时长 / 日均成本 / 每小时成本 / 购买结论**；愿望单「已购入」走 acquire 事务接口

### 搜索导入抽屉

- [game-import-drawer.tsx](file:///h:/WORK/SeeSum/src/components/games/game-import-drawer.tsx)：搜索 / Switch 刮削 / Steam 库三模式
  - 搜索模式：候选列表 → 加入方式（加入我的游戏 / 加入愿望单）→ 持有版本或愿望字段
  - Switch 刮削模式：按名称在本地标题索引中自动识别（首次需建立索引），或直接输入 16 位 Title ID → 预览并选中 → 复用同一套加入方式与持有版本表单；导入时保存 `source=nlib` 外部链接，后续刷新元数据与封面刮削自动复用
  - Steam 模式：输入 SteamID64 → 预览分类列表（新档案/追加版本可勾选，疑似重复/已存在提示）→ 确认导入
- [game-merge-drawer.tsx](file:///h:/WORK/SeeSum/src/components/games/game-merge-drawer.tsx)：档案合并（逐字段选择保留 + 双愿望显式解析）

### 游戏详情页 `/games/[id]`

- [game-detail-shell.tsx](file:///h:/WORK/SeeSum/src/components/games/game-detail-shell.tsx)：五区块（档案信息 / 持有版本 / 成本分析 / 按版本分组的追加消费 / 外部数据）
- [game-ownership-card.tsx](file:///h:/WORK/SeeSum/src/components/games/game-ownership-card.tsx)：持有版本卡片（含上下文生命周期按钮：卖出仅实体付费、归还仅借用、结束访问权仅订阅）
- [game-detail-actions.tsx](file:///h:/WORK/SeeSum/src/components/games/game-detail-actions.tsx) / [game-ownership-actions.tsx](file:///h:/WORK/SeeSum/src/components/games/game-ownership-actions.tsx)：标题区与版本操作
- [game-nlib-scrape-drawer.tsx](file:///h:/WORK/SeeSum/src/components/games/game-nlib-scrape-drawer.tsx)：外部数据区的「Switch 刮削」入口（有 Switch / Switch 2 持有版本或愿望时显示）；打开后按档案标题自动匹配 Title ID（中文标题会尝试英文原名），也可手动输入；只补简介/开发商/发行商/发售日/类型与外部链接，可选把图标设为封面；不覆盖标题、评分、游玩状态、备注与持有消费
- [switch-title-search.tsx](file:///h:/WORK/SeeSum/src/components/games/switch-title-search.tsx)：名称 → Title ID 搜索组件（索引状态、首次建立、更新索引、候选列表），导入抽屉与详情抽屉共用
- 成本摘要：累计投入 / 当前持有投入 / 累计回收 / **允许为负**的真实成本；卖出用表单面板而非 prompt

### 三方 API 配置页 `/settings/game-integrations`

- 服务端渲染初始视图（`force-dynamic`）
- 顶部状态摘要（可用数据源 / 未配置 / 最近测试时间）
- 三张数据源卡片（掩码预览 + 来源标签 / 编辑表单 / 测试连接 / 刷新 Token（IGDB）/ 清除配置）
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

- 持有版本投入 = `paidAmountCny` + 该版本未软删且 `includeInCost=true` 的追加消费
- `GameAddOn.acquisitionType` 与内容类型分开维护。版本包含、季票包含、免费领取、获赠、会员权益的单独付款必须为 0，服务层统一设置 `includeInCost=false`，避免重复计费；季票本身的购买记录仍按单独购买计入。
- 记录时明确展示游戏与归属版本，可在同一游戏的版本间调整；跨游戏和已删除版本不允许作为目标。新增、编辑、移除、恢复均在事务内校验父链与状态。
- 详情按版本展示本体投入 / 追加投入 / 累计投入；移除后提供撤销，操作完成调用 `router.refresh()` 重算指标。原币与币种配对校验，付款留空不会转换为 0。旧记录的来源、付款和成本开关保持兼容。
- 累计投入（total-invested）= 全部非软删版本（含已卖出）投入之和
- 当前持有投入（current-invested）= 仅 `ownershipStatus=ACTIVE` 版本投入之和
- 累计回收（recovered）= 已卖出版本的 `soldAmountCny` + 未删除且计入成本的追加内容退款；期间净支出按每条退款的实际日期扣减，累计投入保留原付款
- 真实成本（real-cost）= 累计投入 − 累计回收，**允许为负**
- 统计与首页、`/insights` 共用 `src/lib/games/cost.ts` 纯函数（`ownershipCost` / `gameCost` / `duplicatePurchaseCost` / `median`），并通过 `dashboard-parity` 测试保证口径一致
- 愿望单、游玩状态变化不产生时间线事件；时间线记录购入 / 追加消费 / 卖出回收 / 追加内容退款四类事实。
- 新增「季票包含」内容必须选择同一版本下的季票；第一轮已有的未关联记录可保持原状。移动季票会在事务内移动全部子内容；有未删除子内容时禁止移除季票或改为其他类型。
- 子内容继承季票失效状态与较早的到期日；内容权益不随实体本体卖出或归还而自动失效。到期日包含当天，跨日重新计算，不改写成本与购买历史。
- 首页近期事项和提醒中心展示 30 天内的游戏权益到期，已到期保留 7 天；继承同一期限的季票与子内容合并为季票提醒。游戏详情跨日及重新可见时刷新状态。
- 业务备份格式 v2 增加可选 `gameAddOnRefunds`，并保留季票自关联和权益日期；旧 v2 备份缺少退款字段时仍可恢复。

## 12.9 关键文件速查

| 文件 | 职责 |
| :--- | :--- |
| `src/lib/games/types.ts` | 领域 DTO 与枚举联合类型 |
| `src/lib/games/schemas.ts` | Zod 校验（档案/持有/愿望/追加）与生命周期动作校验 |
| `src/lib/games/cost.ts` | 成本纯函数（投入/回收/真实成本/中位数/重复购买） |
| `src/lib/games/options.ts` | label / option 数组 |
| `src/lib/games/catalog-service.ts` | 档案列表/创建/合并/重复识别/元数据同步 |
| `src/lib/games/ownership-service.ts` | 持有版本生命周期（卖出/归还/结束访问权） |
| `src/lib/games/wish-service.ts` / `add-on-service.ts` | 愿望单 / 追加消费 |
| `src/lib/games/import-service.ts` | 候选导入（四级分类 + 事务） |
| `src/lib/games/import-enrichment.ts` | 导入前用 provider 详情补齐简介/精确发售日等搜索缺失字段 |
| `src/lib/games/steam-import.ts` | Steam 库预览与批量应用（忽略时间字段） |
| `src/lib/games/errors.ts` | 稳定错误码与 `toGameErrorResponse` |
| `src/lib/games/mappers.ts` / `database.ts` / `cover.ts` | 行→DTO 映射 / 窄数据库注入 / 封面重试 |
| `src/lib/game-metadata/service.ts` | 搜索编排引擎（并行调用 + 缓存 + 合并 + 评分） |
| `src/lib/game-metadata/switch-title-index.ts` | Switch 标题索引：TitleDB 下载合并、本地缓存、名称匹配（繁→简 + 词元/双字相似度） |
| `src/lib/game-metadata/config.ts` / `encryption.ts` / `image-cache.ts` | 配置 / 加密 / 封面缓存 |
| `src/lib/statistics/game-statistics.ts` | 游戏统计纯函数（17 指标键 + 现金流趋势 + 分布 + 质量码） |
| `src/components/games/*` | 游戏库 / 详情 / 抽屉 UI 组件 |
| `src/components/game-integrations-manager.tsx` | API 配置 UI |
| `scripts/reset-game-library-v2.cjs` | 安全一次性重置（`db:reset:games-v2`，备份后重建游戏表） |

## 12.10 环境变量

| 变量 | 用途 | 必需 |
| :--- | :--- | :--- |
| `STEAM_WEB_API_KEY` | Steam Web API（库导入） | 可选（也可在设置页 UI 保存） |
| `RAWG_API_KEY` | RAWG 搜索 | 可选 |
| `IGDB_CLIENT_ID` | IGDB 搜索（Twitch） | 可选 |
| `IGDB_CLIENT_SECRET` | IGDB 搜索（Twitch） | 可选 |
| `SEESUM_SECRET_KEY` | AES-GCM 加密密钥 | 可选（自动生成文件密钥） |
| `NLIB_API_BASE` | nlib 服务地址（可指向镜像） | 可选，默认 `https://api.nlib.cc` |
| `SWITCH_TITLE_DB_BASE` | TitleDB 文件基础地址（名称索引数据源） | 可选，默认 blawar/titledb 的 GitHub raw |
| `SWITCH_TITLE_DB_URLS` | 逗号分隔的完整数据源 URL（覆盖默认美服/港服/国行） | 可选 |