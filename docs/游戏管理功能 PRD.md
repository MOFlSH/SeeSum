> ## ⚠️ 本文档已过时（superseded）
>
> 本文档描述的旧版游戏管理模型（单条 Game 记录承载平台/价格/游玩时长，`GameStatus` 含 WISHLIST/SOLD，
> `GameMediaFormat` 含 SubscriptionIncluded/Borrowed/Gift，以及 playtimeMinutes/startedAt/finishedAt/
> worthKeeping 等字段）已被 **「档案 + 多持有版本」模型** 取代。
>
> 现行设计与实现请参阅：
> - [`docs/游戏库重构优化 PRD.md`](./游戏库重构优化%20PRD.md)（新口径与数据模型）
> - [`docs/wiki/12-game-management.md`](./wiki/12-game-management.md)（最新实现说明）
>
> 本文件仅作历史存档保留，不再更新；其内容不代表当前系统行为。

# SeeSum 游戏管理功能 PRD

> 状态：头脑风暴稿  
> 目标版本：v1 游戏库管理  
> 适用范围：Steam、Nintendo Switch、PlayStation、Xbox、Epic、GOG、App Store、实体卡带/光盘等游戏资产

---

## 1. 背景与目标

SeeSum 当前已经覆盖两类核心对象：

- 实物资产：关注购买、持有、维护、保修、卖出和真实成本。
- 订阅服务：关注周期费用、续费、账单、使用状态和是否继续保留。

游戏处在两者之间：它通常不是传统实物资产，也不是持续扣费订阅，但它同样有明确的购买成本、平台归属、版本形态、游玩状态、追加内容、封面图片、购买记录和“是否值得”这类回顾价值。

因此新增“游戏管理”不应简单混入所有资产列表，也不应复用订阅服务的周期费用模型。它应该成为 SeeSum 的第三个资产域：

```text
实物资产 Physical Asset
订阅服务 Subscription
游戏资产 Game Library
```

### 核心目标

让用户把分散在 Steam、Switch、PlayStation、Xbox、Epic、GOG 等平台上的游戏购买记录整理成一个本地游戏库，并看清：

- 买了哪些游戏，在哪个平台。
- 花了多少钱，是否包含 DLC、季票、内购或实体版。
- 哪些已经通关、在玩、搁置、想玩或后悔购买。
- 单个游戏和整个平台的投入、游玩时长、每小时成本。
- 游戏消费在整体资产之外的独立统计和洞察。

### 非目标

v1 不做以下能力：

- 不做云同步，不上传用户游戏库到外部服务器。
- 不做自动登录 Steam / Nintendo / PSN / Xbox 账号。
- 不抓取需要用户 Cookie、密码、双因素认证或绕过平台限制的数据。
- 不做社交、成就墙、攻略、评分社区。
- 不把游戏支出混入实物资产总额，避免污染 SeeSum 当前资产口径。

---

## 2. 产品定位

游戏管理不是“游戏社区”，而是 SeeSum 风格的个人游戏资产账本。

它的语气仍然应该保持：

```text
克制
事实
本地
不说教
```

页面不应该用强烈的电竞风、赛博霓虹、大面积渐变或游戏商店式营销卡片。游戏封面可以更丰富，但外层界面仍应沿用 SeeSum 的浅暖灰、白色卡片、细边框、低饱和状态色和桌面优先布局。

---

## 3. 用户故事

### 新增游戏

作为用户，我希望输入游戏名后自动搜索候选游戏，选择后自动带入封面、发行商、发售日期、平台、类型等信息，再补充我的购买价格、购买平台和购买日期。

### 整理游戏库

作为用户，我希望按平台、游玩状态、购买渠道、类型、标签筛选游戏，快速看到 Steam 上买了多少、Switch 上买了多少、哪些还没开始玩。

### 回顾成本

作为用户，我希望看到每款游戏的总投入和每小时成本。如果我花 298 元买了游戏但只玩了 2 小时，系统应客观呈现这个事实，不用替我下判断。

### 管理 DLC 和版本

作为用户，我希望一款游戏下可以记录 DLC、季票、豪华版升级包、实体限定版、内购等追加投入，这些投入可以选择是否计入总成本。

### 统计和洞察

作为用户，我希望趋势分析中有一个“游戏”版本，专门看游戏消费、平台分布、游玩状态、通关情况、积压数量和每小时成本排行。

---

## 4. 信息架构

### 导航建议

侧边栏新增：

```text
游戏库
```

位置建议放在“订阅服务”之后、“提醒中心”之前：

```text
总览
所有资产
订阅服务
游戏库
提醒中心
趋势分析
时间线
```

### 路由建议

```text
/games                 游戏库列表
/games/[id]            游戏详情
/games/import          搜索导入 / 批量导入
/insights?tab=games    趋势分析 - 游戏
```

也可以在实现上保持 App Router 的独立页面：

```text
src/app/games/page.tsx
src/app/games/[id]/page.tsx
```

---

## 5. 核心对象模型

考虑到当前 `Asset` 已经承载实物资产和订阅服务，继续把游戏字段塞进 `Asset` 会让 God Model 问题进一步加重。游戏管理建议使用独立模型，但复用 SeeSum 的基础能力：分类、标签、附件、提醒、成本计算理念。

### Game

游戏主记录。

建议字段：

```text
id
title                 游戏名称
originalTitle         原始名称 / 外文名
sortTitle             排序名
description           简介
coverImage            本地封面路径或远程缓存路径
heroImage             横幅图，可选
platform              用户实际拥有的平台：Steam / Switch / PS5 / Xbox / Epic / GOG / App Store / Other
store                 购买商店：Steam / Nintendo eShop / PlayStation Store / Microsoft Store / Epic / GOG / 淘宝 / 京东 / 二手等
mediaFormat           载体形态：Digital / Cartridge / Disc / SubscriptionIncluded / Borrowed / Gift
status                游戏状态
price                 本体购买价
currency              默认 CNY
purchaseDate          购买日期
purchaseChannel       购买渠道
orderNumber           订单号
region                区服：CN / HK / JP / US / EU 等
soldDate              卖出日期，仅卡带 / 光盘
soldPrice             卖出价格，仅卡带 / 光盘
soldChannel           卖出渠道，仅卡带 / 光盘
developer             开发商
publisher             发行商
releaseDate           发售日期
genres                类型，优先来自外部数据源，也允许用户编辑
playtimeMinutes       游玩时长，手动录入或平台导入
startedAt             开始游玩日期
finishedAt            首次通关日期
lastPlayedAt          最近游玩日期
rating                用户评分，1-5
worthKeeping          keep / observe / archive
notes                 备注
deletedAt
createdAt
updatedAt
```

