"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AssetCover } from "@/components/asset-cover";
import { CustomSelect } from "@/components/custom-select";
import { Icon } from "@/components/icon";
import { Skeleton } from "@/components/skeleton";
import { currency, dateText, gamePlayStatusLabel, statusLabel } from "@/lib/format";
import { trashEmptyState, trashToolbarState } from "@/lib/trash-ui";
import { proxiedCoverUrl } from "@/lib/cover-proxy";
import type { Category, TrashAssetRow } from "@/lib/types";

type TrashGameRow = {
  id: string;
  title: string;
  playStatus: string;
  deletedAt: string;
  coverImage: string | null;
};

type TrashResponse = {
  assets: TrashAssetRow[];
  games: TrashGameRow[];
};

type MetaResponse = {
  categories: Category[];
};

type ConfirmState =
  | { kind: "restore-one"; asset: TrashAssetRow }
  | { kind: "restore-many"; ids: string[] }
  | { kind: "delete-one"; asset: TrashAssetRow }
  | { kind: "clear-all" }
  | null;

function locationText(row: TrashAssetRow) {
  return row.location?.name ?? "-";
}

function confirmContent(state: ConfirmState) {
  if (!state) return null;
  switch (state.kind) {
    case "restore-one":
    case "restore-many":
      return {
        icon: "refresh",
        title: state.kind === "restore-many" ? "恢复选中的资产？" : "恢复资产？",
        description: "资产将回到所有资产列表，并保留原分类、标签、位置和附件。",
        confirmText: "恢复",
        danger: false
      };
    case "delete-one":
      return {
        icon: "delete-bin-6",
        title: "永久删除资产？",
        description: "该资产及其关联图片、附件、维护记录和附加项将被永久删除。此操作无法撤销。",
        confirmText: "永久删除",
        danger: true
      };
    case "clear-all":
      return {
        icon: "delete-bin-6",
        title: "清空回收站？",
        description: "将永久删除回收站中的所有资产及其关联数据。此操作无法撤销。",
        confirmText: "确认清空",
        danger: true
      };
    default:
      return null;
  }
}

