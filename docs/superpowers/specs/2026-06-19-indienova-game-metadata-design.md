# indienova 游戏资料刮削设计

## 目标

将 indienova GameDB 接入 SeeSum 游戏管理，作为无需 API Key、面向中文用户的默认游戏资料源。用户搜索游戏并选择候选后，系统按需读取详情，自动填写游戏名称、原名、发售日期、平台、类型、开发商、发行商、简介和图片；保存时继续使用现有本地封面缓存机制。

## 范围

本次实现包括：

- 新增 `indienova` 游戏元数据 Provider。
- 使用 indienova 的搜索建议接口获取候选游戏。
- 用户选择候选时获取并解析游戏详情页。
- 将详情归一化为现有 `NormalizedGameCandidate`。
- 保存游戏时下载并缓存 indienova 封面。
- 在搜索结果、数据源状态与相关说明中展示 indienova。
- 为搜索响应解析、详情页解析和 Provider 降级行为增加测试。

本次不包括：

- 批量抓取或镜像 indienova GameDB。
- 抓取用户评论、评分、相关文章和购买价格。
- 自动同步整个本地游戏库。
- 删除 Steam、RAWG 或 IGDB 支持。
- 新增需要用户配置的 indienova 设置项。

## 数据源优先级

indienova 是默认启用的中文多平台数据源，与 Steam Store 并行搜索。RAWG 和 IGDB 在用户完成配置后继续参与搜索。

候选仍由现有合并和评分逻辑统一排序。对于中文查询，indienova 的中文标题和别名通常会获得更高匹配度；对于 Steam 游戏，Steam 候选仍可通过平台适配评分保持竞争力。

## 搜索流程

1. 用户在“搜索导入游戏”抽屉输入至少两个字符。
2. `GameMetadataService` 并行调用已启用的 Provider。
3. indienova Provider 请求：

   `GET https://indienova.com/get/gameDBName?query={关键词}`

4. 请求携带正常的 `User-Agent`、`Accept: application/json`、`Referer: https://indienova.com/gamedb` 和 `X-Requested-With: XMLHttpRequest`。
5. Provider 解析响应中的：

   - `slug`：作为 `externalId`
   - 英文或原始标题
   - 年份
   - 中文标题
   - 缩略图 URL

6. 搜索阶段只返回轻量候选，不抓取每个详情页。
7. 搜索结果继续使用现有 24 小时缓存，减少重复请求。

indienova 搜索不可用、超时或响应格式变化时，Provider 返回错误或空结果，Steam、RAWG、IGDB 的结果仍可正常显示。

## 详情刮削

Provider 的 `getDetails(slug)` 请求：

`GET https://indienova.com/game/{slug}`

详情解析放在独立纯函数模块中，避免网络请求与 HTML 规则耦合，并方便使用固定 HTML 样本测试。

提取字段：

| SeeSum 字段 | indienova 页面来源 |
| --- | --- |
| `title` | 页面主标题中的中文名；缺失时使用原名 |
| `originalTitle` | 页面主标题中的外文原名 |
| `releaseDate` | 标题区 ISO 日期 |
| `platforms` | 平台或发行信息区域 |
| `genres` | 简介页签中的“类型” |
| `developers` | “开发／发行”区域；标题区厂商作为回退 |
| `publishers` | “开发／发行”区域 |
| `description` | 简介页签中的简介正文 |
| `coverUrl` | 主封面图片 |
| `heroUrl` | 页面背景图或第一张截图 |
| `storeUrl` | indienova 游戏详情页 URL |

页面可能缺少部分字段。解析器只返回明确识别到的数据，不根据页面位置猜测未知值。日期统一转换为 `YYYY-MM-DD` 或现有候选可接受的 ISO 字符串。

## 候选选择与自动填写

当前搜索抽屉在选中候选后主要使用搜索快照。为获得完整资料，选中候选时增加详情加载步骤：

1. 前端把候选的 `source` 和 `externalId` 发送给服务端详情接口。
2. 服务端调用 `GameMetadataService.getDetails(...)`。
3. 详情接口返回归一化候选。
4. 前端用详情覆盖搜索阶段的轻量候选并进入购买信息确认界面。
5. 详情请求失败时，保留搜索候选继续填写，不阻断手动补充和保存。

详情使用现有 7 天缓存。

## 封面下载

indienova 候选保存后继续经过现有 `cacheGameCover(...)` 流程：

- 校验远程 URL 与 DNS，防止 SSRF。
- 限制图片类型和大小。
- 下载原图并生成游戏封面缩略图。
- 缓存成功后优先使用本地路径。
- 下载失败不影响游戏记录保存，并保留远程 `coverUrl` 供重试。

允许的图片主机不写成硬编码白名单；继续使用现有通用安全 URL 校验，以兼容 `hive.indienova.com`、`assets.indienova.com` 及页面中可能引用的上游图片 CDN。

## 类型与界面

`GameMetadataSource` 增加 `"indienova"`。所有穷举映射同步增加中文展示名 `indienova`，包括：

- 搜索候选来源标签
- Provider 状态接口
- 游戏数据源设置页说明
- 错误信息与缓存键

indienova 永远启用且无需配置，因此设置页只显示“内置可用”的说明，不展示密钥输入表单。

## 请求约束

- 搜索和详情请求分别设置约 6 秒超时。
- 只响应用户主动搜索或选择，不后台遍历页面。
- 复用现有搜索和详情缓存。
- 每次搜索只调用一次建议接口。
- 不并发抓取候选详情。
- 使用稳定、诚实的 SeeSum User-Agent，不伪装搜索引擎。
- HTML 解析不执行页面脚本。

## 错误处理

- 网络超时：记为 Provider 超时，其他来源继续工作。
- HTTP 403/429：按未授权或限流分类并降级。
- 搜索 JSON 格式异常：返回 `INVALID_RESPONSE`。
- 详情页面 404：返回 `null`。
- 页面结构缺少单个字段：保留其他已解析字段。
- 封面下载失败：游戏仍保存，并允许使用现有“重试封面”操作。

## 测试

测试以纯解析逻辑为核心，避免测试依赖 indienova 实时在线状态：

- 搜索建议字符串能解析出中文名、原名、年份、slug 和封面。
- 缺失中文名或图片时仍生成有效候选。
- 详情 HTML 能提取核心字段和图片。
- 缺少部分详情区块时不会抛异常。
- Provider 使用正确 URL、请求头和超时信号。
- 服务层状态包含默认启用的 `indienova`。
- 详情获取失败时返回 `null`，不影响其他 Provider。

完成后运行相关测试、`npx tsc --noEmit` 和 `npm run build`。执行生产构建前不依赖正在运行的开发页面；若本地开发服务已启动，构建后需要重启开发服务再做浏览器验证。

## 验收标准

- 未配置 RAWG/IGDB 时，中文游戏名仍能搜索到多平台候选。
- 选择 indienova 候选后，确认表单自动带入可获得的完整游戏资料。
- 保存后封面被下载到本地并能在游戏列表和详情页显示。
- indienova 暂时不可用时，Steam 等其他来源仍可搜索。
- 不发生批量爬取，也不要求用户填写新的 API 配置。