### GameStatus

建议状态：

```text
WISHLIST       想玩
BACKLOG        已拥有未开始
PLAYING        在玩
FINISHED       已通关
COMPLETED      全收集 / 白金 / 全成就
PAUSED         暂停
DROPPED        弃坑
ARCHIVED       归档
SOLD           已卖出，仅卡带 / 光盘
```

### Platform 与 MediaFormat 的关系

平台和载体是两件事，需要在产品和数据模型中拆开：

```text
platform = Switch / PS5 / Xbox / Steam / Epic / GOG 等
mediaFormat = Digital / Cartridge / Disc / SubscriptionIncluded / Borrowed / Gift
```

示例：

```text
Switch + Digital      Nintendo eShop 数字版
Switch + Cartridge    Switch 卡带
PS5 + Digital         PlayStation Store 数字版
PS5 + Disc            PS5 光盘
Xbox + Digital        Microsoft Store 数字版
Xbox + Disc           Xbox 光盘
Steam + Digital       Steam 数字版
```

规则：

- Steam、Epic、GOG、App Store 默认是 `Digital`，但仍允许用户手动调整。
- Switch、PlayStation、Xbox 选择平台后，必须继续选择数字版、卡带或光盘。
- 只有 `Cartridge` 和 `Disc` 支持“卖出回血”。
- 已卖出的卡带 / 光盘状态为 `SOLD`，继续保留在游戏库中，用于历史成本和回血统计。

### GameExternalLink

外部数据源映射，用于后续刷新元数据。

```text
id
gameId
source        steam / igdb / rawg / giantbomb / mobygames / nintendo / manual
externalId
url
lastSyncedAt
rawSnapshot   可选，存储精简 JSON
```

### GamePurchase / GameAddOn

游戏追加投入记录。可以参考 `AddOn`，但语义改为 DLC / 扩展内容 / 内购 / 升级包。

```text
id
gameId
name
type          DLC / SeasonPass / Expansion / Upgrade / InGamePurchase / PhysicalBonus / Other
amount
purchaseDate
purchaseChannel
orderNumber
includeInCost
description
attachment
createdAt
updatedAt
```

### GameSession（v2 可选）

如果未来想精确统计游玩时长，可以增加游玩记录。v1 可以先只保留总游玩时长。

```text
id
gameId
playedAt
minutes
source        manual / steam / switch / psn / xbox
note
```

---

## 6. 外部数据源调研与建议

游戏自动搜索的目标不是“接管账号库”，而是帮助用户少填字段：搜索游戏名 → 选择候选 → 自动带入封面和基础资料。

### 6.1 Steam Store API

可用能力：

- 通过 Steam Store 搜索或 app details 获取游戏名称、封面、截图、发行商、开发商、类型、发售日期、价格信息。
- 图片质量通常较好，Steam 游戏覆盖强。

限制：

- 官方公开接口不完整，搜索接口可能需要非正式 endpoint。
- 主要覆盖 Steam 游戏，不覆盖 Switch 独占和主机平台完整库。
- 自动获取用户已拥有游戏通常需要 Steam Web API Key，且用户 Profile / Game Details 有隐私限制。

适合 v1：

```text
优先支持 Steam 游戏搜索和封面补全。
不做 Steam 账号库同步，避免隐私和授权复杂度。
```

### 6.2 IGDB API

可用能力：

- 覆盖多平台游戏，元数据质量高。
- 支持游戏、平台、封面、公司、类型、发售日期等结构化字段。

限制：

- 需要 Twitch Developer Client ID 和 Access Token。
- 对个人本地应用来说，需要用户配置 API Key，或项目提供服务端代理。但 SeeSum 当前本地优先，不适合默认依赖云代理。

适合 v1 / v2：

```text
作为可配置数据源。
用户在本地设置 IGDB Client ID / Secret 后启用。
```

### 6.3 RAWG API

可用能力：

- 搜索简单，覆盖多平台，有封面、类型、评分、发售日期。
- 接入成本低。

限制：

- 免费 API 有速率限制。
- 元数据质量和中文标题覆盖不稳定。
- 需要 API Key。

适合 v1：

```text
作为 Steam 之外的首选补充数据源。
```

### 6.4 Giant Bomb / MobyGames

可用能力：

- 历史游戏资料丰富。

限制：

- 需要 API Key。
- 接口风格偏旧，中文搜索体验一般。

适合：

```text
暂不作为 v1 主数据源，可作为未来补充。
```

### 6.5 Nintendo / PlayStation / Xbox 官方商店

可用能力：

- 对各自平台游戏和封面准确。

限制：

- 官方公开 API 不稳定或不完整。
- 地区商店差异明显。
- 自动同步用户购买记录几乎不可做，且有账号授权和平台政策风险。

适合：

```text
v1 只做手动平台字段，不做账号同步。
后续如有稳定公开接口，再作为搜索源补充。
```

### 6.6 建议的数据源优先级

v1 推荐：

```text
Steam Store 搜索（默认可用）
RAWG（用户配置 API Key 后启用）
IGDB（用户配置 API Key 后启用）
手动录入（永远可用）
```

搜索策略：

```text
1. 用户输入游戏名。
2. 本地先查已有游戏，避免重复录入。
3. 并行请求已启用的数据源。
4. 合并候选结果，按标题匹配度、平台匹配度、发售日期排序。
5. 用户选择候选。
6. 保存外部 source / externalId，图片下载到本地或缓存到 uploads/games。
```

图片策略：

```text
优先保存远程图片到本地 uploads/games/{gameId}/cover，避免外链失效。
保留 source image URL 作为 external link 的一部分，方便未来刷新。
生成缩略图时复用现有 thumbnail 机制或扩展为通用 media service。
```

### 6.7 外部数据识别与调用开发方案

