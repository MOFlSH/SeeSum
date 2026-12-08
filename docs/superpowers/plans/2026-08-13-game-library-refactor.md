# Game Library Refactor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild SeeSum's game module as a game-consumption and ownership ledger with one catalog record per game, multiple owned editions, a separate wishlist, complete add-on spending, 10-point ratings, and one shared statistics contract across `/games`, the dashboard, `/insights`, and `/timeline`.

**Architecture:** Replace the overloaded `Game` record with a catalog aggregate rooted at `Game`, with `GameOwnership`, `GameAddOn`, `GameWish`, and `GameExternalLink` as explicit children. Put validation, cost calculation, catalog operations, ownership actions, wishlist conversion, imports, and statistics in focused `src/lib/games/` modules; route handlers remain thin. Preserve the existing `src/lib/statistics/` DTO boundary and make every surface consume the same game-statistics pure function.

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript 5.8 strict mode, Prisma 7, SQLite through `@prisma/adapter-better-sqlite3`, Zod 3, Node test runner through `tsx --test`, Playwright with system Edge, existing SeeSum CSS and component primitives.

## Global Constraints

- Supported Node.js versions are `20.19+` in the 20 series, `22.12+` in the 22 series, or `24+`; Node.js 24 LTS remains recommended.
- Run `npm run check:node` before project scripts; after changing Node major versions run `npm run setup` or `npm run repair:native`.
- Do not run `npm run build` while relying on an active `next dev` page; a build refreshes `.next` and can invalidate the dev server's CSS assets.
- Update `prisma/schema.prisma`, `prisma/init-db.cjs`, and `prisma/init-db.ts` together for every schema or index change.
- Use `DatePicker` and `isoDate(...)` for editable dates; do not add native `<input type="date">`.
- Use `CustomSelect` for selects; do not add native `<select>` controls.
- Use semantic theme variables only; do not hard-code forest-green values or introduce layout changes as part of theme-only work.
- Preserve IDs, API keys, encrypted integration settings, and `data/seesum-secret.key`; the one-time reset may delete only game business records, game metadata cache, and game cover cache.
- Do not read, persist, display, import, or calculate playtime. Remove `playtimeMinutes`, start/finish/last-played dates, time rankings, hourly cost, and zero-playtime quality issues.
- Rating is nullable `1.0–10.0`, in `0.5` increments. Do not reintroduce `worthKeeping` or any purchase-conclusion field.
- All aggregate money uses actual CNY fields. Original amount and currency are preserved for detail display only; no automatic exchange-rate conversion.
- Wishlist entries never contribute to asset counts, monetary metrics, trends, or timeline events.
- Subscription-acquired games do not allocate subscription fees into game spending.
- Keep physical assets, subscriptions, and games as separate monetary domains; never create a combined total.
- Reuse `isAbortError(...)` for cancelled list requests and `useContextMenu()` for card context menus.
- Before execution, create an isolated worktree with `using-git-worktrees`; do not disturb the user's existing modifications in `src/app/loading.tsx`, `src/app/page.tsx`, `src/styles/foundation.css`, or `src/styles/insights.css`.
- During development use an isolated database such as `DATABASE_URL=file:./data/seesum-games-v2-dev.db`. Do not run the production data reset until Tasks 1–13 pass and the backup path is printed.

---

## 中文执行摘要

本计划按依赖顺序分为五个阶段：

1. **领域基础（Task 1–2）**：锁定类型、校验、成本公式、新 Prisma 模型和可恢复的数据重置脚本。
2. **核心业务（Task 3–6）**：实现游戏档案、持有版本、愿望单、追加消费及薄 API 路由。
3. **页面与统计（Task 7–11）**：重建列表和详情，并统一首页、统计分析、时间线、全局搜索与回收站。
4. **导入能力（Task 12–13）**：适配单款元数据导入、重复档案合并和 Steam 预览/确认导入；任何流程都忽略游戏时长。
5. **回归与切换（Task 14–15）**：更新隔离 E2E 数据、完成全量验证和视觉检查，最后备份并清空现有游戏测试数据。

每个 Task 都以失败测试开始、以独立提交结束。真实 `data/seesum.db` 只在全部代码和测试通过后执行一次显式重置；重置前备份数据库并归档 `uploads/games`，同时校验集成配置与非游戏数据数量保持不变。

---

## File and Interface Map

### New domain files

| File | Responsibility |
| --- | --- |
| `src/lib/games/types.ts` | Stable DTOs and enum-like TypeScript unions used by pages and APIs |
| `src/lib/games/schemas.ts` | Zod schemas and cross-field validation for catalog, ownership, wish, add-on, and actions |
| `src/lib/games/cost.ts` | Pure ownership/game cost, median, recovery, and duplicate-purchase calculations |
| `src/lib/games/mappers.ts` | Prisma row to DTO mapping; ISO date conversion and nested cost summaries |
| `src/lib/games/database.ts` | Narrow injectable Prisma client type used by service factories and transaction tests |
| `src/lib/games/catalog-service.ts` | Catalog CRUD, list filters, soft delete/restore, duplicate detection, merge, metadata sync |
| `src/lib/games/ownership-service.ts` | Ownership CRUD and transactional sell/return/end-access actions |
| `src/lib/games/wish-service.ts` | Wishlist CRUD and transactional wish-to-ownership conversion |
| `src/lib/games/add-on-service.ts` | Ownership-scoped add-on CRUD |
| `src/lib/games/import-service.ts` | Metadata candidate import and Steam preview/apply workflows |
| `src/lib/games/errors.ts` | Stable domain error codes and route error mapping |
| `src/lib/games/options.ts` | Shared label/option arrays for play status, ownership status, acquisition type, and media format |

### New UI files

| File | Responsibility |
| --- | --- |
| `src/components/games/game-library-shell.tsx` | `/games` tabs, URL state, loading/error state, shared actions |
| `src/components/games/game-library-list.tsx` | Owned/history list, filters, sort, grid/table rendering |
| `src/components/games/game-wish-list.tsx` | Wishlist filters, sort, edit/remove/acquire actions |
| `src/components/games/game-card.tsx` | One catalog card with platforms, rating, version count, and costs |
| `src/components/games/game-catalog-drawer.tsx` | Create/edit catalog metadata, rating, status, and notes |
| `src/components/games/game-ownership-drawer.tsx` | Create/edit ownership and multi-currency payment details |
| `src/components/games/game-wish-drawer.tsx` | Create/edit wishlist details |
| `src/components/games/game-add-on-drawer.tsx` | Ownership-scoped add-on editor |
| `src/components/games/game-import-drawer.tsx` | Candidate import and Steam preview/apply flow |
| `src/components/games/game-merge-drawer.tsx` | Explicit field selection and wish resolution for catalog merge |
| `src/components/games/game-detail-actions.tsx` | Catalog actions only: edit, sync, merge, trash |
| `src/components/games/game-ownership-actions.tsx` | Ownership actions: edit, sell, return, end access |

