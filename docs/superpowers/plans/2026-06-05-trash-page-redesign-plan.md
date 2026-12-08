# Trash Page Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the current deleted-mode asset list with a dedicated system-wide trash page that supports compact search/filter/list workflows, confirm-before-restore/delete actions, bulk restore, and permanent deletion that also removes `uploads/assets/{assetId}/`.

**Architecture:** Add a dedicated trash domain layer in `src/lib` for query parsing and permanent-delete file cleanup, expose it through new `/api/trash` routes, and render `/trash` through a new `TrashManager` client component instead of `AssetManager deleted`. Keep UI styling inside the existing global CSS pipeline by adding a scoped trash section to `src/styles/assets.css`.

**Tech Stack:** Next.js App Router, React 19 client components, Prisma + SQLite, Node `fs/promises`, TypeScript, Node test runner via `tsx --test`.

---

### Task 1: Create Shared Trash Domain Helpers And Focused Tests

**Files:**
- Create: `src/lib/trash.ts`
- Create: `tests/trash.test.ts`
- Modify: `src/lib/types.ts`

- [ ] **Step 1: Write the failing tests for trash query parsing and upload-directory safety**

```ts
// tests/trash.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { parseTrashQuery, resolveAssetUploadDir } from "@/lib/trash";

test("parseTrashQuery builds OR search over name/code/serial and deletedAt sort desc by default", () => {
  const parsed = parseTrashQuery(new URLSearchParams("search=ipad&categoryId=phone"));

  assert.equal(parsed.sort, "deleted_desc");
  assert.deepEqual(parsed.where, {
    deletedAt: { not: null },
    categoryId: "phone",
    OR: [
      { name: { contains: "ipad" } },
      { assetCode: { contains: "ipad" } },
      { serialNumber: { contains: "ipad" } }
    ]
  });
  assert.deepEqual(parsed.orderBy, { deletedAt: "desc" });
});

test("parseTrashQuery accepts ascending deletedAt sort", () => {
  const parsed = parseTrashQuery(new URLSearchParams("sort=deleted_asc"));
  assert.deepEqual(parsed.orderBy, { deletedAt: "asc" });
});

test("resolveAssetUploadDir stays inside uploads/assets", () => {
  const result = resolveAssetUploadDir("asset-123");
  assert.ok(result);
  assert.equal(result, path.resolve(process.cwd(), "uploads", "assets", "asset-123"));
});

test("resolveAssetUploadDir rejects traversal-like ids", () => {
  assert.equal(resolveAssetUploadDir("../escape"), null);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx tsx --test tests/trash.test.ts`  
Expected: FAIL with module export errors for `parseTrashQuery` / `resolveAssetUploadDir`.

- [ ] **Step 3: Add the shared trash helpers and lightweight trash row type**

```ts
// src/lib/trash.ts
import path from "node:path";
import type { Prisma } from "@prisma/client";

export type TrashSort = "deleted_desc" | "deleted_asc";

export function parseTrashQuery(searchParams: URLSearchParams): {
  search: string;
  categoryId: string;
  sort: TrashSort;
  where: Prisma.AssetWhereInput;
  orderBy: Prisma.AssetOrderByWithRelationInput;
} {
  const search = (searchParams.get("search") ?? "").trim();
  const categoryId = searchParams.get("categoryId") ?? "";
  const sort = searchParams.get("sort") === "deleted_asc" ? "deleted_asc" : "deleted_desc";

  return {
    search,
    categoryId,
    sort,
    where: {
      deletedAt: { not: null },
      categoryId: categoryId || undefined,
      OR: search
        ? [
            { name: { contains: search } },
            { assetCode: { contains: search } },
            { serialNumber: { contains: search } }
          ]
        : undefined
    },
    orderBy: { deletedAt: sort === "deleted_asc" ? "asc" : "desc" }
  };
}

export function resolveAssetUploadDir(assetId: string) {
  const uploadsRoot = path.resolve(process.cwd(), "uploads", "assets");
  const target = path.resolve(uploadsRoot, assetId);
  return target.startsWith(`${uploadsRoot}${path.sep}`) ? target : null;
}
```

```ts
// src/lib/types.ts
export type TrashAssetRow = {
  id: string;
  assetCode: string;
  name: string;
  serialNumber?: string | null;
  price: number;
  status: "ACTIVE" | "RETIRED" | "SOLD" | "LOST";
  deletedAt: string;
  coverImage?: string | null;
  isSubscription: boolean;
  category?: Category | null;
  location?: Location | null;
  attachmentCount: number;
};
```