外部数据能力拆成三层，不直接写在页面组件或 API route 里：

```text
UI 搜索 / 导入 Drawer
  -> /api/games/search, /api/games/import-candidate
    -> GameMetadataService
      -> provider adapters: steam / rawg / igdb / manual
```

目标：页面只处理“候选结果选择”和“用户确认保存”，所有数据源差异、鉴权、限流、缓存、字段归一化都收敛在 Service 层。

### 6.8 数据源能力分层

| 数据源 | v1 定位 | 适合获取 | 鉴权 | 风险与限制 |
| --- | --- | --- | --- | --- |
| Steam Store | 默认搜索源 | Steam appId、名称、封面、商店图、发售日期、开发商、发行商、类型 | 通常不需要 Key | 部分商店接口并非完整正式 Web API，必须做失败降级和缓存 |
| Steam Web API | 可选导入源 | 用户已拥有游戏、游玩时长、最近游玩信息 | Steam Web API Key + SteamID | 受用户隐私设置影响，不适合作为默认元数据源 |
| RAWG | 可配置补充源 | 多平台搜索、封面、类型、平台、商店链接、平均游玩时长 | RAWG API Key | 免费/个人用途有额度和署名要求，需要本地配置 |
| IGDB | 可配置高质量源 | 多平台元数据、封面、公司、类型、发售日期、平台、版本信息 | Twitch Client ID + Client Secret 换取 Access Token | 需要后端请求，不能在浏览器直连；有请求速率限制 |
| Manual | 永远可用 | 用户手动填写的最终事实 | 无 | 无自动补全 |

原则：

```text
外部数据只负责“建议值”。
用户保存后的平台、载体、价格、购买日期、状态、卖出信息以 SeeSum 本地记录为准。
```

### 6.9 Provider Adapter 接口

建议新增：

```text
src/lib/game-metadata/types.ts
src/lib/game-metadata/service.ts
src/lib/game-metadata/integration-config-service.ts
src/lib/game-metadata/providers/steam.ts
src/lib/game-metadata/providers/rawg.ts
src/lib/game-metadata/providers/igdb.ts
src/lib/game-metadata/providers/manual.ts
```

统一接口：

```ts
export type GameMetadataSource = "steam" | "rawg" | "igdb" | "manual";

export type GameSearchParams = {
  query: string;
  platform?: string;
  region?: string;
  limit?: number;
  signal?: AbortSignal;
};

export type NormalizedGameCandidate = {
  source: GameMetadataSource;
  externalId: string;
  title: string;
  originalTitle?: string | null;
  releaseDate?: string | null;
  platforms: string[];
  genres: string[];
  developers: string[];
  publishers: string[];
  coverUrl?: string | null;
  heroUrl?: string | null;
  storeUrl?: string | null;
  description?: string | null;
  score: number;
  raw?: unknown;
};

export interface GameMetadataProvider {
  source: GameMetadataSource;
  enabled(): Promise<boolean>;
  search(params: GameSearchParams): Promise<NormalizedGameCandidate[]>;
  getDetails(externalId: string): Promise<NormalizedGameCandidate | null>;
}
```

调用要求：

- 每个 provider 只返回 `NormalizedGameCandidate`，不直接写数据库。
- `raw` 只用于调试和后续刷新，入库前要裁剪，避免把外部响应整包塞进 SQLite。
- provider 内部必须设置超时，例如 6 秒；失败返回空数组并记录轻量错误，不阻断其它数据源。

### 6.10 搜索与候选合并流程

```text
1. 用户输入 query，可选选择平台。
2. /api/games/search 校验 query，长度至少 2。
3. GameMetadataService 读取本地已启用数据源。
4. 并行调用 provider.search，但设置整体超时和并发上限。
5. 所有 provider 输出统一候选结构。
6. 对候选做去重、评分、排序。
7. 返回前端展示：封面、标题、年份、平台、数据源、匹配置信度。
```

去重规则：

```text
强匹配：同一 source + externalId。
中匹配：标题归一化一致 + 发售年份一致 + 平台交集非空。
弱匹配：标题相似度高，但年份或平台不明确，保留为独立候选。
```

标题归一化：

```text
转小写
去除 ® ™ : - — _ 等符号
去除 edition / deluxe / remastered / goty 等版本词，保留到 variant 字段
中文、日文、英文标题都保留 originalTitle，不强行翻译
```

候选评分建议：

```text
标题完全匹配 +50
标题包含 query +25
平台匹配 +20
有封面 +8
有发售日期 +6
有开发商 / 发行商 +6
source 优先级：Steam 适配 Steam 平台，IGDB / RAWG 适配多平台
```

### 6.11 保存候选与本地识别

用户选择外部候选后，不应立即创建完整游戏，而是进入确认表单：

```text
外部候选
  -> 预填基础资料
  -> 用户确认平台、载体、价格、购买日期、状态
  -> 保存 Game
  -> 保存 GameExternalLink
  -> 下载并缓存封面
```

`POST /api/games/import-candidate` 建议请求体：

```ts
type ImportGameCandidateBody = {
  source: "steam" | "rawg" | "igdb";
  externalId: string;
  candidateSnapshot: NormalizedGameCandidate;
  userInput: {
    platform: string;
    mediaFormat: "Digital" | "Cartridge" | "Disc" | "SubscriptionIncluded" | "Borrowed" | "Gift";
    price: number;
    purchaseDate?: string | null;
    store?: string | null;
    region?: string | null;
    status: string;
  };
};
```

保存时的重复检测：

```text
1. 查询 GameExternalLink 是否已存在 source + externalId。
2. 如果存在，提示“这个游戏可能已录入”。
3. 如果不存在，再按 title + platform + mediaFormat 做弱重复检查。
4. 用户仍可选择继续保存，因为同一游戏可能有 Switch 卡带版和 Steam 数字版两份资产。
```

### 6.12 图片下载与安全

外部封面不要长期只依赖远程 URL。保存游戏时由服务端下载图片到本地：

```text
uploads/games/{gameId}/images/original-{hash}.jpg
uploads/games/{gameId}/thumbs/cover-{hash}.jpg
```

安全要求：