### Stable contracts produced by the domain layer

```ts
export type GamePlayStatus =
  | "BACKLOG" | "PLAYING" | "FINISHED" | "COMPLETED"
  | "PAUSED" | "DROPPED" | "ARCHIVED";

export type GameOwnershipStatus = "ACTIVE" | "SOLD" | "RETURNED" | "ACCESS_ENDED";
export type GameAcquisitionType = "PURCHASED" | "FREE_CLAIM" | "GIFT" | "SUBSCRIPTION" | "BORROWED";
export type GameMediaFormat = "DIGITAL" | "CARTRIDGE" | "DISC";

export type GameAddOnDTO = {
  id: string;
  ownershipId: string;
  name: string;
  type: string | null;
  originalAmount: number | null;
  originalCurrency: string | null;
  paidAmountCny: number;
  purchaseDate: string | null;
  purchaseChannel: string | null;
  orderNumber: string | null;
  includeInCost: boolean;
  description: string | null;
  attachment: string | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type GameWishDTO = {
  id: string;
  gameId: string;
  desiredPlatform: string | null;
  priority: "HIGH" | "MEDIUM" | "LOW";
  targetPrice: number | null;
  targetCurrency: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

export type GameExternalLinkDTO = {
  id: string;
  source: string;
  externalId: string | null;
  url: string | null;
  lastSyncedAt: string | null;
};

export type GameOwnershipDTO = {
  id: string;
  gameId: string;
  editionName: string | null;
  platform: string;
  region: string | null;
  mediaFormat: GameMediaFormat;
  acquisitionType: GameAcquisitionType;
  ownershipStatus: GameOwnershipStatus;
  store: string | null;
  purchaseChannel: string | null;
  orderNumber: string | null;
  originalPrice: number | null;
  originalCurrency: string | null;
  paidAmountCny: number | null;
  purchaseDate: string | null;
  soldOriginalPrice: number | null;
  soldOriginalCurrency: string | null;
  soldAmountCny: number | null;
  soldDate: string | null;
  soldChannel: string | null;
  wishTargetPriceSnapshot: number | null;
  wishTargetCurrencySnapshot: string | null;
  addOns: GameAddOnDTO[];
  cost: { invested: number; recovered: number; realCost: number };
  createdAt: string;
  updatedAt: string;
};

export type GameDTO = {
  id: string;
  title: string;
  originalTitle: string | null;
  sortTitle: string | null;
  description: string | null;
  coverImage: string | null;
  heroImage: string | null;
  externalCoverUrl: string | null;
  imageSyncedAt: string | null;
  developer: string | null;
  publisher: string | null;
  releaseDate: string | null;
  genres: string | null;
  playStatus: GamePlayStatus;
  rating: number | null;
  notes: string | null;
  ownerships: GameOwnershipDTO[];
  wish: GameWishDTO | null;
  externalLinks: GameExternalLinkDTO[];
  summary: {
    activeOwnershipCount: number;
    allOwnershipCount: number;
    currentInvested: number;
    totalInvested: number;
    recovered: number;
    realCost: number;
    platforms: string[];
  };
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
};
```

---

### Task 1: Lock Domain Contracts, Validation, and Cost Rules

**Files:**
- Create: `src/lib/games/types.ts`
- Create: `src/lib/games/schemas.ts`
- Create: `src/lib/games/cost.ts`
- Create: `src/lib/games/cost.test.ts`
- Create: `src/lib/games/schemas.test.ts`
- Create: `src/lib/games/options.ts`
- Modify: `src/lib/format.ts`

**Interfaces:**
- Produces: the DTOs in the File and Interface Map.
- Produces: `createGameSchema`, `updateGameSchema`, `createOwnershipSchema`, `updateOwnershipSchema`, `sellOwnershipSchema`, `createWishSchema`, `createAddOnSchema`, and `validateOwnershipAction(...)`.
- Produces: `ownershipCost(input)`, `gameCost(ownerships)`, `median(values)`, and `duplicatePurchaseCost(ownerships)`.

- [ ] **Step 1: Write failing schema tests**

```ts
test("rating accepts half points and rejects other fractions", () => {
  assert.equal(updateGameSchema.parse({ rating: 8.5 }).rating, 8.5);
  assert.throws(() => updateGameSchema.parse({ rating: 8.7 }));
  assert.throws(() => updateGameSchema.parse({ rating: 10.5 }));
});

test("only purchased physical active ownership can be sold", () => {
  assert.deepEqual(validateOwnershipAction({
    acquisitionType: "PURCHASED",
    mediaFormat: "CARTRIDGE",
    ownershipStatus: "ACTIVE"
  }, "sell"), { ok: true });
  assert.deepEqual(validateOwnershipAction({
    acquisitionType: "SUBSCRIPTION",
    mediaFormat: "DIGITAL",
    ownershipStatus: "ACTIVE"
  }, "sell"), { ok: false, code: "OWNERSHIP_NOT_SELLABLE" });
});
```

- [ ] **Step 2: Run the focused tests and verify failure**

Run: `npx tsx --test src/lib/games/schemas.test.ts src/lib/games/cost.test.ts`

Expected: FAIL because `schemas.ts` and `cost.ts` do not exist.

- [ ] **Step 3: Implement exact Zod invariants**

```ts
const dateInputSchema = z.union([z.string().min(1), z.date()]);
const nullableMoney = z.number().nonnegative().nullable().optional();
const nullableCurrency = z.string().trim().length(3).transform((v) => v.toUpperCase()).nullable().optional();
export const ratingSchema = z.number().min(1).max(10).refine((value) => Number.isInteger(value * 2), "评分必须以 0.5 递增");

export const createOwnershipSchema = z.object({
  editionName: z.string().trim().max(100).nullable().optional(),
  platform: z.string().trim().min(1),
  region: z.string().trim().max(20).nullable().optional(),
  mediaFormat: z.enum(["DIGITAL", "CARTRIDGE", "DISC"]),
  acquisitionType: z.enum(["PURCHASED", "FREE_CLAIM", "GIFT", "SUBSCRIPTION", "BORROWED"]),
  store: z.string().trim().max(100).nullable().optional(),
  purchaseChannel: z.string().trim().max(100).nullable().optional(),
  orderNumber: z.string().trim().max(100).nullable().optional(),
  originalPrice: nullableMoney,
  originalCurrency: nullableCurrency,
  paidAmountCny: z.number().nonnegative().nullable().optional(),
  purchaseDate: dateInputSchema.nullable().optional()
}).superRefine((value, ctx) => {
  if (value.acquisitionType === "PURCHASED" && value.paidAmountCny == null) {
    ctx.addIssue({ code: "custom", path: ["paidAmountCny"], message: "付费购入必须填写人民币实际支付金额" });
  }
  if ((value.originalPrice == null) !== (value.originalCurrency == null)) {
    ctx.addIssue({ code: "custom", path: ["originalPrice"], message: "原币金额与币种必须同时填写" });
  }
});
```