- [ ] **Step 4: Re-run the tests to verify they pass**

Run: `npx tsx --test tests/trash.test.ts`  
Expected: PASS with 4 passing tests.

- [ ] **Step 5: Commit the helper layer**

```bash
git add src/lib/trash.ts src/lib/types.ts tests/trash.test.ts
git commit -m "feat: add trash query helpers"
```

### Task 2: Add Dedicated Trash API Routes And Permanent Delete Service

**Files:**
- Create: `src/app/api/trash/route.ts`
- Create: `src/app/api/trash/[id]/route.ts`
- Create: `src/app/api/trash/restore/route.ts`
- Modify: `src/lib/trash.ts`
- Test: `tests/trash.test.ts`

- [ ] **Step 1: Extend the failing tests to cover permanent-delete cleanup behavior**

```ts
// tests/trash.test.ts
import { mkdtemp, mkdir, writeFile, access } from "node:fs/promises";
import os from "node:os";
import { removeAssetUploadDir } from "@/lib/trash";

test("removeAssetUploadDir deletes nested asset upload directories", async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), "seesum-trash-"));
  const assetDir = path.join(tmp, "uploads", "assets", "asset-123", "attachments");
  await mkdir(assetDir, { recursive: true });
  await writeFile(path.join(assetDir, "invoice.txt"), "ok");

  await removeAssetUploadDir("asset-123", path.join(tmp, "uploads", "assets"));

  await assert.rejects(() => access(path.join(tmp, "uploads", "assets", "asset-123")));
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx tsx --test tests/trash.test.ts`  
Expected: FAIL with missing `removeAssetUploadDir`.

- [ ] **Step 3: Implement shared deletion helpers and the new trash routes**

```ts
// src/lib/trash.ts
import { rm } from "node:fs/promises";
import { prisma } from "@/lib/prisma";

export async function removeAssetUploadDir(assetId: string, uploadsRoot = path.resolve(process.cwd(), "uploads", "assets")) {
  const target = resolveAssetUploadDirFromRoot(assetId, uploadsRoot);
  if (!target) return;
  await rm(target, { recursive: true, force: true }).catch(() => undefined);
}

function resolveAssetUploadDirFromRoot(assetId: string, uploadsRoot: string) {
  const root = path.resolve(uploadsRoot);
  const target = path.resolve(root, assetId);
  return target === root || !target.startsWith(`${root}${path.sep}`) ? null : target;
}

export async function permanentlyDeleteAsset(id: string) {
  const asset = await prisma.asset.findUnique({
    where: { id },
    select: { id: true, deletedAt: true }
  });
  if (!asset || !asset.deletedAt) return { ok: false as const, status: 404 };

  await prisma.asset.delete({ where: { id } });
  await removeAssetUploadDir(id);
  return { ok: true as const, status: 200 };
}

export async function restoreAssets(ids: string[]) {
  if (ids.length === 0) return { count: 0 };
  const result = await prisma.asset.updateMany({
    where: { id: { in: ids }, deletedAt: { not: null } },
    data: { deletedAt: null }
  });
  return { count: result.count };
}
```

```ts
// src/app/api/trash/route.ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseTrashQuery, permanentlyDeleteAsset } from "@/lib/trash";

export async function GET(request: Request) {
  const { where, orderBy } = parseTrashQuery(new URL(request.url).searchParams);
  const rows = await prisma.asset.findMany({
    where,
    orderBy,
    select: {
      id: true,
      assetCode: true,
      name: true,
      serialNumber: true,
      price: true,
      status: true,
      deletedAt: true,
      coverImage: true,
      isSubscription: true,
      category: true,
      location: { include: { parent: true } },
      _count: { select: { attachments: true } }
    }
  });

  return NextResponse.json(rows.map((row) => ({
    ...row,
    attachmentCount: row._count.attachments
  })));
}

export async function DELETE() {
  const ids = await prisma.asset.findMany({
    where: { deletedAt: { not: null } },
    select: { id: true }
  });

  for (const asset of ids) await permanentlyDeleteAsset(asset.id);
  return NextResponse.json({ ok: true, count: ids.length });
}
```

```ts
// src/app/api/trash/[id]/route.ts
import { NextResponse } from "next/server";
import { permanentlyDeleteAsset } from "@/lib/trash";

export async function DELETE(_: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const result = await permanentlyDeleteAsset(id);
  return result.ok
    ? NextResponse.json({ ok: true })
    : NextResponse.json({ error: "Asset not found in trash" }, { status: result.status });
}
```