- 只允许 `http:` / `https:`。
- 禁止下载内网地址、localhost、file URL，防止 SSRF。
- 限制响应大小，例如 8MB。
- 校验 `content-type` 必须是 image。
- 下载超时，例如 8 秒。
- 下载失败不影响游戏保存，保留外部 `coverUrl` 作为待重试来源。

图片缓存字段：

```text
coverImage       本地缩略图路径，优先用于 UI
externalCoverUrl 外部原始封面 URL，仅用于刷新或重试
imageSyncedAt    图片缓存时间
```

### 6.13 API Key 与本地配置

SeeSum 是本地优先应用，不应把 API Key 写死在代码里。建议提供两种配置方式：

```text
.env.local
设置页 /integrations（v2）
```

环境变量建议：

```text
STEAM_WEB_API_KEY=
RAWG_API_KEY=
IGDB_CLIENT_ID=
IGDB_CLIENT_SECRET=
```

IGDB Token 处理：

```text
1. 服务端用 Client ID + Client Secret 请求 Twitch OAuth token。
2. 缓存在内存或本地配置表中，记录 expiresAt。
3. 过期前刷新。
4. 不把 access token 发送到浏览器。
```

请求边界：

- 所有外部 API 调用都在 Next.js route / server action / service 中完成。
- 前端只调用 SeeSum 自己的 `/api/games/search`。
- 错误信息对用户保持简短：例如“RAWG 暂时不可用，已显示其它来源结果”。

### 6.14 设置页 API 管理方案

新增“设置 / 游戏数据源”管理区，用于管理 Steam Web API、RAWG、IGDB 三个外部数据源。Steam Store 搜索不需要 Key，可以作为默认内置能力展示，但不需要用户配置。

入口建议：

```text
/settings
  -> 游戏数据源 card
/settings/game-integrations（推荐独立页面）
```

如果短期不新增子路由，也可以先在 `/settings` 页面中新增一个宽卡片区块；但三组 API 字段、连接测试和状态说明较多，推荐独立页面，避免设置页变成大表单。

#### 6.14.1 页面目标

用户在设置页完成这些动作：

```text
查看每个数据源是否可用
保存 / 更新 / 清除 API Key
测试连接
查看最后测试时间与错误原因
配置默认 SteamID64，用于 Steam 已拥有游戏导入
了解每个数据源会被用于什么能力
```

页面不负责搜索游戏。搜索仍发生在新增游戏 Drawer 中；设置页只管理外部数据源的可用性。

#### 6.14.2 页面布局

页面标题：

```text
设置 / 游戏数据源
管理 Steam、RAWG、IGDB 的本地 API 配置，用于游戏搜索、封面补全和 Steam 库导入。
```

顶部状态摘要：

```text
可用数据源：Steam Store、RAWG、IGDB
未配置：Steam Web API
最近测试：2026-06-18 14:21
```

数据源卡片：

```text
Steam
RAWG
IGDB
```

每张卡片显示：

```text
数据源名称
用途说明
状态 badge：内置可用 / 已配置 / 未配置 / 测试失败 / Key 无效
最后测试时间
最后错误摘要
操作：保存、测试连接、清除配置、查看文档
```

视觉要求：

- 不使用大段警告红色；Key 无效用克制的 danger badge。
- 输入框和按钮复用 `.input`、`.btn`、`.btn-light`、`.pill`。
- 密钥默认掩码展示，点击图标短暂显示；不在页面直接展示完整已保存 Key。
- 不使用浏览器 `alert()`，使用 SeeSum toast 或卡片内轻量提示。

#### 6.14.3 三个 API 的配置字段

Steam 卡片：

```text
Steam Store 搜索：内置可用，无需配置
Steam Web API Key：可选，用于导入已拥有游戏与游玩时长
默认 SteamID64：可选，用于批量导入 Steam 游戏库
个人资料可见性说明：Steam 游戏详情需要公开，或使用 API Key 可访问的本人账号
```

RAWG 卡片：

```text
RAWG API Key：用于多平台游戏搜索、封面、类型、平台候选
```

IGDB 卡片：

```text
Twitch Client ID
Twitch Client Secret
Token 状态：未获取 / 有效 / 即将过期 / 获取失败
Token 过期时间
```

字段约束：

```text
Steam Web API Key：允许为空；保存时 trim；不做过度格式校验
SteamID64：允许为空；如填写，只允许 17 位左右数字字符串
RAWG API Key：允许为空；保存时 trim
IGDB Client ID / Secret：必须成对填写；只填一项时不允许保存为启用状态
```

#### 6.14.4 配置存储策略

`.env.local` 适合作为开发和部署兜底，但设置页要能在运行时修改配置，不能只依赖 `process.env`。建议新增本地配置表，保存用户在 UI 中填写的数据源配置。

推荐新增模型：

```text
IntegrationSetting
id
provider          steam / rawg / igdb
key               steamWebApiKey / steamId64 / rawgApiKey / igdbClientId / igdbClientSecret / igdbAccessToken
valueEncrypted    加密后的值
valuePreview      掩码预览，例如 abcd...wxyz
source            ui / env
lastTestedAt
lastStatus        ok / missing / invalid / failed
lastErrorType     CONFIG_MISSING / UNAUTHORIZED / RATE_LIMITED / NETWORK_TIMEOUT / PROVIDER_UNAVAILABLE / INVALID_RESPONSE
lastErrorMessage  面向用户的短错误
expiresAt         token 过期时间，仅 IGDB token
createdAt
updatedAt
```

密钥处理：

```text
优先读取 UI 保存的配置。
如果 UI 未配置，则读取 .env.local。
如果 .env.local 存在同名配置，设置页显示“来自环境变量”，默认不可编辑，只允许复制到本地配置或使用环境变量。
```

安全建议：

```text
valueEncrypted 使用 AES-GCM 加密。
加密 key 来源优先级：SEESUM_SECRET_KEY -> 本地生成 data/seesum-secret.key。
如果没有加密 key，不保存明文密钥，初始化时生成本地 key 文件。
日志中永远不输出完整 key、secret、token。
导出 JSON 默认不包含 API Key；如未来需要完整迁移，单独提供“包含本地密钥配置”的显式选项。
```

本地优先说明：