export function TrashManager() {
  const [rows, setRows] = useState<TrashAssetRow[]>([]);
  const [games, setGames] = useState<TrashGameRow[]>([]);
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

  useEffect(() => {
    async function loadMeta() {
      const response = await fetch("/api/meta");
      const data: MetaResponse = await response.json();
      setCategories(data.categories);
    }
    void loadMeta();
  }, []);

  async function load() {
    setLoading(true);
    const query = new URLSearchParams({ search: debouncedSearch, categoryId, sort });
    const response = await fetch(`/api/trash?${query.toString()}`);
    const data: TrashResponse = await response.json();
    setRows(data.assets);
    setGames(data.games);
    setLoading(false);
  }

  useEffect(() => {
    void load();
  }, [debouncedSearch, categoryId, sort]);

  useEffect(() => {
    setSelectedIds((current) => current.filter((id) => rows.some((row) => row.id === id)));
  }, [rows]);

  const toolbarState = useMemo(() => trashToolbarState(selectedIds, rows.length > 0), [rows.length, selectedIds]);
  const emptyState = useMemo(() => trashEmptyState(), []);
  const allVisibleSelected = rows.length > 0 && rows.every((row) => selectedIds.includes(row.id));
  const dialog = confirmContent(confirmState);
  const visibleCount = rows.length;

  function toggleSelected(id: string) {
    setSelectedIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  }

  async function restoreSelected(ids: string[]) {
    setBusy(true);
    try {
      await fetch("/api/trash/restore", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ids })
      });
      setSelectedIds([]);
      setConfirmState(null);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function deleteOne(id: string) {
    setBusy(true);
    try {
      await fetch(`/api/trash/${id}`, { method: "DELETE" });
      setSelectedIds((current) => current.filter((item) => item !== id));
      setConfirmState(null);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function restoreGame(gameId: string) {
    setBusy(true);
    try {
      await fetch("/api/trash/restore", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ids: [gameId], type: "game" })
      });
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function deleteGame(gameId: string) {
    setBusy(true);
    try {
      await fetch(`/api/trash/${gameId}?type=game`, { method: "DELETE" });
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function clearAll() {
    setBusy(true);
    try {
      await fetch("/api/trash", { method: "DELETE" });
      setSelectedIds([]);
      setConfirmState(null);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function submitConfirm() {
    if (!confirmState) return;
    if (confirmState.kind === "restore-one") {
      await restoreSelected([confirmState.asset.id]);
      return;
    }
    if (confirmState.kind === "restore-many") {
      await restoreSelected(confirmState.ids);
      return;
    }
    if (confirmState.kind === "delete-one") {
      await deleteOne(confirmState.asset.id);
      return;
    }
    await clearAll();
  }

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">SeeSum v0.1</div>
          <h1>回收站</h1>
          <p>已删除的资产会暂存在这里。你可以恢复资产，或在确认无误后永久删除。</p>
        </div>
      </div>

      <div className="card trash-toolbar">
        <div className="trash-toolbar-main">
          <label className="trash-search">
            <Icon name="search-2" size={16} />
            <input
              className="input"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="搜索名称、资产编号、序列号"
              aria-label="搜索回收站"
            />
          </label>
          <CustomSelect
            value={categoryId}
            onChange={setCategoryId}
            options={[{ value: "", label: "全部分类" }, ...categories.map((item) => ({ value: item.id, label: item.name }))]}
          />
          <CustomSelect
            value={sort}
            onChange={(value) => setSort(value as "deleted_desc" | "deleted_asc")}
            options={[
              { value: "deleted_desc", label: "最近删除优先" },
              { value: "deleted_asc", label: "最早删除优先" }
            ]}
          />
        </div>
        <div className="trash-toolbar-actions">
          <button
            className="btn secondary trash-action-btn"
            disabled={!toolbarState.canRestoreSelected || busy}
            onClick={() => setConfirmState({ kind: "restore-many", ids: selectedIds })}
            type="button"
          >
            <Icon name="refresh" size={15} />
            <span>批量恢复</span>
            <span className="trash-action-count">{toolbarState.selectedCount}</span>
          </button>
          <button
            className="btn danger trash-action-btn"
            disabled={!toolbarState.canClearAll || busy}
            onClick={() => setConfirmState({ kind: "clear-all" })}
            type="button"
          >
            <Icon name="delete-bin-6" size={15} />
            <span>清空回收站</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="trash-loading-grid">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="card" style={{ height: 84 }} />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="card trash-empty">
          <strong>{emptyState.title}</strong>
          <p>{emptyState.description}</p>
          <Link className="btn" href="/">
            返回实物资产
          </Link>
        </div>
      ) : (
        <div className="card trash-table-card">
          <div className="trash-table-topbar">
            <div className="trash-table-meta" aria-live="polite">
              <span className="trash-table-count">当前 {visibleCount} 项</span>
              {toolbarState.selectedCount > 0 && <span className="trash-table-selection">已选 {toolbarState.selectedCount} 项</span>}
            </div>
            <p className="trash-table-hint">永久删除会移除关联附件、图片、维护记录和附加项。</p>
          </div>
          <table className="table trash-table">
            <thead>
              <tr>
                <th className="trash-check-col">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={() => setSelectedIds(allVisibleSelected ? [] : rows.map((row) => row.id))}
                    aria-label="全选回收站项目"
                  />
                </th>
                <th>资产</th>
                <th>分类</th>
                <th>状态</th>
                <th>价格</th>
                <th>位置</th>
                <th>删除时间</th>
                <th>附件</th>
                <th className="trash-actions-col">操作</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td className="trash-check-col">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(row.id)}
                      onChange={() => toggleSelected(row.id)}
                      aria-label={`选择 ${row.name}`}
                    />
                  </td>
                  <td>
                    <div className="asset-table-title">
                      <AssetCover src={row.coverImage} name={row.name} categoryName={row.category?.name} size="thumb" />
                      <span className="trash-asset-copy">
                        <div className="trash-asset-title-row">
                          <strong>{row.name}</strong>
                          {row.isSubscription && <span className="trash-origin-pill">订阅服务</span>}
                        </div>
                        <div className="trash-asset-meta-row">
                          <span className="mono">{row.assetCode}</span>
                        </div>
                      </span>
                    </div>
                  </td>
                  <td>{row.category?.name ?? "-"}</td>
                  <td>
                    <span className="pill">{statusLabel[row.status]}</span>
                  </td>
                  <td>{currency(row.price)}</td>
                  <td>{locationText(row)}</td>
                  <td>{dateText(row.deletedAt)}</td>
                  <td>
                    <span className="trash-attachment-badge">{row.attachmentCount}</span>
                  </td>
                  <td className="trash-actions-col">
                    <div className="trash-row-actions">
                      <button className="btn secondary trash-row-btn" onClick={() => setConfirmState({ kind: "restore-one", asset: row })} type="button">
                        <Icon name="refresh" size={14} />
                        恢复
                      </button>
                      <button className="btn danger-ghost trash-row-btn" onClick={() => setConfirmState({ kind: "delete-one", asset: row })} type="button">
                        <Icon name="delete-bin-6" size={14} />
                        永久删除
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}


      {games.length > 0 && (
        <div className="card trash-game-section">
          <div className="trash-section-head">
            <h2>游戏档案（{games.length}）</h2>
            <p>已移入回收站的游戏档案；恢复后回到游戏库，永久删除将级联清理持有版本、愿望与追加消费。</p>
          </div>
          <div className="trash-game-list">
            {games.map((game) => (
              <div className="trash-game-row" key={game.id}>
                <div className="trash-game-copy">
                  {game.coverImage && (
                    <img className="trash-game-cover" src={proxiedCoverUrl(game.coverImage) ?? undefined} alt={game.title} />
                  )}
                  <div className="trash-game-title-row">
                    <strong>{game.title}</strong>
                    <span className="pill">{gamePlayStatusLabel[game.playStatus] ?? game.playStatus}</span>
                  </div>
                  <div className="trash-game-meta">删除于 {dateText(game.deletedAt)}</div>
                </div>
                <div className="trash-row-actions">
                  <button className="btn secondary trash-row-btn" disabled={busy} onClick={() => restoreGame(game.id)} type="button">
                    <Icon name="refresh" size={14} />恢复
                  </button>
                  <button className="btn danger-ghost trash-row-btn" disabled={busy} onClick={() => deleteGame(game.id)} type="button">
                    <Icon name="delete-bin-6" size={14} />永久删除
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {dialog && (
        <div className="confirm-dialog-backdrop" onMouseDown={() => !busy && setConfirmState(null)}>
          <section className="confirm-dialog" onMouseDown={(event) => event.stopPropagation()} role="alertdialog" aria-modal="true">
            <div className="confirm-dialog-icon">
              <Icon name={dialog.icon} size={22} />
            </div>
            <div className="confirm-dialog-copy">
              <h2>{dialog.title}</h2>
              <p>{dialog.description}</p>
            </div>
            <div className="confirm-dialog-actions">
              <button className="btn secondary" disabled={busy} onClick={() => setConfirmState(null)} type="button">
                取消
              </button>
              <button className={`btn ${dialog.danger ? "danger" : ""}`.trim()} disabled={busy} onClick={submitConfirm} type="button">
                {busy ? "处理中" : dialog.confirmText}
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
