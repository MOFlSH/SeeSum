# 06. API 路由

> 全部位于 `src/app/api/**/route.ts`,遵循 Next.js 15 App Router 规范:`params` 改为 `Promise<{...}>`,需要 `await`。
> 写操作优先走 `SubscriptionService` 与 `prisma.$transaction`;**不要**在 route 里直接拼 Prisma 调用。

## 6.1 资产 `/api/assets`

### `GET /api/assets`

查询参数(全部可选,组合过滤):

| 参数 | 取值 | 说明 |
| :--- | :--- | :--- |
| `deleted` | `"true"` | 取已软删除(回收站)列表 |
| `subscription` | `"true" / "false"` | 限定实物资产/订阅 |
| `search` | 字符串 | 对 `name` 做 `contains` |
| `status` | `ACTIVE / RETIRED / SOLD / LOST` | 资产状态 |
| `categoryId` | id | 分类 |
| `tagId` | id | 标签(通过 `AssetTag` 中间表) |
| `locationId` | id | 位置,默认包含子位置(可通过 `includeLocationChildren=false` 关闭) |
| `billingCycle` | 枚举 | 订阅周期 |
| `autoRenew` | `"true" / "false"` | 订阅自动续费 |

实现要点:
- 位置筛选走 `descendantLocationIds` 一次性展开为 `in: ids`。
- `include` 列表由 `assetListInclude(subscription === "true")` 控制,订阅列表会附带 `reminders` 与最近一笔 paid 账单。
- 默认 `orderBy: { updatedAt: "desc" }`。

### `POST /api/assets`

请求体(JSON),关键字段:

```ts
{
  name, description?, status?, price, purchaseDate?, purchaseChannel?,
  orderNumber?, serialNumber?, warrantyExpireDate?, locationId?, categoryId?,
  coverImage?, notes?, soldDate?, soldPrice?, retiredDate?, lostDate?,
  isSubscription: boolean, billingCycle?, nextRenewalDate?, autoRenew?,
  targetType?, targetValue?, targetUnit?, targetDailyCost?,
  tagIds?: string[],
  maintenanceRecords?: Array<{ date, type, cost, includeInCost?, provider?, description? }>,
  addOns?: Array<{ name, type?, amount, purchaseDate?, purchaseChannel?, orderNumber?, includeInCost?, description? }>,
  renewalReminderDate?,
  paymentMethod?, serviceUrl?, manageUrl?, usageFrequency?, valueRating?, worthKeeping?,
  createInitialBill?: boolean
}
```

实现要点:
- `assetCode` 由 `nextAssetCode()` 生成 `SS-{YYYY}-{8位UUID}`。
- 通过 `buildInitialSubscriptionBill` 决定是否生成首笔 `paid` 账单(默认订阅首次创建时生成)。
- `targetDailyCost` 由 `targetDailyCostFromGoal` 推算(`DAILY_COST` 直接;`DAYS` 用 `totalCost / targetDays`)。
- `addOns` 写入时调用 `syncAddOnIncludeFlags` 同步 `includeInCost` 与 `included`。
- `tagIds` 走 `tags: { create: [...] }` 关联;`renewalReminderDate` 存在时创建 `SUBSCRIPTION_RENEWAL` 提醒。
- 返回包含完整关系(category、location、tags、maintenanceRecords、addOns、attachments、reminders)。

### `GET /api/assets/[id]`

返回 `assetDetailInclude()` 全量关系;找不到时 `404`。

### `PUT /api/assets/[id]`

整体更新。事务边界:
- 先 `tx.assetTag.deleteMany` + `tx.reminder.deleteMany`(`type = SUBSCRIPTION_RENEWAL`)再 `tx.asset.update`。
- 通过 `tagIds: { create }` 重建标签关联,可选地创建新续费提醒。
- 注: 维护记录/附加项是子资源,通常通过子路由增删,不在 PUT 里覆盖。

### `PATCH /api/assets/[id]`(action 模式)

通过 `body.action` 路由多种局部更新,所有动作走事务 + `updateMany` + `deletedAt` 状态保护:

| `action` | 行为 |
| :--- | :--- |
| `"trash"` | 设置 `deletedAt = now` |
| `"restore"` | 还原(清空 `deletedAt`) |
| `"status"` | 修改 `status`,值必须 ∈ `{ACTIVE, RETIRED, SOLD, LOST}` |
| `"targetDailyCost"` | 设置/清空 `targetDailyCost` + 同步 `targetType / targetValue / targetUnit`;校验 `> 0` 或 `null` |
| `"maintenance"` | 新增维护记录;不存在时抛 `ASSET_NOT_FOUND` |
| `"addon"` | 新增附加项;不存在时抛 `ASSET_NOT_FOUND` |
| `"cover"` | 修改 `coverImage` |

错误处理:
- `ASSET_NOT_FOUND` → `404`
- `UNSUPPORTED_ACTION` → `400`
- `targetDailyCost` 非法 → `400`

> 此 PATCH 已加入事务 + `updateMany` 状态保护,继续扩展 action 时,保持**输入校验、事务边界、deletedAt 条件**,不要退回到无事务的 `asset.update`。

### `DELETE /api/assets/[id]`

物理删除(谨慎使用);仅供"回收站永久清空"或脚本使用。

## 6.2 维护记录 `/api/assets/[id]/maintenance`