- 这些 Key 只保存在用户本机。
- SeeSum 不提供云端代理，也不收集外部 API Key。
- 删除配置后，后续搜索自动降级到仍可用的数据源和手动录入。

#### 6.14.5 配置读取优先级

新增 `GameIntegrationConfigService`：

```text
src/lib/game-metadata/integration-config-service.ts
```

读取顺序：

```text
1. IntegrationSetting 中用户保存的 UI 配置
2. process.env 中的环境变量配置
3. 默认空配置
```

返回给 provider 的结构保持现有 `GameMetadataConfig`：

```ts
type GameMetadataConfig = {
  steamWebApiKey: string | null;
  defaultSteamId64: string | null;
  rawgApiKey: string | null;
  igdbClientId: string | null;
  igdbClientSecret: string | null;
};
```

返回给前端的状态结构必须脱敏：

```ts
type GameIntegrationProviderView = {
  provider: "steam" | "rawg" | "igdb";
  enabled: boolean;
  configured: boolean;
  source: "ui" | "env" | "mixed" | "none";
  status: "ok" | "missing" | "invalid" | "failed" | "untested";
  lastTestedAt?: string | null;
  lastErrorMessage?: string | null;
  fields: Array<{
    key: string;
    configured: boolean;
    preview?: string | null;
    source: "ui" | "env" | "none";
  }>;
};
```

#### 6.14.6 设置页 API 路由

建议新增：

```text
GET    /api/settings/game-integrations
PUT    /api/settings/game-integrations/[provider]
DELETE /api/settings/game-integrations/[provider]
POST   /api/settings/game-integrations/[provider]/test
POST   /api/settings/game-integrations/igdb/refresh-token
```

接口职责：

```text
GET
返回三个数据源的脱敏配置、状态、最后测试结果。

PUT steam
保存 steamWebApiKey、defaultSteamId64。允许只保存 SteamID64。

PUT rawg
保存 rawgApiKey。

PUT igdb
保存 igdbClientId、igdbClientSecret，并清空旧 access token，等待重新测试或刷新。

DELETE provider
清除该 provider 的 UI 配置，不删除 .env.local。

POST provider/test
服务端调用对应 provider 的轻量测试接口，更新 lastStatus / lastTestedAt / lastError。

POST igdb/refresh-token
手动刷新 IGDB token，成功后记录 expiresAt。
```

测试连接策略：

```text
Steam：如果有 Web API Key + SteamID64，调用 GetOwnedGames?include_played_free_games=1&format=json；如果只有 Key，则调用轻量 ISteamUserStats 或仅标记 Key 已配置但 SteamID 未测试。
RAWG：请求 /api/games?search=zelda&page_size=1。
IGDB：先刷新 Twitch token，再请求 /v4/games limit 1。
```

返回错误统一转换为：

```text
CONFIG_MISSING
UNAUTHORIZED
RATE_LIMITED
NETWORK_TIMEOUT
PROVIDER_UNAVAILABLE
INVALID_RESPONSE
```

#### 6.14.7 设置页交互

基础交互：

```text
保存：仅保存当前卡片字段，不影响其它 provider。
测试连接：保存前可测试当前输入；如果测试成功，询问是否保存。
清除配置：使用 Confirm Dialog，不使用 alert。
重置为环境变量：删除 UI 配置后回落到 .env.local。
```

输入体验：

```text
密钥字段默认 type=password。
提供显示/隐藏图标按钮。
已保存字段显示 preview，例如 abcd••••wxyz。
用户重新聚焦输入框时，placeholder 显示“留空表示不修改”。
如果用户输入空值并保存，表示清除该字段。
```

状态文案：

```text
Steam Store：内置可用
Steam Web API：已配置，可导入 Steam 游戏库
RAWG：已配置，可用于多平台搜索
IGDB：已配置，token 有效至 2026-06-19 12:00
未配置：仍可手动录入，搜索会跳过该来源
测试失败：Key 无效或服务暂不可用
```

#### 6.14.8 与搜索和导入流程联动

`/api/games/providers/status` 可复用设置页配置状态，但字段更轻：

```text
source
enabled
reason
```

新增游戏 Drawer 中：

- 搜索来源标签显示启用状态。
- RAWG / IGDB 未配置时，不显示报错，只显示“未配置”。
- 点击“配置数据源”跳转 `/settings/game-integrations`。
- 从设置页返回后重新请求 `/api/games/providers/status`。

Steam 库导入中：

- 如果 Steam Web API Key 已配置但 SteamID64 未配置，导入 Drawer 要求用户临时输入 SteamID64。
- 如果设置页已有默认 SteamID64，导入时自动填入但允许覆盖。
- 导入不会保存临时 SteamID64，除非用户勾选“保存为默认 SteamID”。

#### 6.14.9 验收标准

- `/settings/game-integrations` 能展示 Steam、RAWG、IGDB 三个数据源状态。
- 用户可以保存、测试、清除每个数据源配置。
- 已保存密钥不会以明文返回到浏览器。
- `.env.local` 配置能被识别并显示为“来自环境变量”。
- UI 配置优先于环境变量；清除 UI 配置后自动回落到环境变量。
- IGDB 能在服务端刷新 token，浏览器拿不到 Client Secret 和 Access Token。
- API Key 无效、网络超时、限流时，状态卡显示明确但克制的错误说明。
- 游戏搜索在 RAWG / IGDB 未配置时仍可使用 Steam Store 或手动录入。
- 导出 JSON 默认不包含任何 API Key、Client Secret 或 Access Token。

### 6.15 数据源具体调用策略

#### Steam

v1 两条路径：

```text
搜索 / 元数据：Steam Store 候选搜索 + app details，作为默认体验。
可选库导入：Steam Web API GetOwnedGames，读取用户拥有游戏和 playtime。
```

Steam Web API 导入需要用户提供：

```text
Steam Web API Key
SteamID64
公开游戏详情，或使用与 API Key 关联的本人账号
```

导入限制：

- 只能导入 Steam 平台，`mediaFormat` 默认为 `Digital`。
- 游玩时长可写入 `playtimeMinutes`。
- 购买价格、购买日期通常拿不到，必须让用户补充。
- 隐私设置导致拿不到数据时，不视为错误，只显示解释。

#### RAWG

调用：

