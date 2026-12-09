# 通过 AI agent 管理 SeeSum 资产

SeeSum 提供 `/api/mcp`，采用官方 TypeScript SDK 的无状态 Streamable HTTP 传输，并提供本地 stdio 桥接。用户在 AI 客户端中对话、上传照片或订单截图；agent 识别信息后调用工具，SeeSum 保存实物资产及图片。

**识图与抠图由接入的 agent 完成。** SeeSum 不内置大模型、不需要配置模型 API Key，也不会把普通上传当成抠图。agent 必须具备对应的视觉 / 图片编辑能力。图片处理服务的费用、数据处理方式由所选 AI 客户端决定。

## 启用

1. 运行 SeeSum（首次使用项目请先 `npm run setup`）。
2. 打开「设置 → AI 与 MCP」，选择是否启用只读模式，点击「开启 MCP」。
3. 页面会自动生成 64 位随机访问令牌，并提供 HTTP / stdio 客户端配置。令牌保存在本地 SQLite（AES-GCM 加密，默认只显示掩码），可以随时「显示令牌」、复制配置或「重新生成」。
4. 将配置添加到 AI 客户端即可。

开启、切换只读模式、轮换令牌和停用都会立即生效，不需要重启 SeeSum。停用会清除设置页中的配置；如果环境变量仍配置了 `SEESUM_MCP_TOKEN`，MCP 会继续按该变量生效。重新生成令牌后旧令牌立即失效。

未开启时 MCP 返回 503。所有 MCP 请求必须携带 `Authorization: Bearer <token>`，错误令牌返回 401。

### 使用环境变量（可选）

既有的 `.env.local` 配置继续有效，设置页保存的配置优先于环境变量。适合 Docker 或希望完全由部署环境管理的场景：

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

```dotenv
SEESUM_MCP_TOKEN=替换为至少32字符的随机令牌
SEESUM_MCP_READ_ONLY=false
```

令牌长度小于 32 视为未配置，修改环境变量后需要重启服务。Docker Compose 部署时，把这些变量放进 Compose 使用的 `.env`（不是 Next.js 的 `.env.local`）或启动命令的环境，再运行 `docker compose up -d --build`。Compose 已传递三个 `SEESUM_MCP_*` 配置。默认地址为 `http://127.0.0.1:3000/api/mcp`，请以实际映射端口为准。设置页生成的令牌保存在 SQLite 数据卷中，容器重建后仍然有效。

## HTTP 客户端

以下是支持 HTTP MCP 客户端的通用 JSON 示例；不同客户端的配置字段可能不同，以客户端文档为准：

```json
{
  "mcpServers": {
    "seesum": {
      "type": "http",
      "url": "http://127.0.0.1:9668/api/mcp",
      "headers": {
        "Authorization": "Bearer 替换为你的令牌"
      }
    }
  }
}
```

本实现采用手动配置 Bearer 令牌，未提供 OAuth 登录流程；客户端需要支持自定义请求头。服务与客户端在不同设备时，`127.0.0.1` 指向各自设备，应使用客户端可访问的 HTTPS 地址。服务端显式配置允许的地址：

```dotenv
SEESUM_MCP_ALLOWED_ORIGINS=https://assets.example.com
```

可用逗号分隔多个完整 origin（含协议及端口，不含路径）。默认允许 localhost、127.0.0.1 与 IPv6 回环地址；其他服务地址和跨源 Origin 必须在允许列表。当前不提供浏览器跨源 CORS 接入；AI agent 的服务端 HTTP 客户端不需要 CORS。

这只保护 MCP 路由。SeeSum 的其他页面与既有 API 沿用单用户本地部署模型，不能仅凭 MCP 令牌就把整个应用作为有登录保护的公网服务。

## 本地 stdio 客户端

与 SeeSum 在同一台电脑运行的客户端可使用桥接脚本。**SeeSum Web 服务必须先运行。** 桥接通过 HTTP 调用同一 MCP 路由，不另开数据库连接，权限与只读模式由 Web 服务统一控制。

```json
{
  "mcpServers": {
    "seesum": {
      "command": "node",
      "args": ["/你的项目绝对路径/SeeSum/scripts/mcp-stdio.mjs"],
      "env": {
        "SEESUM_MCP_URL": "http://127.0.0.1:9668/api/mcp",
        "SEESUM_MCP_TOKEN": "替换为你的令牌"
      }
    }
  }
}
```

无需设置客户端工作目录。若桌面客户端找不到 Node，请将 `command` 改为支持的 Node 可执行文件绝对路径（推荐 Node 24）。脚本的标准输出只用于 MCP JSON-RPC；日志写入标准错误。避免将会输出 npm 横幅的命令直接配置成 stdio 服务。

Docker 部署优先使用 HTTP 连接。若在宿主机运行 stdio 桥接，应将设置页配置里的容器脚本路径（如 `/app/scripts/mcp-stdio.mjs`）替换为宿主机项目中该脚本的绝对路径，并使用映射后的服务端口；桥接脚本所需 npm 依赖也必须已安装在宿主机项目中。

桥接额外提供 `seesum_upload_local_image`：读取 agent 所在电脑上的绝对文件路径，上传照片或 agent 生成的透明 PNG。远程 HTTP 服务不接受本地文件路径，也不能读取客户端电脑文件。

## 工具