- [ ] **Step 4: Implement pure money calculations**

```ts
export type OwnershipCostInput = {
  acquisitionType: GameAcquisitionType;
  ownershipStatus: GameOwnershipStatus;
  paidAmountCny: number | null;
  soldAmountCny: number | null;
  purchaseDate: Date | string | null;
  createdAt: string;
  deletedAt?: Date | string | null;
  addOns: Array<{ paidAmountCny: number; includeInCost: boolean; deletedAt?: Date | string | null }>;
};

const round2 = (value: number) => Math.round(value * 100) / 100;
const dateValue = (value: Date | string | null) => value ? new Date(value).getTime() : Number.MAX_SAFE_INTEGER;

export function ownershipCost(input: OwnershipCostInput) {
  const addOnInvested = input.addOns
    .filter((item) => !item.deletedAt && item.includeInCost)
    .reduce((sum, item) => sum + item.paidAmountCny, 0);
  const invested = round2((input.paidAmountCny ?? 0) + addOnInvested);
  const recovered = input.ownershipStatus === "SOLD" ? round2(input.soldAmountCny ?? 0) : 0;
  return { invested, recovered, realCost: round2(invested - recovered), addOnInvested };
}

export function duplicatePurchaseCost(ownerships: OwnershipCostInput[]) {
  const paid = ownerships
    .filter((item) => !item.deletedAt && item.acquisitionType === "PURCHASED")
    .sort((a, b) => dateValue(a.purchaseDate) - dateValue(b.purchaseDate) || a.createdAt.localeCompare(b.createdAt));
  return round2(paid.slice(1).reduce((sum, item) => sum + (item.paidAmountCny ?? 0), 0));
}
```

- [ ] **Step 5: Add new labels without breaking legacy consumers**

Add `gamePlayStatusLabel`, `gameOwnershipStatusLabel`, `gameAcquisitionTypeLabel`, and uppercase-keyed `gameMediaFormatV2Label` exports in `src/lib/format.ts`. Keep the old `src/lib/types.ts` exports and old label maps temporarily so pre-migration screens continue compiling; Task 15 removes them after every consumer uses `@/lib/games/types`.

Replace `gameStatusLabel` with `gamePlayStatusLabel`, and add `gameOwnershipStatusLabel`, `gameAcquisitionTypeLabel`, and uppercase `gameMediaFormatLabel` maps.

- [ ] **Step 6: Run tests and commit**

Run: `npx tsx --test src/lib/games/schemas.test.ts src/lib/games/cost.test.ts`

Expected: all focused tests PASS.

```bash
git add src/lib/games src/lib/format.ts
git commit -m "feat: define game ownership domain contracts"
```

---

### Task 2: Replace the SQLite Schema and Add a Safe One-Time Reset

**Files:**
- Modify: `prisma/schema.prisma`
- Modify: `prisma/init-db.cjs`
- Modify: `prisma/init-db.ts`
- Create: `scripts/reset-game-library-v2.cjs`
- Create: `scripts/reset-game-library-v2.test.cjs`
- Modify: `package.json`

**Interfaces:**
- Produces Prisma models `Game`, `GameOwnership`, `GameWish`, `GameAddOn`, and existing `GameExternalLink` with the new relations.
- Produces command `npm run db:reset:games-v2 -- --confirm-reset-games`.

- [ ] **Step 1: Write reset safety tests**

Test a temporary SQLite database containing one `Game`, one `GameAddOn`, one `GameExternalLink`, one `GameMetadataCache`, and one `IntegrationSetting`. Assert that the reset refuses without `--confirm-reset-games`, creates a database backup, archives the game cover directory, clears/recreates game tables, and retains the integration row.

Run: `node --test scripts/reset-game-library-v2.test.cjs`

Expected: FAIL because the reset script does not exist.

- [ ] **Step 2: Replace Prisma game models**

Use these exact enums and relationships:

```prisma
enum GamePlayStatus { BACKLOG PLAYING FINISHED COMPLETED PAUSED DROPPED ARCHIVED }
enum GameOwnershipStatus { ACTIVE SOLD RETURNED ACCESS_ENDED }
enum GameAcquisitionType { PURCHASED FREE_CLAIM GIFT SUBSCRIPTION BORROWED }
enum GameMediaFormat { DIGITAL CARTRIDGE DISC }

model Game {
  id String @id @default(cuid())
  title String
  originalTitle String?
  sortTitle String?
  description String?
  coverImage String?
  heroImage String?
  externalCoverUrl String?
  imageSyncedAt DateTime?
  developer String?
  publisher String?
  releaseDate DateTime?
  genres String?
  playStatus GamePlayStatus @default(BACKLOG)
  rating Float?
  notes String?
  deletedAt DateTime?
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  ownerships GameOwnership[]
  wish GameWish?
  externalLinks GameExternalLink[]
  @@index([deletedAt])
  @@index([playStatus])
  @@index([updatedAt])
  @@index([releaseDate])
}
model GameOwnership {
  id String @id @default(cuid())
  gameId String
  editionName String?
  platform String
  region String?
  mediaFormat GameMediaFormat
  acquisitionType GameAcquisitionType
  ownershipStatus GameOwnershipStatus @default(ACTIVE)
  store String?
  purchaseChannel String?
  orderNumber String?
  originalPrice Float?
  originalCurrency String?
  paidAmountCny Float?
  purchaseDate DateTime?
  soldOriginalPrice Float?
  soldOriginalCurrency String?
  soldAmountCny Float?
  soldDate DateTime?
  soldChannel String?
  wishTargetPriceSnapshot Float?
  wishTargetCurrencySnapshot String?
  deletedAt DateTime?
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  game Game @relation(fields: [gameId], references: [id], onDelete: Cascade)
  addOns GameAddOn[]
  @@index([gameId, ownershipStatus])
  @@index([platform])
  @@index([mediaFormat])
  @@index([acquisitionType])
  @@index([purchaseDate])
  @@index([soldDate])
  @@index([deletedAt])
}

model GameWish {
  id String @id @default(cuid())
  gameId String @unique
  desiredPlatform String?
  priority String
  targetPrice Float?
  targetCurrency String?
  notes String?
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  game Game @relation(fields: [gameId], references: [id], onDelete: Cascade)
  @@index([priority])
  @@index([desiredPlatform])
}

model GameAddOn {
  id String @id @default(cuid())
  ownershipId String
  name String
  type String?
  originalAmount Float?
  originalCurrency String?
  paidAmountCny Float
  purchaseDate DateTime?
  purchaseChannel String?
  orderNumber String?
  includeInCost Boolean @default(true)
  description String?
  attachment String?
  deletedAt DateTime?
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  ownership GameOwnership @relation(fields: [ownershipId], references: [id], onDelete: Cascade)
  @@index([ownershipId, createdAt])
  @@index([purchaseDate])
  @@index([deletedAt])
}
```