```text
GET https://api.rawg.io/api/games?key={RAWG_API_KEY}&search={query}&page_size=10
GET https://api.rawg.io/api/games/{id}?key={RAWG_API_KEY}
```

字段映射：

```text
name -> title
released -> releaseDate
background_image -> coverUrl / heroUrl
platforms[].platform.name -> platforms
genres[].name -> genres
stores[].store.name -> store candidates
playtime -> external average playtime，仅作参考，不写入用户 playtimeMinutes
```

#### IGDB

调用必须走服务端：

```text
POST https://id.twitch.tv/oauth2/token
POST https://api.igdb.com/v4/games
```

查询示例：

```text
search "zelda";
fields name,alternative_names.name,cover.image_id,first_release_date,platforms.name,genres.name,involved_companies.company.name,involved_companies.developer,involved_companies.publisher,summary,url;
limit 10;
```

字段映射：

```text
name -> title
alternative_names -> originalTitle candidates
first_release_date -> releaseDate
cover.image_id -> coverUrl，拼接 IGDB 图片 URL
platforms.name -> platforms
genres.name -> genres
involved_companies developer/publisher -> developers / publishers
summary -> description
url -> storeUrl / external url
```

IGDB 图片 URL：

```text
https://images.igdb.com/igdb/image/upload/t_cover_big/{image_id}.jpg
```

### 6.16 缓存、限流与重试

新增轻量缓存可避免反复打外部 API：

```text
GameMetadataCache
id
source
cacheKey
payload
expiresAt
createdAt
updatedAt
```

缓存策略：

```text
搜索结果缓存 24 小时。
详情结果缓存 7 天。
图片下载成功后长期使用本地路径。
用户手动编辑过的字段永远不被外部刷新覆盖，除非用户明确点击“用外部资料覆盖”。
```

限流策略：

```text
同一次搜索每个 provider 最多 1 个请求。
整体搜索超时 8 秒。
IGDB 限制并发，最多 4 req/s，最多 8 个打开请求。
遇到 429 按 Retry-After 或指数退避。
```

### 6.17 错误处理与观测

错误类型：

```text
CONFIG_MISSING       未配置 API Key
NETWORK_TIMEOUT      网络超时
RATE_LIMITED         被限流
UNAUTHORIZED         Key 无效或过期
PROVIDER_UNAVAILABLE 数据源不可用
INVALID_RESPONSE     响应结构异常
```

UI 呈现：

```text
有其它来源结果：静默降级，仅在结果底部显示“部分来源暂不可用”。
全部失败：显示“暂时无法搜索外部资料，可继续手动录入”。
配置缺失：在来源标签旁显示“未配置”，不弹出阻断式错误。
```

日志：

- 开发环境可输出 provider、耗时、结果数、错误类型。
- 不记录 API Key、Access Token、完整请求 URL 中的 key 参数。
- 用户输入 query 可以记录长度和 hash，不记录原文，保护隐私。

### 6.18 测试计划

单元测试：

```text
normalizeTitle
mergeCandidates
scoreCandidate
mapRawgGameToCandidate
mapIgdbGameToCandidate
mapSteamGameToCandidate
isSafeImageUrl
```

服务测试：

```text
某个 provider 失败时，其它 provider 结果仍返回。
重复 externalId 会被合并。
同一游戏不同平台 / 不同载体允许并存。
API Key 缺失时 provider.enabled() 返回 false。
429 / timeout 会转换成统一错误类型。
```

集成验证：

```text
无 API Key：手动录入可用，Steam 默认搜索可用或优雅失败。
RAWG Key：搜索能返回多平台候选。
IGDB Key：服务端能换 token，并完成搜索。
Steam Web API Key + SteamID：能导入拥有游戏和 playtime。
```

### 6.19 官方资料参考

- Steam Web API: https://developer.valvesoftware.com/wiki/Steam_Web_API
- RAWG API: https://rawg.io/apidocs
- RAWG Authentication: https://rawg.readme.io/reference/authentication
- IGDB API: https://api-docs.igdb.com/

---

## 7. 页面设计

### 7.1 游戏库列表页

路径：`/games`

顶部概览：

```text
游戏总数
总投入
已通关
积压未玩
平均每小时成本
```

筛选：

```text
搜索
平台
状态
购买商店
载体：数字版 / 卡带 / 光盘 / 订阅库 / 礼物
类型
标签
区服
```

视图：

```text
封面网格
紧凑列表
按平台分组
按状态分组
```

卡片信息：

```text
封面
名称
平台 badge
载体 badge
状态 badge
购买价
游玩时长
每小时成本
最近游玩 / 购买日期
```

右键菜单复用 `useContextMenu()`：

```text
查看详情
编辑
标记为在玩
标记为已通关
卖出卡带 / 光盘（仅实体载体）
归档
删除
```

### 7.2 新增游戏 Drawer

入口：

```text
新增游戏
搜索导入
手动录入
```

搜索导入流程：

```text
1. 输入游戏名。
2. 显示搜索结果列表：封面、标题、年份、平台、数据源。
3. 用户选择候选。
4. 自动填入基础资料。
5. 用户补充购买信息：平台、载体、购买价、购买日期、商店、区服。
6. 如果平台是 Switch / PlayStation / Xbox，必须选择数字版、卡带或光盘。
7. 保存。
```

手动录入字段：

```text
游戏名称
平台
载体：数字版 / 卡带 / 光盘 / 订阅库 / 礼物
状态
购买价
购买日期
购买商店
封面上传
备注
```

日期控件必须使用 `DatePicker`，下拉选择使用 `CustomSelect`。

### 7.3 游戏详情页

结构参考资产详情页和订阅详情页，但使用游戏语义。

Hero 区：

```text
封面
游戏名称
平台 / 区服 / 载体
状态
编辑 / 上传封面 / 卖出卡带或光盘 / 删除
```

指标区：

```text
总投入
游玩时长
每小时成本
持有天数
```

Tab：

```text
概览
成本分析
DLC 与追加内容
游玩记录（v2）
附件
备注
```

概览内容：

```text
开发商 / 发行商
发售日期
类型
购买信息
外部链接
最近游玩
用户评分
保留意愿
```

成本分析：