### `POST /api/assets/[id]/maintenance`

请求体: `{ date, type, cost, includeInCost?, provider?, description?, attachment? }`。
逻辑: 检查资产存在 → 写入维护记录 → 重新拉取资产详情并返回。

### `DELETE /api/assets/[id]/maintenance/[recordId]`

物理删除单条维护记录。

## 6.3 附加项 `/api/assets/[id]/addons`

### `POST /api/assets/[id]/addons`

请求体: `{ name, type?, amount, purchaseDate?, purchaseChannel?, orderNumber?, includeInCost?, description?, attachment? }`。
逻辑: 检查资产存在 → 写入附加项(同步 `included` 与 `includeInCost`)→ 重新拉取资产详情并返回。

### `DELETE /api/assets/[id]/addons/[addonId]`

物理删除单条附加项。

## 6.4 附件 `/api/assets/[id]/attachments/[attachmentId]`

### `DELETE`

物理删除附件记录(以及对应的 `uploads/` 文件)。

## 6.5 订阅 `/api/subscriptions/[id]`

> 所有写操作走 `SubscriptionService`,在事务中处理续费日期与提醒同步。

### `GET /api/subscriptions/[id]`

返回 `SubscriptionDTO`。内部先 `refreshRenewalDateFromPaidBillPeriods`,再 `mapToDTO`。
找不到 → `404`。

### `PUT /api/subscriptions/[id]`

请求体: `updateSubscriptionInputSchema`(name/description/price/currency/billingCycle/startDate/nextRenewalDate/autoRenew/provider/paymentMethod/serviceUrl/manageUrl/status/usageFrequency/valueRating/worthKeeping/notes/renewalReminderDate)。
返回: 更新后的 DTO。

### `DELETE /api/subscriptions/[id]`

软删除(`deletedAt = now`);订阅删除统一进回收站,避免用户误操作。

## 6.6 订阅账单 `/api/subscriptions/[id]/bills`

### `POST /api/subscriptions/[id]/bills`

请求体: `addBillInputSchema`({ billDate, amount, currency?, periodStart?, periodEnd?, status?, paymentMethod?, note? })。
服务侧: `SubscriptionService.addBill`:
1. 创建账单。
2. `resolveNextRenewalDateAfterBill` 推算 `nextRenewalDate`(优先 `periodEnd`,否则按 `autoRenew + cycle` 平移)。
3. 更新 `Asset.nextRenewalDate` 与 `price`。
4. `syncReminderDate` 同步 `SUBSCRIPTION_RENEWAL` 提醒。
5. 返回最新 DTO。

### `PATCH /api/subscriptions/[id]/bills/[billId]`

请求体: `updateBillInputSchema`。内部严格校验 `bill.assetId === subscriptionId`,写后 `refreshRenewalDateFromPaidBillPeriods`。

### `DELETE /api/subscriptions/[id]/bills/[billId]`

同上的归属校验,删除后 `refreshRenewalDateFromPaidBillPeriods`。

## 6.7 提醒 `/api/reminders/[id]`

### `PATCH`

更新 `status`(`OPEN/DONE/IGNORED`)或 `date` / `title`。

### `DELETE`

物理删除(通常用于 `CUSTOM` 提醒)。

## 6.8 回收站 `/api/trash`

### `GET /api/trash`

返回 `deletedAt != null` 的资产(含订阅)列表。

### `POST /api/trash/restore`

批量恢复(请求体携带 id 数组)。

### `PATCH /api/trash/[id]`

恢复 / 永久清空,通过 `body.action` 区分。

## 6.9 仪表盘 `/api/dashboard`

聚合首页数据(供非 RSC 调用)。内部即 `getDashboard()`。

## 6.10 位置 `/api/locations`

`GET` / `POST` / `PATCH` / `DELETE`,树形 CRUD;子树排序与路径在 `src/lib/locations.ts` 中处理。

## 6.11 分类与标签 `/api/taxonomy` `/api/meta`

- `taxonomy` 主要服务于 `/taxonomy` 大盘:分类禁用/启用、迁移资产、标签合并。
- `meta` 提供轻量的分类/标签元数据查询,供筛选栏/表单一次拉取。

## 6.12 导出 `/api/export`

导出全量数据(JSON / CSV),用于本地备份。

## 6.13 上传 `/api/upload`

通用上传接口,会把文件落到 `uploads/` 目录,返回相对路径(供 `Attachment.filePath` 存储)。
文件实际访问通过 `src/app/uploads/[...path]/route.ts` 路由直读。

## 6.14 错误约定

- 业务校验失败(资产不存在、状态非法): `400` / `404`。
- 事务中抛 `ASSET_NOT_FOUND` 等哨兵错误,被 route `catch` 映射为 JSON `{ error: ... }`。
- 订阅写操作若 Zod 校验失败会抛 `ZodError`,由 route `catch` 转换为 `500`;**注意:** 当前未对 Zod 错误做精细化返回(可作为后续改进)。

## 6.15 性能约定(与 AGENTS.md 一致)

- 列表 API 只 `include` 必要字段;完整关系在详情 API 中读取。
- 列表筛选必须支持 `AbortController` 取消。
- 元数据(分类/标签/位置)单独加载,不要跟随资产筛选反复拉取。
- 常用筛选字段已建索引;新增索引时同步更新两份 `init-db.*`。