```ts
// src/app/api/trash/restore/route.ts
import { NextResponse } from "next/server";
import { restoreAssets } from "@/lib/trash";

export async function POST(request: Request) {
  const body = await request.json();
  const ids = Array.isArray(body.ids) ? body.ids.filter((item): item is string => typeof item === "string" && item.length > 0) : [];
  return NextResponse.json(await restoreAssets(ids));
}
```

- [ ] **Step 4: Re-run tests and a type-only smoke check**

Run: `npx tsx --test tests/trash.test.ts`  
Expected: PASS with cleanup helper test included.

Run: `npx tsc --noEmit`  
Expected: PASS with no TypeScript errors from the new routes/helpers.

- [ ] **Step 5: Commit the API layer**

```bash
git add src/lib/trash.ts src/app/api/trash/route.ts src/app/api/trash/[id]/route.ts src/app/api/trash/restore/route.ts tests/trash.test.ts
git commit -m "feat: add trash api routes"
```

### Task 3: Build The Dedicated TrashManager Page

**Files:**
- Create: `src/components/trash-manager.tsx`
- Modify: `src/app/trash/page.tsx`
- Modify: `src/lib/types.ts`
- Test: `tests/trash.test.ts`

- [ ] **Step 1: Add a failing component-level smoke test for empty-state copy helpers**

```ts
// tests/trash.test.ts
import { trashEmptyState, trashToolbarState } from "@/lib/trash";

test("trash toolbar state disables batch restore when nothing is selected", () => {
  assert.deepEqual(trashToolbarState([], false), {
    selectedCount: 0,
    canRestoreSelected: false,
    canClearAll: false
  });
});

test("trash empty state copy matches confirmed product wording", () => {
  assert.deepEqual(trashEmptyState(), {
    title: "回收站是空的",
    description: "删除的资产会暂存在这里，你可以在需要时恢复它们。"
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx tsx --test tests/trash.test.ts`  
Expected: FAIL with missing `trashToolbarState` / `trashEmptyState`.

- [ ] **Step 3: Implement TrashManager and swap the page entry point**

```tsx
// src/components/trash-manager.tsx
"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AssetCover } from "@/components/asset-cover";
import { CustomSelect } from "@/components/custom-select";
import { Icon } from "@/components/icon";
import { Skeleton } from "@/components/skeleton";
import { currency, dateText, statusLabel } from "@/lib/format";
import type { Category, TrashAssetRow } from "@/lib/types";

type TrashMeta = { categories: Category[] };
type ConfirmState =
  | { kind: "restore-one"; asset: TrashAssetRow }
  | { kind: "restore-many"; ids: string[] }
  | { kind: "delete-one"; asset: TrashAssetRow }
  | { kind: "clear-all" }
  | null;

export function TrashManager() {
  const [rows, setRows] = useState<TrashAssetRow[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [sort, setSort] = useState<"deleted_desc" | "deleted_asc">("deleted_desc");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmState>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search), 220);
    return () => window.clearTimeout(timer);
  }, [search]);

  async function load() {
    setLoading(true);
    const query = new URLSearchParams({ search: debouncedSearch, categoryId, sort });
    const [trashRes, metaRes] = await Promise.all([
      fetch(`/api/trash?${query}`),
      fetch("/api/meta")
    ]);
    const trash = await trashRes.json();
    const meta: TrashMeta = await metaRes.json();
    setRows(trash);
    setCategories(meta.categories);
    setLoading(false);
  }

  useEffect(() => { void load(); }, [debouncedSearch, categoryId, sort]);

  const allVisibleSelected = rows.length > 0 && rows.every((row) => selectedIds.includes(row.id));
  const selectedCount = selectedIds.length;

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">SeeSum v0.1</div>
          <h1>回收站</h1>
          <p>已删除的资产会暂存在这里。你可以恢复资产，或在确认无误后永久删除。</p>
        </div>
      </div>

      <div className="trash-toolbar card">
        <label className="trash-search">
          <Icon name="search-2" size={16} />
          <input
            className="input"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="搜索名称、资产编号、序列号"
          />
        </label>
        <CustomSelect value={categoryId} onChange={setCategoryId} options={[{ value: "", label: "全部分类" }, ...categories.map((item) => ({ value: item.id, label: item.name }))]} />
        <CustomSelect
          value={sort}
          onChange={(value) => setSort(value as "deleted_desc" | "deleted_asc")}
          options={[
            { value: "deleted_desc", label: "最近删除优先" },
            { value: "deleted_asc", label: "最早删除优先" }
          ]}
        />
        <button className="btn secondary" disabled={selectedCount === 0 || busy} onClick={() => setConfirmState({ kind: "restore-many", ids: selectedIds })} type="button">
          批量恢复 ({selectedCount})
        </button>
        <button className="btn danger" disabled={rows.length === 0 || busy} onClick={() => setConfirmState({ kind: "clear-all" })} type="button">
          清空回收站
        </button>
      </div>
    </>
  );
}
```