```text
本体价格
DLC / 扩展内容投入
总投入
按持有天数摊薄的日均成本
按游玩时长摊薄的每小时成本
```

实体版游戏可额外显示：

```text
是否已卖出
卖出日期
卖出价格
卖出渠道
回血金额
真实成本 = 总投入 - 卖出价格
```

---

## 8. 统计与洞察

### 8.1 首页总览

首页不应把游戏购买金额合入“当前持有资产总额”。建议新增一个独立区块或右侧洞察项：

```text
游戏库：共 X 款，总投入 ¥Y，已通关 Z 款
```

今日洞悉只展示客观、明确、时间敏感事项。游戏相关可进入首页洞悉的内容：

```text
愿望单游戏今日发售（需要用户手动维护 releaseDate）
预购游戏即将发售
实体游戏保管提醒（如果用户创建了提醒）
```

不应展示主观建议：

```text
你应该少买游戏
这款游戏不值得
你已经太久没玩了
```

### 8.2 趋势分析新增“游戏”Tab

当前趋势分析已有资产维度，建议扩展为：

```text
资产
订阅
游戏
```

游戏 Tab 指标：

```text
游戏总投入
本年游戏支出
游戏数量
已通关数量
积压未玩数量
平均每小时成本
```

图表：

```text
游戏投入趋势：按月累计或按月新增
平台分布：Steam / Switch / PS / Xbox / Epic / GOG / 实体
状态分布：未开始 / 在玩 / 已通关 / 弃坑 / 归档
类型分布：RPG / Action / Strategy / Indie 等
```

排行：

```text
投入最高游戏
每小时成本最高游戏
游玩时长最高游戏
DLC 投入最高游戏
最近购买游戏
```

### 8.3 游戏洞察页或游戏库顶部洞察

可在 `/games` 顶部或右侧显示更轻量的客观摘要：

```text
本月新增 X 款游戏，投入 ¥Y
当前在玩 X 款
已拥有未开始 X 款
Steam 平台投入最高，占游戏总投入 X%
```

这些都属于事实型信息，符合 SeeSum 的语气。

---

## 9. 成本规则

### 总投入

```text
游戏总投入 = 本体购买价 + 已计入成本的 DLC / 扩展内容 / 内购 / 升级包
```

### 卡带 / 光盘真实成本

```text
回血金额 = 卖出价格
真实成本 = 游戏总投入 - 卖出价格
```

仅当 `mediaFormat = Cartridge` 或 `mediaFormat = Disc`，且状态为 `SOLD` 时展示。

卖出行为应与实物资产“卖出”保持同一套语义：

```text
记录卖出日期
记录卖出价格
可选记录卖出渠道
状态切换为 SOLD
成本分析中展示真实成本和回血金额
```

数字版游戏、订阅库游戏、礼物和借用游戏不显示卖出入口。

### 每小时成本

```text
每小时成本 = 游戏总投入 / 游玩小时数
```

当游玩时长为空或为 0 时，不显示 `Infinity` 或 `NaN`，展示：

```text
暂无游玩时长
```

### 日均成本

```text
日均成本 = 游戏总投入 / 持有天数
```

持有天数复用 `heldDays(...)` 语义，至少 1 天。

### 订阅库游戏

如果游戏来自 Game Pass、PS Plus、NSO、Apple Arcade 等订阅库：

```text
mediaFormat = SubscriptionIncluded
price = 0 或手动填写单独购买成本
不自动把订阅费用拆分到每款游戏
```

原因：订阅费用已经在订阅服务模块统计，自动拆分会制造重复计算和口径争议。

---

## 10. 与现有模块的关系

### 与实物资产

游戏不进入 `/assets` 默认列表，不计入实物资产总额。

实体卡带、光盘、限定版可以在游戏模型中通过 `mediaFormat = Cartridge` 或 `mediaFormat = Disc` 表达，不需要同时创建一条实物资产，避免重复统计。

### 与订阅服务

Game Pass、PS Plus、Nintendo Switch Online 等会员仍然是订阅服务。

订阅库里玩到的游戏可以作为 `SubscriptionIncluded` 游戏记录，但价格默认为 0，不重复计入周期性订阅支出。

### 与分类和标签

游戏可以使用独立平台字段和类型字段，不强依赖现有 Category。

标签可以复用现有 Tag，也可以在 UI 上允许筛选：

```text
多人
本地合作
剧情
短流程
高难度
适合掌机
亲友同乐
```

如果复用现有 Tag，需要注意不要让游戏标签污染实物资产标签管理体验。可在 Tag 上增加 scope：

```text
asset / subscription / game / all
```

这属于后续模型优化，可作为 v2。

### 与提醒中心

可新增提醒类型：

```text
GAME_RELEASE
GAME_PREORDER_RELEASE
GAME_CUSTOM
```

v1 也可以先不改 ReminderType，只使用 CUSTOM 提醒关联游戏。若要系统生成“即将发售”，需要 Reminder 支持 gameId 或通用 polymorphic relation。

---

## 11. 数据库与工程建议

### 不建议方案

```text
在 Asset 上新增 isGame、gamePlatform、gameStatus、playtime、developer、publisher、externalGameId 等字段。
```

原因：

- Asset God Model 已是已知架构风险。
- 游戏字段会进一步污染实物资产和订阅查询。
- 游戏列表、游戏详情、游戏洞察都有独立语义，不需要强行套资产模型。

### 推荐方案

新增独立 Prisma 模型：

```text
Game
GameAddOn
GameExternalLink
GameAttachment 或复用 Attachment 的通用化版本
GameTag 或通用 Tag 作用域
```

如果短期要降低改造量，可以先做最小独立模型：

```text
Game
GameAddOn
GameExternalLink
```

附件 v1 可以暂缓，或新增简单的 `GameAttachment`，避免大改现有 `Attachment.assetId`。

### 初始化脚本同步

修改 Prisma Schema 时必须同步：

```text
prisma/init-db.cjs
prisma/init-db.ts
```

新增表需要同时写 `CREATE TABLE` 和必要索引。SQLite 迁移优先使用可空字段或安全默认值。

### API 建议