Keep `GameExternalLink.gameId -> Game.id` and `GameMetadataCache` structurally unchanged. `paidAmountCny` is nullable only so Steam-imported paid ownerships can be saved as objectively incomplete data; manual `PURCHASED` creation rejects null, while non-purchased acquisition defaults it to `0`. Statistics treat null as zero for totals and emit `missing-paid-cny` until the user completes it.
- [ ] **Step 3: Mirror exact DDL in both initialization scripts**

Replace the old game `CREATE TABLE` and index block in both scripts. Do not use `ALTER TABLE` to retain the old overloaded columns; the explicit reset handles this breaking change. Keep `IntegrationSetting` DDL untouched.

- [ ] **Step 4: Implement the safe reset script**

The script must:

1. Resolve only a `file:` SQLite URL.
2. Refuse without the exact flag `--confirm-reset-games`.
3. Print the absolute source DB and backup path.
4. Copy the DB to `data/backups/<basename>-before-games-v2-<timestamp>.db` before mutation.
5. In one foreign-key-disabled transaction drop only `GameAddOn`, `GameWish`, `GameOwnership`, `GameExternalLink`, `GameMetadataCache`, and `Game`.
6. Close the connection and invoke `prisma/init-db.cjs` with the same `DATABASE_URL`.
7. Move `uploads/games` to `data/backups/game-covers-before-games-v2-<timestamp>` when it exists, so cover cleanup remains recoverable.
8. Verify `IntegrationSetting` count before and after is identical.

- [ ] **Step 5: Generate against an isolated database and verify tables**

Run:

```powershell
$env:DATABASE_URL='file:./data/seesum-games-v2-dev.db'
npm run db:generate
npm run db:push
node --test scripts/reset-game-library-v2.test.cjs
```

Expected: Prisma generation succeeds, the new isolated database contains all six game tables, and reset tests PASS.

- [ ] **Step 6: Commit**

```bash
git add prisma package.json scripts/reset-game-library-v2.cjs scripts/reset-game-library-v2.test.cjs
git commit -m "feat: add game ownership schema and safe reset"
```

---

### Task 3: Implement Catalog Mapping, Listing, and Duplicate Detection

**Files:**
- Create: `src/lib/games/errors.ts`
- Create: `src/lib/games/mappers.ts`
- Create: `src/lib/games/catalog-service.ts`
- Create: `src/lib/games/catalog-service.test.ts`
- Delete after consumers migrate: `src/lib/game-service.ts`
- Delete after consumers migrate: `src/lib/game-cost.ts`
- Delete after consumers migrate: `src/lib/game-metrics.ts`

**Interfaces:**
- Produces: `createGameCatalogService(db: GameDatabase)` and default `GameCatalogService`.
- Produces: `GameCatalogService.list(filters): Promise<GameDTO[]>`.
- Produces: `getById(id)`, `create(input)`, `update(id, input)`, `softDelete(id)`, `restore(id)`, `hardDelete(id)`, `findDuplicates(candidate)`, `merge(input)`, `syncMetadata(id, candidate)`.

- [ ] **Step 1: Write failing mapper and duplicate tests**

Cover nested cost summaries, unique sorted platforms, null rating, strong external-ID matches, and title/year/developer warning matches. Assert no match automatically merges records.

- [ ] **Step 2: Run focused tests**

Run: `npx tsx --test src/lib/games/catalog-service.test.ts`

Expected: FAIL because the service is missing.

- [ ] **Step 3: Implement narrow list queries**

`list` accepts:

```ts
export type GameListFilters = {
  view: "library" | "history" | "wishlist";
  search?: string;
  platform?: string;
  ownershipStatus?: GameOwnershipStatus;
  playStatus?: GamePlayStatus;
  acquisitionType?: GameAcquisitionType;
  mediaFormat?: GameMediaFormat;
  store?: string;
  genre?: string;
  ratingMin?: number;
  ratingMax?: number;
  sort?: "recent_purchase" | "total_invested" | "current_invested" | "rating" | "title" | "updated";
  deleted?: boolean;
};
```

The list select may include ownership `id`, platform/status/type/format, CNY money, dates, and add-on cost fields, but not external snapshots or full descriptions. Detail queries may include all relations.

- [ ] **Step 4: Implement merge as a transaction**

`merge({ sourceId, targetId, selectedFields, wishResolution })` updates selected target catalog fields, moves ownerships and external links, resolves at most one wish, then soft-deletes the source. Recheck both IDs inside the transaction and throw `GAME_NOT_FOUND` or `MERGE_SAME_GAME` as stable codes.

- [ ] **Step 5: Run tests and commit**

Run: `npx tsx --test src/lib/games/catalog-service.test.ts src/lib/games/cost.test.ts`

Expected: PASS.

```bash
git add src/lib/games
git commit -m "feat: add game catalog service"
```

---

### Task 4: Implement Ownership Lifecycle Actions

**Files:**
- Create: `src/lib/games/ownership-service.ts`
- Create: `src/lib/games/ownership-service.test.ts`

**Interfaces:**
- Produces: `createGameOwnershipService(db: GameDatabase)` and default `GameOwnershipService`.
- Produces: `GameOwnershipService.create(gameId, input)` and `update(gameId, ownershipId, input)`.
- Produces: `sell`, `returnBorrowed`, `endSubscriptionAccess`, `softDelete`, and `restore`.

- [ ] **Step 1: Write failing lifecycle tests**

Test these exact cases: purchased cartridge sells successfully; digital purchase cannot sell; gift cannot sell; borrowed item can only become `RETURNED`; subscription item can only become `ACCESS_ENDED`; sale date before purchase date fails; second sale fails; action with mismatched `gameId` and ownership ID returns not found.

- [ ] **Step 2: Run and verify failure**

Run: `npx tsx --test src/lib/games/ownership-service.test.ts`

Expected: FAIL because the service is missing.

- [ ] **Step 3: Implement transactional state guards**

Inside each transaction, query using both IDs and `deletedAt: null`. Update with `updateMany` guarded by the current state:

```ts
const result = await tx.gameOwnership.updateMany({
  where: { id: ownershipId, gameId, ownershipStatus: "ACTIVE", deletedAt: null },
  data: {
    ownershipStatus: "SOLD",
    soldDate: parsed.soldDate,
    soldOriginalPrice: parsed.soldOriginalPrice,
    soldOriginalCurrency: parsed.soldOriginalCurrency,
    soldAmountCny: parsed.soldAmountCny,
    soldChannel: parsed.soldChannel
  }
});
if (result.count !== 1) throw gameError("OWNERSHIP_STATE_CONFLICT");
```

- [ ] **Step 4: Run tests and commit**

```bash
npx tsx --test src/lib/games/ownership-service.test.ts
git add src/lib/games/ownership-service.ts src/lib/games/ownership-service.test.ts
git commit -m "feat: add game ownership lifecycle"
```

---

### Task 5: Implement Wishlist Conversion and Ownership-Scoped Add-ons

**Files:**
- Create: `src/lib/games/wish-service.ts`
- Create: `src/lib/games/wish-service.test.ts`
- Create: `src/lib/games/add-on-service.ts`
- Create: `src/lib/games/add-on-service.test.ts`

**Interfaces:**
- Produces: injectable `createGameWishService(db)` / `createGameAddOnService(db)` factories plus default services.
- Produces: `GameWishService.upsert(gameId, input)`, `remove(gameId)`, and `acquire(gameId, ownershipInput)`.
- Produces: `GameAddOnService.create(gameId, ownershipId, input)`, `update(...)`, `softDelete(...)`, and `restore(...)`.

- [ ] **Step 1: Write failing transaction and ownership-scope tests**

Assert that `acquire` creates one ownership, copies target price/currency into snapshot fields, deletes the wish in the same transaction, and rolls back all three changes on failure. Assert an add-on cannot be edited through another ownership or another game.

- [ ] **Step 2: Implement wishlist conversion**

Use one `prisma.$transaction` and re-read the wish inside it. Return `{ game, ownership }` from the committed transaction. A game may have ownership history and a current wish simultaneously only before conversion; `acquire` always removes the current wish.

- [ ] **Step 3: Implement add-on services**

Validate the parent chain `Game -> GameOwnership -> GameAddOn`. Store original amount/currency and `paidAmountCny`; cost calculations use only `includeInCost = true` and `deletedAt = null`.

- [ ] **Step 4: Run tests and commit**

```bash
npx tsx --test src/lib/games/wish-service.test.ts src/lib/games/add-on-service.test.ts
git add src/lib/games/wish-service* src/lib/games/add-on-service*
git commit -m "feat: add game wishlist and add-on services"
```

---

### Task 6: Replace Game API Routes with Thin Domain Routes

**Files:**
- Modify: `src/app/api/games/route.ts`
- Modify: `src/app/api/games/[id]/route.ts`
- Create: `src/app/api/games/[id]/ownerships/route.ts`
- Create: `src/app/api/games/[id]/ownerships/[ownershipId]/route.ts`
- Create: `src/app/api/games/[id]/ownerships/[ownershipId]/sell/route.ts`
- Create: `src/app/api/games/[id]/ownerships/[ownershipId]/return/route.ts`
- Create: `src/app/api/games/[id]/ownerships/[ownershipId]/end-access/route.ts`
- Create: `src/app/api/games/[id]/ownerships/[ownershipId]/addons/route.ts`
- Create: `src/app/api/games/[id]/ownerships/[ownershipId]/addons/[addonId]/route.ts`
- Create: `src/app/api/games/[id]/wish/route.ts`
- Create: `src/app/api/games/[id]/wish/acquire/route.ts`
- Create: `src/app/api/games/merge/route.ts`
- Modify: `src/app/api/games/[id]/sync-metadata/route.ts`
- Modify: `src/app/api/games/[id]/cover/retry/route.ts`
- Create: `src/lib/games/errors.test.ts`
- Delete: `src/app/api/games/[id]/addons/route.ts`
- Delete: `src/app/api/games/[id]/addons/[addonId]/route.ts`

**Interfaces:**
- Consumes all services from Tasks 3–5.
- Produces JSON DTOs and stable error responses `{ error: string, code: GameErrorCode, fieldErrors?: Record<string,string[]> }`.

- [ ] **Step 1: Add route error mapping tests**

Test Zod errors -> 400, not found -> 404, duplicate/state conflicts -> 409, and unexpected errors -> generic 500 without internal messages.

- [ ] **Step 2: Implement shared route error conversion**

Add `toGameErrorResponse(error)` to `errors.ts` and use it in every game route. Route handlers parse JSON, await context params, call one service method, and return the DTO. No Prisma calls are allowed in routes.

- [ ] **Step 3: Verify routes type-check and commit**

Run: `npx tsc --noEmit`

Expected at this stage: game UI callers may still fail because old DTO fields were removed; no route-local type errors remain. Record remaining UI errors, then continue without weakening types.

```bash
git add src/app/api/games src/lib/games/errors.ts
git commit -m "feat: expose game ownership APIs"
```

---

### Task 7: Rebuild the `/games` Library and Wishlist Views

**Files:**
- Modify: `src/app/games/page.tsx`
- Create: `src/components/games/game-library-shell.tsx`
- Create: `src/components/games/game-library-list.tsx`
- Create: `src/components/games/game-wish-list.tsx`
- Create: `src/components/games/game-card.tsx`
- Create: `src/components/games/game-catalog-drawer.tsx`
- Create: `src/components/games/game-ownership-drawer.tsx`
- Create: `src/components/games/game-wish-drawer.tsx`
- Create: `src/components/games/game-list-state.test.ts`
- Modify: `src/styles/games.css`
- Delete after replacement: `src/components/game-manager.tsx`
- Delete after replacement: `src/components/game-form.tsx`
- Delete after replacement: `src/components/game-drawer.tsx`

**Interfaces:**
- Consumes `GET /api/games?view=library|history|wishlist&...`.
- Produces URL-restorable tabs, filters, sort, grid/table view, and drawer workflows.

- [ ] **Step 1: Write list-state tests**

Test URL parsing for `view`, platform, ownership/play status, acquisition, media, store, genre, rating range, sort, and view mode. Invalid values must fall back to `view=library`, `sort=recent_purchase`, and grid view.

- [ ] **Step 2: Build the shell and fetch lifecycle**

Use a debounced search, one-time metadata options, `AbortController`, and `isAbortError`. Tabs must be real buttons or links with `aria-selected`; filters must be `CustomSelect`; create/edit drawers use `DatePicker` and `isoDate`.

- [ ] **Step 3: Render the new card contract**

Each card shows one catalog entry: cover, title, play status, optional `x/10` rating, active platform pills, active/all version counts, `currentInvested`, `totalInvested`, and most recent purchase/update date. It must not show daily cost, held days, playtime, hourly cost, or purchase conclusions.