| 工具 | 功能 |
| --- | --- |
| `seesum_list_assets` | 分页搜索资产名称、编号和序列号，可按状态、分类和位置过滤；每页最多 100 条 |
| `seesum_get_asset` | 读取资产字段、分类/位置/标签、成本合计与最近 50 条附件索引 |
| `seesum_get_metadata` | 获取可用分类、位置树与标签的真实 ID |
| `seesum_get_overview` | 读取资产与订阅总览：数量、状态、总投入、卖出回收、净投入、分类分布与活跃订阅年化支出 |
| `seesum_list_subscriptions` | 分页列出订阅服务，可按名称搜索或订阅状态筛选，返回状态、下次续费与年化/月化估算 |
| `seesum_get_subscription` | 读取单个订阅的详情、最近 24 条账单、下次付款与累计已付 |
| `seesum_read_image` | 返回 MCP 图片内容；传 attachmentId 读取原始附件，不传则读取当前封面 |
| `seesum_create_asset` | 从已核对的信息创建资产，默认只预览 |
| `seesum_update_asset` | 局部修改资产，默认只预览，必须提供 expectedUpdatedAt |
| `seesum_upload_image` | 上传纯 base64 或公开 HTTP(S) 图片 URL，保存为附件，可选设为封面 |
| `seesum_trash_asset` | 默认预览，实际操作将资产移入回收站 |
| `seesum_upload_local_image` | 仅本地 stdio 桥接可用，上传本地图片文件 |

另提供 `seesum://guide/assets` 工作流资源和 `manage-asset` 提示模板。订阅工具只读，成本口径复用 `estimateSubscriptionCosts` 与订阅状态规则；订阅写入和游戏管理仍需在对应页面完成。

`SEESUM_MCP_READ_ONLY=true` 或设置页开启只读时，只暴露 7 个读取工具；写入及本地文件上传工具不可用。**只读仍允许读取资产图片和订阅账单。**

## 对话流程

### 图片建档

向支持视觉的 AI agent 上传照片或订单截图：

> 根据这张订单截图创建资产，先核对名称、金额和购买日期，不确定的字段留空。

agent 读取元数据，识别有证据的信息，调用 `seesum_create_asset` 预览。用户表达保存意图后，传 `dryRun: false` 创建。拿到资产 ID 和 `updatedAt` 后，可通过图片上传工具保存原照片或订单截图。

如果客户端只把图片作为视觉输入、未向 agent 暴露文件字节或路径，它仍能识图建档；要保存原图，需要客户端提供图片 URL、base64，或在本地桥接中提供图片文件路径。

### 局部修改

> 把书房显示器的位置改到客厅，其他信息不变。

agent 搜索并读取唯一资产、查询位置 ID，然后只发送要修改的字段：

```json
{
  "assetId": "从详情获取的ID",
  "expectedUpdatedAt": "2026-12-08T02:00:00.000Z",
  "changes": { "locationId": "从元数据获取的位置ID" },
  "dryRun": true
}
```

预览不写入数据库。实际修改设置 `dryRun: false`。未传字段保留原值；`null` 清空允许为空的字段，`tagIds: []` 清空标签。维护记录、附加项、附件和提醒不会因普通字段修改而被重建或删除。

`expectedUpdatedAt` 必须取自最近一次读取或成功写入的响应。发生冲突时重新读取核对，不自动覆盖。卖出必须有卖出日期及价格（允许 0），退役和丢失必须有相应日期。日期使用有效的 `YYYY-MM-DD`。

### 抠图并设置封面

> 读取这件资产的原图，保留物品主体、去掉背景，存为透明 PNG 并设为封面。

1. agent 读取详情，从附件索引选择原始照片并调用 `seesum_read_image`；图片内容最大边缩放至 1600 像素供视觉使用，磁盘原图保留。
2. agent 调用自己的图片编辑能力，完成抠图并输出透明 PNG。
3. 重新读取资产版本；通过 `seesum_upload_image` 或本地 `seesum_upload_local_image` 回传结果，设置 `setAsCover: true`。
4. SeeSum 保留透明通道，保存为图片附件，并生成沿用现有视觉风格的贴纸缩略图。旧图片保留，新封面在重新进入或刷新页面后显示。

图片上限为 10 MiB，支持静态 PNG、JPEG、WebP、AVIF、HEIF（具体解码能力依赖 Sharp 安装）；拒绝 SVG、动画和超过 4000 万像素的输入。图片经解码后重新编码为 PNG，编码后也需满足 10 MiB。URL 使用已有远程地址安全校验及 15 秒超时；不支持内网地址。HTTP 请求体上限为 16 MiB，以容纳 base64。

上传只保存图片，默认不更换封面。`setAsCover: true` 必须来自明确的用户意图。上传会更新资产版本并返回新的 `updatedAt`。资产原图和处理结果作为独立附件保存，后续可以继续读取或重新编辑。

## 验证与实现位置

```sh
npx tsc --noEmit
npx tsx --test src/lib/mcp/mcp.test.ts
npm run test:unit
```

MCP 测试使用 OS 临时目录中的独立 SQLite 数据库，验证预览、局部更新、成本口径、并发冲突、回收站/订阅保护、认证、只读模式、透明图片和真实 SDK 的 HTTP / stdio 调用；不会写入日常使用的数据库。

- 路由：`src/app/api/mcp/route.ts`
- 运行时配置（设置页持久化 + env 回退）：`src/lib/mcp/config.ts`
- 设置接口：`src/app/api/settings/mcp/route.ts`
- 校验、资产服务、订阅读取、总览、图片、认证、工具注册：`src/lib/mcp/`
- 本地桥接：`scripts/mcp-stdio.mjs`
- 设置页：`/settings/mcp`

协议参考：[MCP TypeScript SDK 服务端文档](https://ts.sdk.modelcontextprotocol.io/server)。本实现不使用旧版 HTTP+SSE 传输。