```text
GET    /api/games
POST   /api/games
GET    /api/games/[id]
PATCH  /api/games/[id]
DELETE /api/games/[id]

GET    /api/games/search?q=...&platform=...
GET    /api/games/providers/status
GET    /api/settings/game-integrations
PUT    /api/settings/game-integrations/[provider]
DELETE /api/settings/game-integrations/[provider]
POST   /api/settings/game-integrations/[provider]/test
POST   /api/settings/game-integrations/igdb/refresh-token
POST   /api/games/import-candidate
POST   /api/games/import/steam-owned
POST   /api/games/[id]/sync-metadata
POST   /api/games/[id]/cover/retry

POST   /api/games/[id]/addons
PATCH  /api/games/[id]/addons/[addonId]
DELETE /api/games/[id]/addons/[addonId]
```

API 路由保持薄层，业务逻辑进入：

```text
src/lib/game-service.ts
src/lib/game-metadata/service.ts
src/lib/game-metadata/integration-config-service.ts
src/lib/game-metadata/providers/steam.ts
src/lib/game-metadata/providers/rawg.ts
src/lib/game-metadata/providers/igdb.ts
src/lib/game-cost.ts
src/lib/game-metrics.ts
```

如果后续做 features 目录，可迁移到：

```text
src/features/games/services
src/features/games/components
src/features/games/hooks
```

### 外部请求与缓存

游戏搜索涉及网络请求，需要考虑本地优先和失败降级：

```text
没有 API Key 时仍可手动录入。
搜索失败只提示，不阻断手动保存。
图片下载失败时保留远程 URL 或使用默认封面占位。
外部元数据保存 source / externalId / lastSyncedAt，避免每次打开详情都请求外部接口。
```

---

## 12. MVP 范围

### v1 必须有

- 游戏库列表页 `/games`。
- 新增 / 编辑 / 删除游戏。
- 手动录入游戏基础信息。
- Steam 搜索导入基础资料和封面。
- 游戏封面本地保存或缓存。
- 平台、状态、载体、购买信息、游玩时长、用户评分。
- DLC / 追加内容记录，并支持是否计入总成本。
- 游戏详情页。
- 游戏成本计算：总投入、日均成本、每小时成本。
- 趋势分析新增游戏 Tab。
- 首页或游戏库顶部展示游戏库摘要。

### v1 可以没有

- Steam 账号库同步。
- Switch / PSN / Xbox 账号同步。
- 成就同步。
- 精确游玩 session。
- 价格史追踪。
- 愿望单价格提醒。
- 批量 CSV 导入。

### v2 候选

- RAWG / IGDB 可配置数据源。
- 批量导入 Steam 已拥有游戏，用户提供 Steam API Key 和公开 SteamID。
- 游戏愿望单。
- 发售日提醒。
- 游戏游玩记录 session。
- 平台账号配置页。
- 游戏标签作用域。
- 游戏时间线事件：购买、开始、通关、归档、卖出。
- CSV / JSON 导入导出。

---

## 13. 验收标准

### 录入

- 用户可以在无网络或无 API Key 情况下手动新增游戏。
- 用户可以通过 Steam 搜索选择游戏，并自动填入名称、封面、发行商、开发商、发售日期、类型。
- 搜索失败不会导致新增 Drawer 崩溃。
- 重复录入同一平台同一游戏时有轻量提示。

### 列表

- `/games` 能按搜索、平台、状态、载体筛选。
- 列表请求使用轻量字段，不默认携带 DLC、附件等增长型数组。
- 快速切换筛选不会出现旧响应覆盖新状态。

### 详情

- 游戏详情页能展示封面、购买信息、成本指标、DLC、备注。
- 修改 DLC 后，详情页总投入、日均成本、每小时成本同步刷新。
- 游玩时长为 0 时不出现 NaN / Infinity。
- Switch / PlayStation / Xbox 游戏保存前必须明确载体是数字版、卡带或光盘。
- 卡带 / 光盘游戏可以执行卖出操作，保存卖出日期、卖出价格和可选卖出渠道，并在成本分析中展示真实成本。
- 数字版、订阅库、礼物和借用游戏不显示卖出入口。

### 统计

- 趋势分析游戏 Tab 能展示游戏投入趋势、平台分布、状态分布和排行。
- 游戏支出不计入实物资产总额。
- 订阅库游戏不重复计入订阅费用。

### 视觉

- 页面保持 SeeSum 桌面优先的克制风格。
- 游戏封面可以成为信息主体，但不使用高饱和电竞风背景。
- 暗色模式下卡片、筛选、Drawer、图表 tooltip 仍使用主题 token。

---

## 14. 开放问题

1. 游戏是否需要和现有 Category / Tag 共用一套管理，还是先做独立平台与类型字段？
2. 封面图片是否必须下载到本地，还是允许远程 URL 缓存？本地优先更符合 SeeSum，但实现成本更高。
3. Steam 搜索是否接受使用非正式接口？如果追求稳定，是否要求用户配置 Steam Web API Key？
4. 实体游戏是否需要位置字段，例如“书架 / 客厅 / 收纳盒”？如果需要，是否复用 Location？
5. 游戏愿望单是否属于游戏管理 v1，还是等 v2 与价格提醒一起做？
6. 游戏是否参与时间线？如果参与，购买、开始、通关、卖出这些事件是否需要新的 Timeline 类型？

---

## 15. 建议实施顺序

### 第一阶段：产品闭环

```text
独立 Game 模型
手动新增 / 编辑 / 删除
游戏库列表
游戏详情
基础成本计算
```

### 第二阶段：自动补全

```text
Steam 搜索
封面下载 / 缓存
外部链接映射
元数据刷新
```

### 第三阶段：统计洞察

```text
游戏 metrics
趋势分析游戏 Tab
首页游戏摘要
平台 / 状态 / 成本排行
```

### 第四阶段：高级管理

```text
RAWG / IGDB 数据源配置
愿望单与发售提醒
批量导入
游玩 session
时间线集成
```

---

## 16. 一句话结论

游戏管理应该成为 SeeSum 的第三个独立资产域：它复用 SeeSum 的成本、状态、附件、提醒和洞察方法，但不继续加重 `Asset` 模型负担；v1 先做“手动可靠 + Steam 搜索补全 + 游戏专属统计”，后续再扩展多平台数据源和批量同步。