- [ ] **Step 4: Build wishlist conversion UI**

Wishlist cards show desired platform, priority, original-currency target price, and notes. “已购入” opens the ownership drawer and submits to `/api/games/[id]/wish/acquire`; success switches to the library detail without leaving a wish row.

- [ ] **Step 5: Run tests, type-check, and commit**

```bash
npx tsx --test src/components/games/game-list-state.test.ts
npx tsc --noEmit
git add src/app/games src/components/games src/styles/games.css
git rm src/components/game-manager.tsx src/components/game-form.tsx src/components/game-drawer.tsx
git commit -m "feat: rebuild game library and wishlist"
```

---

### Task 8: Rebuild the Game Detail and Ownership Workflows

**Files:**
- Modify: `src/app/games/[id]/page.tsx`
- Create: `src/components/games/game-add-on-drawer.tsx`
- Create: `src/components/games/game-detail-actions.tsx`
- Create: `src/components/games/game-ownership-actions.tsx`
- Create: `src/components/games/game-ownership-card.tsx`
- Delete: `src/components/game-addon-drawer.tsx`
- Delete: `src/components/game-detail-actions.tsx`
- Modify: `src/styles/games.css`

**Interfaces:**
- Consumes nested `GameDTO` and ownership/action endpoints from Task 6.
- Produces catalog, ownership, cost, add-on, and external-data sections.

- [ ] **Step 1: Replace server data access**

Load detail through `GameCatalogService.getById(id)` and pass a plain DTO to client controls. Do not query relations again inside child controls.

- [ ] **Step 2: Implement detail sections**

Render five sections in this order: game profile, ownership versions, cost analysis, ownership-grouped add-ons, external data. Cost summary must display total invested, current invested, recovered, and real cost; allow negative real cost.

- [ ] **Step 3: Implement contextual ownership actions**

Only show sell for purchased active cartridge/disc, return for active borrowed records, and end access for active subscription records. Each uses a SeeSum drawer/confirmation panel, not `prompt()` or `alert()`, and calls `router.refresh()` after success.

- [ ] **Step 4: Verify and commit**

Run: `npx tsc --noEmit`

Expected: zero detail/UI type errors.

```bash
git add src/app/games/[id] src/components/games src/styles/games.css
git rm src/components/game-addon-drawer.tsx src/components/game-detail-actions.tsx
git commit -m "feat: rebuild game ownership detail"
```

---

### Task 9: Replace Game Statistics Fixtures and Pure Calculations

**Files:**
- Modify: `src/lib/statistics/test-fixtures.ts`
- Replace: `src/lib/statistics/game-statistics.ts`
- Replace: `src/lib/statistics/game-statistics.test.ts`
- Modify: `src/lib/statistics/repository.ts`
- Modify: `src/lib/statistics/service.test.ts`
- Modify: `src/lib/statistics/dashboard-parity.test.ts`

**Interfaces:**
- Produces metric keys `total-invested`, `current-invested`, `real-cost`, `period-net-spend`, `current-collection-count`, `active-ownership-count`, `completion-rate`, `add-on-invested`, `add-on-share`, `paid-average-price`, `paid-median-price`, `duplicate-purchase-count`, `duplicate-purchase-invested`, `recovery-rate`, `rated-average`, and `wishlist-count`.
- Produces trend key `cash-flow` with `purchase`, `addon`, `recovery`, and `net` values; and `new-paid-ownerships`.
- Produces distribution families for platform, store, purchase channel, media, acquisition, play status, rating band, genre, wishlist priority, and wishlist desired platform.
- Produces quality codes `missing-purchase-date`, `missing-paid-cny`, `missing-platform`, and `incomplete-sale`.

- [ ] **Step 1: Replace fixtures with multi-version examples**

Include: one game with Steam + Switch purchased versions, one sold cartridge, one free claim with paid DLC, one subscription version, one unscored backlog game, one 8.5-rated game, and one wishlist-only game excluded from statistics.

- [ ] **Step 2: Write failing formula tests**

Assert exact values for cumulative/current investment, recovery, negative real cost, period net spend, duplicate-purchase cost, add-on share, paid average/median, current collection count versus ownership count, completion rate by catalog, rating average/distribution, and exclusion of wishlist/subscription fee. Assert wishlist count and HIGH/MEDIUM/LOW plus desired-platform distributions separately from asset metrics.

- [ ] **Step 3: Implement the new pure calculator**

Use flattened rows from the repository but group by `gameId` for catalog metrics. Current snapshot metrics use the current stored ownership state and set `asOf` to the report generation date; changing the period filter must not pretend to reconstruct a past ownership state. Cumulative investment and recovery respect transaction dates up to the report end, while period cash flow uses purchase, add-on, and sale event dates and includes only dated rows. Document this distinction in metric notes.

- [ ] **Step 4: Replace repository selects**

`loadGameRows()` returns `{ games, ownerships, addOns, wishes }` with only fields required by calculations. `earliestEventDate()` uses ownership purchase dates, add-on purchase dates, and ownership sale dates.

- [ ] **Step 5: Remove all old time-based output**

Search and delete `playtimeMinutes`, `total-playtime-hours`, `overall-hourly-cost`, `currency-per-hour`, `top-playtime`, `top-hourly-cost`, and `zero-playtime` from game statistics and tests.

- [ ] **Step 6: Run statistical tests and commit**

```bash
npx tsx --test src/lib/statistics/game-statistics.test.ts src/lib/statistics/service.test.ts src/lib/statistics/dashboard-parity.test.ts
git add src/lib/statistics
git commit -m "feat: replace game consumption statistics"
```

---

### Task 10: Update Dashboard and Statistics Analysis UI

**Files:**
- Modify: `src/lib/metrics.ts`
- Modify: `src/app/page.tsx`
- Modify: `src/components/trend-chart-card.tsx`
- Modify: `src/components/statistics/statistics-content.tsx`
- Modify: `src/components/statistics/statistics-kpi-grid.tsx` only if a new unit formatter is needed
- Modify: `tests/e2e/statistics.spec.ts`
- Modify: `src/styles/insights.css` only for new game chart groups

**Interfaces:**
- Consumes Task 9 metric and trend keys.
- Produces dashboard fields `gameCurrentCollectionCount`, `gameCurrentInvested`, and `gameYearNetSpend`.

- [ ] **Step 1: Update parity and E2E assertions first**

Replace hourly-cost assertions with same-source assertions for current investment and period net spend. Add a negative-real-cost formatting case and assert no rendered text contains `游玩时长`, `每小时成本`, or `/ 小时`.

- [ ] **Step 2: Update dashboard mappings**

Map only the new keys. Dashboard game summary shows current collection, current investment, and current-year net spend. The game trend selector renders cash-flow series with semantic colors for purchase, add-on, recovery, and net.