```tsx
// src/app/trash/page.tsx
import { TrashManager } from "@/components/trash-manager";

export default function TrashPage() {
  return <TrashManager />;
}
```

```ts
// src/lib/trash.ts
export function trashEmptyState() {
  return {
    title: "回收站是空的",
    description: "删除的资产会暂存在这里，你可以在需要时恢复它们。"
  };
}

export function trashToolbarState(selectedIds: string[], hasRows: boolean) {
  return {
    selectedCount: selectedIds.length,
    canRestoreSelected: selectedIds.length > 0,
    canClearAll: hasRows
  };
}
```

- [ ] **Step 4: Re-run tests and typecheck after wiring the page**

Run: `npx tsx --test tests/trash.test.ts`  
Expected: PASS with the new copy/state tests.

Run: `npx tsc --noEmit`  
Expected: PASS with `TrashManager` and `/trash` compiling cleanly.

- [ ] **Step 5: Commit the new trash page**

```bash
git add src/components/trash-manager.tsx src/app/trash/page.tsx src/lib/types.ts src/lib/trash.ts tests/trash.test.ts
git commit -m "feat: add dedicated trash page"
```

### Task 4: Finish List Rendering, Confirm Dialogs, And Trash-Specific Styling

**Files:**
- Modify: `src/components/trash-manager.tsx`
- Modify: `src/styles/assets.css`
- Optional reference: `src/components/attachment-delete-button.tsx`
- Optional reference: `src/components/asset-detail-actions.tsx`

- [ ] **Step 1: Add the missing list markup and confirmation-flow states**

```tsx
// src/components/trash-manager.tsx
<div className="card trash-table-card">
  <table className="table trash-table">
    <thead>
      <tr>
        <th>
          <input
            type="checkbox"
            checked={allVisibleSelected}
            onChange={() => setSelectedIds(allVisibleSelected ? [] : rows.map((row) => row.id))}
            aria-label="全选回收站项目"
          />
        </th>
        <th>资产信息</th>
        <th>分类</th>
        <th>原状态</th>
        <th>购买价格</th>
        <th>删除时间</th>
        <th>附件</th>
        <th>操作</th>
      </tr>
    </thead>
    <tbody>
      {rows.map((row) => (
        <tr key={row.id}>
          <td>
            <input
              type="checkbox"
              checked={selectedIds.includes(row.id)}
              onChange={() => setSelectedIds((current) => current.includes(row.id) ? current.filter((id) => id !== row.id) : [...current, row.id])}
              aria-label={`选择 ${row.name}`}
            />
          </td>
          <td>
            <div className="trash-asset-cell">
              <AssetCover src={row.coverImage} name={row.name} categoryName={row.category?.name} size="thumb" />
              <div className="trash-asset-copy">
                <strong>{row.name}</strong>
                <span className="mono">{row.assetCode}</span>
                <span>{row.location?.name ?? "-"}</span>
              </div>
            </div>
          </td>
          <td>{row.category?.name ?? "-"}</td>
          <td><span className="pill">{statusLabel[row.status]}</span></td>
          <td>{currency(row.price)}</td>
          <td>{dateText(row.deletedAt)}</td>
          <td>{row.attachmentCount}</td>
          <td>
            <div className="trash-row-actions">
              <button className="btn secondary" onClick={() => setConfirmState({ kind: "restore-one", asset: row })} type="button">恢复</button>
              <button className="btn danger-ghost" onClick={() => setConfirmState({ kind: "delete-one", asset: row })} type="button">永久删除</button>
            </div>
          </td>
        </tr>
      ))}
    </tbody>
  </table>

  {!loading && rows.length === 0 && (
    <div className="trash-empty">
      <strong>回收站是空的</strong>
      <p>删除的资产会暂存在这里，你可以在需要时恢复它们。</p>
      <Link className="btn" href="/">返回所有资产</Link>
    </div>
  )}
</div>
```

- [ ] **Step 2: Implement the restore / delete / clear-all request handlers**