- [ ] **Step 3: Update `/insights` game domain**

Render KPIs, cash-flow trend, platform/store/media/acquisition/status/rating/genre distributions, rankings, and quality issues from Task 9. Links must preserve supported `/games` query parameters.

- [ ] **Step 4: Run tests and commit**

```bash
npx tsx --test src/lib/statistics/dashboard-parity.test.ts
npx tsc --noEmit
git add src/lib/metrics.ts src/app/page.tsx src/components/trend-chart-card.tsx src/components/statistics tests/e2e/statistics.spec.ts src/styles/insights.css
git commit -m "feat: align dashboard with game ownership metrics"
```

---

### Task 11: Replace Timeline, Global Search, Trash, and Copy References

**Files:**
- Modify: `src/lib/timeline.ts`
- Modify: `tests/timeline.test.ts`
- Modify: `src/app/timeline/page.tsx`
- Modify: `src/components/timeline-filter-toolbar.tsx`
- Modify: `src/app/api/search/route.ts`
- Modify: `src/components/command-palette.tsx`
- Modify: `src/lib/trash.ts`
- Modify: `src/app/api/trash/route.ts`
- Modify: `src/app/api/trash/[id]/route.ts`
- Modify: `src/app/api/trash/restore/route.ts`
- Modify: `src/components/trash-manager.tsx`
- Modify: `tests/trash.test.ts`

**Interfaces:**
- Produces game timeline event types `gameAcquired`, `gameAddOnPurchased`, and `gameRecovered`.
- Produces global-search game rows `{ id, title, playStatus, platforms }`.

- [ ] **Step 1: Write timeline and trash tests**

Timeline tests assert ownership purchase, add-on purchase, and sale recovery events; wish creation and play-status changes create no event. Trash tests assert restore and permanent-delete behavior for a soft-deleted catalog and safe removal of `uploads/games/<gameId>`.

- [ ] **Step 2: Replace timeline builder**

Build events from `{ game, ownerships, addOns }`. Event amount is `paidAmountCny` for acquisition/add-on and `soldAmountCny` for recovery. Remove started/finished events, daily cost, held-day calculations, and the old `gameSold` status coupling.

- [ ] **Step 3: Update global search and command copy**

Select catalog play status plus distinct active ownership platforms. Change command hint from “管理游戏与游玩记录” to “管理游戏版本与消费记录”.

- [ ] **Step 4: Include games in trash**

The trash view keeps assets and games as separate groups. Restoring a game clears catalog `deletedAt`; permanent delete cascades ownerships, wishes, add-ons, and external links, then safely removes the catalog upload directory.

- [ ] **Step 5: Run tests and commit**

```bash
npx tsx --test tests/timeline.test.ts tests/trash.test.ts
npx tsc --noEmit
git add src/lib/timeline.ts tests/timeline.test.ts src/app/timeline src/components/timeline-filter-toolbar.tsx src/app/api/search/route.ts src/components/command-palette.tsx src/lib/trash.ts src/app/api/trash src/components/trash-manager.tsx tests/trash.test.ts
git commit -m "feat: align timeline and trash with game ownerships"
```

---

### Task 12: Adapt Candidate Import, Metadata Sync, and Duplicate Merge

**Files:**
- Modify: `src/lib/game-metadata/types.ts`
- Modify: `src/app/api/games/import-candidate/route.ts`
- Create: `src/lib/games/import-service.ts`
- Create: `src/lib/games/import-service.test.ts`
- Create: `src/components/games/game-import-drawer.tsx`
- Create: `src/components/games/game-merge-drawer.tsx`
- Delete after replacement: `src/components/game-search-drawer.tsx`

**Interfaces:**
- Produces `ImportCandidateBody` with `destination: "ownership" | "wishlist"`, `candidateSnapshot`, and the corresponding user input.
- Produces duplicate preview classes `NEW_GAME`, `ADD_OWNERSHIP`, `POSSIBLE_DUPLICATE`, and `EXACT_OWNERSHIP_EXISTS`.

- [ ] **Step 1: Write failing import classification tests**

Test strong external ID match -> add ownership, title/year/developer match -> possible duplicate, no match -> new game, and same game/platform/edition/acquisition -> exact ownership warning. Confirm that metadata never includes playtime or overwrites rating, play status, or notes.

- [ ] **Step 2: Implement transactional candidate import**

For ownership destination, create or reuse catalog, create ownership, external link, and cache cover result. For wishlist destination, create or reuse catalog and upsert wish. Return `{ game, ownership?, wish?, coverDownloaded, warnings }`.

- [ ] **Step 3: Replace the import drawer**

Keep search/provider status behavior, but change confirmation to choose “加入我的游戏” or “加入愿望单”. Ownership fields use the Task 7 drawer contract; wishlist uses priority/target-price fields.

- [ ] **Step 4: Build explicit catalog merge UI**

The merge drawer shows source and target metadata side by side, requires the user to choose retained title, cover, description, rating, play status, and notes, and requires an explicit resolution when both records have wishes. It submits to `/api/games/merge`; client code never moves ownerships or links.

- [ ] **Step 5: Run tests and commit**

```bash
npx tsx --test src/lib/games/import-service.test.ts tests/game-metadata-sources.test.ts src/lib/game-metadata/providers/indienova.test.ts src/lib/game-metadata/providers/indienova-parser.test.ts
git add src/lib/games/import-service* src/lib/game-metadata/types.ts src/app/api/games/import-candidate src/components/games/game-import-drawer.tsx src/components/games/game-merge-drawer.tsx
git rm src/components/game-search-drawer.tsx
git commit -m "feat: adapt game metadata import to ownerships"
```

---

### Task 13: Rebuild Steam Library Import as Preview and Apply

**Files:**
- Modify: `src/app/api/games/import/steam-owned/route.ts`
- Create: `src/lib/games/steam-import.ts`
- Create: `src/lib/games/steam-import.test.ts`
- Modify: `src/components/games/game-import-drawer.tsx`
- Delete: `src/lib/game-service.ts`
- Delete: `src/lib/game-cost.ts`
- Delete: `src/lib/game-metrics.ts`

**Interfaces:**
- `POST /api/games/import/steam-owned` returns `SteamImportPreview` and performs no writes.
- `PUT /api/games/import/steam-owned` accepts selected preview rows and transactionally applies them.

- [ ] **Step 1: Write failing Steam mapping tests**

Use a fixture that contains `playtime_forever` and `rtime_last_played`. Assert the normalized preview contains only Steam App ID, title, cover, store URL, and classification; serialized output must not contain either time field.

- [ ] **Step 2: Implement preview mapping**