```tsx
// src/components/trash-manager.tsx
async function restoreSelected(ids: string[]) {
  setBusy(true);
  await fetch("/api/trash/restore", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ids })
  });
  setSelectedIds([]);
  setConfirmState(null);
  await load();
  setBusy(false);
}

async function deleteOne(id: string) {
  setBusy(true);
  await fetch(`/api/trash/${id}`, { method: "DELETE" });
  setSelectedIds((current) => current.filter((item) => item !== id));
  setConfirmState(null);
  await load();
  setBusy(false);
}

async function clearAll() {
  setBusy(true);
  await fetch("/api/trash", { method: "DELETE" });
  setSelectedIds([]);
  setConfirmState(null);
  await load();
  setBusy(false);
}
```

- [ ] **Step 3: Reuse the existing confirm-dialog visual pattern with the confirmed copy**

```tsx
// src/components/trash-manager.tsx
{confirmState && (
  <div className="confirm-dialog-backdrop" onMouseDown={() => !busy && setConfirmState(null)}>
    <section className="confirm-dialog" onMouseDown={(event) => event.stopPropagation()} role="alertdialog" aria-modal="true">
      <div className="confirm-dialog-icon"><Icon name="refresh" size={22} /></div>
      <div className="confirm-dialog-copy">
        {confirmState.kind === "restore-one" && (
          <>
            <h2>恢复资产？</h2>
            <p>资产将回到所有资产列表，并保留原分类、标签、位置和附件。</p>
          </>
        )}
        {confirmState.kind === "delete-one" && (
          <>
            <h2>永久删除资产？</h2>
            <p>该资产及其关联图片、附件、维护记录和附加项将被永久删除。此操作无法撤销。</p>
          </>
        )}
        {confirmState.kind === "clear-all" && (
          <>
            <h2>清空回收站？</h2>
            <p>将永久删除回收站中的所有资产及其关联数据。此操作无法撤销。</p>
          </>
        )}
      </div>
    </section>
  </div>
)}
```

- [ ] **Step 4: Add scoped trash styles without disturbing existing list pages**

```css
/* src/styles/assets.css */
.trash-toolbar {
  display: grid;
  grid-template-columns: minmax(240px, 1.8fr) minmax(160px, 0.9fr) minmax(180px, 0.9fr) auto auto;
  gap: 12px;
  align-items: center;
  padding: 14px;
}

.trash-search {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.trash-table-card {
  overflow: hidden;
}

.trash-asset-cell {
  display: grid;
  grid-template-columns: 52px minmax(0, 1fr);
  gap: 12px;
  align-items: center;
}

.trash-asset-copy {
  display: grid;
  gap: 3px;
}

.trash-row-actions {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
}

.trash-empty {
  display: grid;
  justify-items: center;
  gap: 10px;
  padding: 48px 20px;
  text-align: center;
}
```

- [ ] **Step 5: Run the full verification pass**

Run: `npx tsx --test tests/trash.test.ts`  
Expected: PASS.

Run: `npx tsc --noEmit`  
Expected: PASS.

Run: `npm run dev:open`  
Expected: dev server starts on `http://127.0.0.1:9668`.

Manual checks in browser:
- `/trash` shows title + description with no stat cards
- search hits `name`, `assetCode`, `serialNumber`
- category filter and deleted-time sort work
- batch restore is disabled at `0`, enabled with selection
- restore / permanent delete / clear-all dialogs match confirmed copy
- empty state shows “回收站是空的” and “返回所有资产”

- [ ] **Step 6: Commit the UI finish**

```bash
git add src/components/trash-manager.tsx src/styles/assets.css
git commit -m "feat: finish trash management ui"
```

## Self-Review

- **Spec coverage:** The plan covers the dedicated page, toolbar, list layout, empty state, search/filter/sort, single restore, bulk restore, single permanent delete, and clear-all semantics. Permanent deletion explicitly includes `uploads/assets/{assetId}/` cleanup.
- **Placeholder scan:** No `TODO`/`TBD` placeholders remain. Every task has concrete files, commands, and implementation sketches.
- **Type consistency:** The plan consistently uses `TrashAssetRow`, `deleted_desc` / `deleted_asc`, `/api/trash`, `/api/trash/[id]`, and `/api/trash/restore` across tasks.

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-06-05-trash-page-redesign-plan.md`. Two execution options:

**1. Subagent-Driven (recommended)** - I dispatch a fresh subagent per task, review between tasks, fast iteration

**2. Inline Execution** - Execute tasks in this session using executing-plans, batch execution with checkpoints

**Which approach?**