The upstream request may receive Steam's time fields, but destructure only `appid`, `name`, and `img_icon_url`. Classify every row using Task 12 duplicate logic and return category counts plus rows.

- [ ] **Step 3: Implement apply transaction**

Selected `NEW_GAME` rows create catalog + Steam external link + active `DIGITAL/PURCHASED` ownership with `paidAmountCny = null` and missing purchase date; selected `ADD_OWNERSHIP` rows add only the Steam ownership/link. Exact existing rows remain skipped. The UI must warn that Steam does not provide the user's actual purchase amount and prompt later completion rather than invent a price. The statistics quality panel reports these rows through `missing-paid-cny`.

- [ ] **Step 4: Remove legacy game services, run tests, and commit**

```bash
npx tsx --test src/lib/games/steam-import.test.ts
npx tsc --noEmit
git add src/lib/games/steam-import* src/app/api/games/import/steam-owned src/components/games/game-import-drawer.tsx
git rm src/lib/game-service.ts src/lib/game-cost.ts src/lib/game-metrics.ts
git commit -m "feat: add Steam ownership import preview"
```

---

### Task 14: Update E2E Fixtures and Cover the Complete User Journey

**Files:**
- Modify: `scripts/setup-statistics-e2e.cjs`
- Create: `tests/e2e/game-library.spec.ts`
- Modify: `tests/e2e/statistics.spec.ts`
- Modify: `tests/e2e/statistics-accessibility.spec.ts`

**Interfaces:**
- Produces deterministic game fixture totals reused by dashboard and statistics assertions.

- [ ] **Step 1: Rebuild the isolated fixture**

Clear game tables in child-to-parent order and insert catalogs, ownerships, wishes, and add-ons matching Task 9 fixtures. Never touch `data/seesum.db`; keep the existing basename safety check for `seesum-e2e.db`.

- [ ] **Step 2: Add end-to-end flows**

Cover: create catalog with two ownership versions; add 8.5 rating; create wish then acquire; add DLC to one ownership; sell a cartridge; verify detail costs; verify library filters; verify dashboard/insights parity; verify timeline events; verify trash restore.

- [ ] **Step 3: Add negative assertions**

Across `/`, `/games`, `/games/[id]`, `/insights?scope=games`, and `/timeline`, assert no visible text contains `游玩时长`, `每小时成本`, `时长最高`, `值得保留`, or `后悔`.

- [ ] **Step 4: Run E2E and commit**

Run: `npm run test:e2e`

Expected: all legacy statistics E2E and new game-library E2E tests PASS using system Edge.

```bash
git add scripts/setup-statistics-e2e.cjs tests/e2e
git commit -m "test: cover game ownership workflows end to end"
```

---

### Task 15: Remove Legacy Paths, Refresh Documentation, and Perform Cutover

**Files:**
- Modify: `src/lib/types.ts`
- Modify: `src/lib/format.ts`
- Modify: `docs/wiki/03-data-model.md`
- Modify: `docs/wiki/05-core-libraries.md`
- Modify: `docs/wiki/06-api-routes.md`
- Modify: `docs/wiki/07-pages-components.md`
- Modify: `docs/wiki/12-game-management.md`
- Modify: `docs/游戏管理功能 PRD.md` only to mark it superseded and link the new PRD
- Modify: `docs/统计页面优化 PRD.md` only to mark old game-time metrics superseded

**Interfaces:**
- Consumes all completed tasks.
- Produces a clean codebase with no legacy game-time or mixed-model references.

- [ ] **Step 1: Run a legacy-reference scan**

Run:

```powershell
rg -n "playtimeMinutes|total-playtime-hours|overall-hourly-cost|top-playtime|top-hourly-cost|zero-playtime|worthKeeping|startedAt|finishedAt|lastPlayedAt|SubscriptionIncluded|GameService|gameMetrics" src prisma scripts tests
```

Expected: no runtime or test results. Remove the temporary legacy game types and label maps from `src/lib/types.ts` and `src/lib/format.ts`; intentional historical wording may remain only in superseded documents because the scan does not include `docs`.

- [ ] **Step 2: Run the complete verification suite**

```powershell
npm run check:node
npm test
npx tsc --noEmit
npm run test:e2e
npm run build
```

Expected: runtime tests PASS, all unit tests PASS, zero TypeScript errors, all E2E tests PASS, production build succeeds.

- [ ] **Step 3: Perform visual QA**

Check `/`, `/games`, one `/games/[id]`, `/insights?scope=games`, `/timeline`, and `/trash` at 1440, 1100, 760, and 360 px. Sample forest-green and fresh-white themes in both light/dark modes; verify card surfaces, selects, date pickers, status pills, rating display, charts, tooltip text, drawers, focus states, and empty states.

- [ ] **Step 4: Run the real one-time reset with backup**

Stop the development server. Confirm the printed database path is the intended local SeeSum database, then run:

```powershell
$env:DATABASE_URL='file:./data/seesum.db'
npm run db:reset:games-v2 -- --confirm-reset-games
npm run db:generate
```

Expected: the script prints a successful backup path, new game tables are empty, `IntegrationSetting` count is unchanged, and non-game table counts are unchanged. Record the backup path in the implementation handoff; do not commit the database or backup.

- [ ] **Step 5: Refresh documentation and commit**

Document the new models, routes, service boundaries, reset command, Steam behavior, statistics keys, and explicit removal of playtime. Mark the older PRDs as historical rather than rewriting their original decisions.

```bash
git add docs/wiki "docs/游戏管理功能 PRD.md" "docs/统计页面优化 PRD.md"
git commit -m "docs: document game ownership architecture"
```

---

## Final Review Checklist

- [ ] `Game` contains catalog metadata only; all platform and transaction fields live in `GameOwnership`.
- [ ] A game may have multiple ownerships without duplicating rating, play status, notes, or external metadata.
- [ ] Wishlist conversion copies target-price snapshots and atomically removes the current wish.
- [ ] All add-ons belong to a specific ownership.
- [ ] Original-currency fields are preserved, while every aggregate reads CNY actual-payment fields.
- [ ] Current investment includes only active ownerships; cumulative investment includes historical ownerships; real cost subtracts sold recovery and may be negative.
- [ ] Catalog counts and completion/rating distributions do not double-count multi-platform ownerships.
- [ ] Steam import ignores all time fields and never invents purchase price or purchase date.
- [ ] Dashboard, library, and insights share the same metric implementation and parity test.
- [ ] Timeline contains purchase, add-on, and recovery facts only; wishlist and play-status changes do not create asset events.
- [ ] No runtime path contains playtime, hourly cost, purchase conclusions, or mixed acquisition/media formats.
- [ ] Reset backup exists and integration settings plus non-game data are unchanged.
- [ ] Unit tests, TypeScript, E2E, production build, and the visual matrix all pass.
