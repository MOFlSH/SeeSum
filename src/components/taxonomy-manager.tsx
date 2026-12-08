"use client";

import Link from "next/link";
import type { CSSProperties } from "react";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { CustomSelect } from "@/components/custom-select";
import { taxonomyIcon } from "@/lib/category-icons";
import { currency } from "@/lib/format";
import type { Category, Tag } from "@/lib/types";

type TaxonomyData = {
  categories: Category[];
  tags: Tag[];
  summary: {
    categoryCount: number;
    tagCount: number;
    uncategorizedAssetCount: number;
    disabledCategoryCount: number;
  };
};

type CategoryDraft = {
  id?: string;
  name: string;
  icon: string;
  color: string;
  description: string;
  isEnabled: boolean;
};

type TagDraft = {
  id?: string;
  name: string;
  color: string;
  group: string;
  description: string;
};

const emptyData: TaxonomyData = {
  categories: [],
  tags: [],
  summary: { categoryCount: 0, tagCount: 0, uncategorizedAssetCount: 0, disabledCategoryCount: 0 }
};

const categoryIcons = [
  { key: "Laptop", label: "笔记本" },
  { key: "Monitor", label: "显示器" },
  { key: "Smartphone", label: "手机" },
  { key: "Tablet", label: "平板" },
  { key: "Headphones", label: "耳机" },
  { key: "Keyboard", label: "键盘" },
  { key: "Mouse", label: "鼠标" },
  { key: "Watch", label: "手表" },
  { key: "Printer", label: "打印机" },
  { key: "Router", label: "路由器" },
  { key: "Tv", label: "电视" },
  { key: "Plug", label: "电器" },
  { key: "Cloud", label: "云服务" },
  { key: "Sparkles", label: "收藏" },
  { key: "Home", label: "家居" },
  { key: "Sofa", label: "沙发" },
  { key: "Bed", label: "床" },
  { key: "Shirt", label: "衣物" },
  { key: "Camera", label: "相机" },
  { key: "Gamepad2", label: "游戏" },
  { key: "Wrench", label: "工具" },
  { key: "Hammer", label: "设备" },
  { key: "Scissors", label: "手作" },
  { key: "BookOpen", label: "书籍" },
  { key: "FileList", label: "资料" },
  { key: "Folder", label: "文件夹" },
  { key: "Archive", label: "收纳" },
  { key: "Car", label: "汽车" },
  { key: "Bike", label: "骑行" },
  { key: "Plane", label: "旅行" },
  { key: "Train", label: "通勤" },
  { key: "Suitcase", label: "箱包" },
  { key: "Gift", label: "礼物" },
  { key: "Trophy", label: "奖杯" },
  { key: "Music", label: "音乐" },
  { key: "Film", label: "影视" },
  { key: "Palette", label: "创作" },
  { key: "Plant", label: "植物" },
  { key: "Cup", label: "杯具" },
  { key: "Wallet", label: "钱包" },
  { key: "BankCard", label: "卡片" },
  { key: "HeartPulse", label: "健康" },
  { key: "FirstAid", label: "急救" },
  { key: "ShoppingBag", label: "购物" },
  { key: "Calendar", label: "日程" },
  { key: "Clock", label: "时间" },
  { key: "Shield", label: "防护" },
  { key: "Warning", label: "风险" },
  { key: "Service", label: "服务" },
  { key: "Box", label: "其它" }
];
const categoryColors = [
  "#698e79", "#7b8b72", "#8d9a7f", "#a4ad8a", "#c3c7a4",
  "#6d8c89", "#7899a0", "#8fa7b0", "#a9b4bf", "#c2c8cf",
  "#817b96", "#9b8fa5", "#b4a8b7", "#c8bdc3", "#d8d0d1",
  "#8f7d6a", "#a6937d", "#b9a895", "#cbbdab", "#ddd3c4",
  "#9b756d", "#b08379", "#c49a8a", "#d2b0a1", "#e1c8bb",
  "#8d8662", "#a49c70", "#bbb184", "#cec49d", "#ded6bd",
  "#6d7370", "#81867c", "#989c91", "#afb1a6", "#c9c9bd"
];
const tagColors = [
  "#d8eadf", "#e8ecd9", "#ece7dc", "#e1e7d6", "#d7ead5",
  "#eadfd8", "#e8e2c9", "#dce8d2", "#d7e4df", "#e4e0d2",
  "#dde5ea", "#e3dfe8", "#eadcdf", "#e6e0d0", "#d8ded6"
];
const defaultTagGroups = ["使用频率", "价值判断", "使用场景", "风险提醒"];

function newCategoryDraft(): CategoryDraft {
  return { name: "", icon: "Box", color: "#698e79", description: "", isEnabled: true };
}

function newTagDraft(): TagDraft {
  return { name: "", color: "#d8eadf", group: "使用频率", description: "" };
}

function categoryDraft(category: Category): CategoryDraft {
  return {
    id: category.id,
    name: category.name,
    icon: category.icon ?? "Box",
    color: category.color,
    description: category.description ?? "",
    isEnabled: category.isEnabled
  };
}

function tagDraft(tag: Tag): TagDraft {
  return {
    id: tag.id,
    name: tag.name,
    color: tag.color,
    group: tag.group ?? "",
    description: tag.description ?? ""
  };
}

export function TaxonomyManager() {
  const [data, setData] = useState<TaxonomyData>(emptyData);
  const [loading, setLoading] = useState(true);
  const [categorySearch, setCategorySearch] = useState("");
  const [tagSearch, setTagSearch] = useState("");
  const [categoryForm, setCategoryForm] = useState<CategoryDraft | null>(null);
  const [tagForm, setTagForm] = useState<TagDraft | null>(null);
  const [deleteCategory, setDeleteCategory] = useState<Category | null>(null);
  const [deleteTag, setDeleteTag] = useState<Tag | null>(null);
  const [mergeTag, setMergeTag] = useState<Tag | null>(null);
  const [migrateToCategoryId, setMigrateToCategoryId] = useState("");
  const [targetTagId, setTargetTagId] = useState("");
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    setLoading(true);
    const res = await fetch("/api/taxonomy");
    setData(await res.json());
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  function notice(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(""), 2200);
  }

  const filteredCategories = useMemo(() => {
    const keyword = categorySearch.trim().toLowerCase();
    return data.categories.filter((item) => !keyword || `${item.name}${item.description ?? ""}`.toLowerCase().includes(keyword));
  }, [data.categories, categorySearch]);

  const filteredTags = useMemo(() => {
    const keyword = tagSearch.trim().toLowerCase();
    return data.tags.filter((item) => !keyword || `${item.name}${item.group ?? ""}${item.description ?? ""}`.toLowerCase().includes(keyword));
  }, [data.tags, tagSearch]);

  const groupedTags = useMemo(() => {
    const groups = new Map<string, Tag[]>();
    for (const tag of filteredTags) {
      const group = tag.group || "未分组";
      groups.set(group, [...(groups.get(group) ?? []), tag]);
    }
    return Array.from(groups.entries());
  }, [filteredTags]);

  const availableTagGroups = useMemo(() => {
    const groups = new Set(defaultTagGroups);
    for (const tag of data.tags) {
      if (tag.group) groups.add(tag.group);
    }
    if (tagForm?.group) groups.add(tagForm.group);
    return Array.from(groups);
  }, [data.tags, tagForm?.group]);

  async function saveCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!categoryForm) return;
    setBusy(true);
    const res = await fetch("/api/taxonomy", {
      method: categoryForm.id ? "PUT" : "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "category", ...categoryForm })
    });
    setBusy(false);
    if (!res.ok) return notice((await res.json()).error ?? "保存分类失败");
    setCategoryForm(null);
    await load();
    notice(categoryForm.id ? "分类已更新" : "分类已新增");
  }

  async function saveTag(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tagForm) return;
    setBusy(true);
    const res = await fetch("/api/taxonomy", {
      method: tagForm.id ? "PUT" : "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "tag", ...tagForm })
    });
    setBusy(false);
    if (!res.ok) return notice((await res.json()).error ?? "保存标签失败");
    setTagForm(null);
    await load();
    notice(tagForm.id ? "标签已更新" : "标签已新增");
  }

  async function toggleCategory(category: Category) {
    await fetch("/api/taxonomy", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "toggleCategory", id: category.id, isEnabled: !category.isEnabled })
    });
    await load();
    notice(category.isEnabled ? "分类已停用" : "分类已启用");
  }

  async function confirmDeleteCategory() {
    if (!deleteCategory) return;
    setBusy(true);
    const res = await fetch("/api/taxonomy", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "category", id: deleteCategory.id, migrateToCategoryId })
    });
    setBusy(false);
    if (!res.ok) return notice((await res.json()).error ?? "删除分类失败");
    setDeleteCategory(null);
    setMigrateToCategoryId("");
    await load();
    notice("分类已删除");
  }

  async function confirmDeleteTag() {
    if (!deleteTag) return;
    setBusy(true);
    const res = await fetch("/api/taxonomy", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "tag", id: deleteTag.id })
    });
    setBusy(false);
    if (!res.ok) return notice((await res.json()).error ?? "删除标签失败");
    setDeleteTag(null);
    await load();
    notice("标签已删除，资产保留不变");
  }

  async function confirmMergeTag() {
    if (!mergeTag) return;
    setBusy(true);
    const res = await fetch("/api/taxonomy", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "mergeTag", sourceTagId: mergeTag.id, targetTagId })
    });
    setBusy(false);
    if (!res.ok) return notice((await res.json()).error ?? "合并标签失败");
    setMergeTag(null);
    setTargetTagId("");
    await load();
    notice("标签已合并");
  }

  return (
    <section className="taxonomy-page">
      <div className="page-head taxonomy-head">
        <div>
          <div className="breadcrumb">设置 / 分类与标签</div>
          <h1>分类与标签</h1>
          <p>分类用于资产主归属，标签用于补充使用频率、价值判断与场景。</p>
        </div>
      </div>

      <div className="taxonomy-overview">
        <div><span>分类数量</span><strong>{data.summary.categoryCount}</strong></div>
        <div><span>标签数量</span><strong>{data.summary.tagCount}</strong></div>
        <div><span>未分类资产</span><strong>{data.summary.uncategorizedAssetCount}</strong></div>
        <div><span>停用分类</span><strong>{data.summary.disabledCategoryCount}</strong></div>
      </div>

      <div className="taxonomy-layout">
        <section className="card taxonomy-panel">
          <div className="taxonomy-panel-head">
            <div><h2>分类管理</h2><p>一个资产只属于一个分类，用于统计和主筛选。</p></div>
            <button className="btn" onClick={() => setCategoryForm(newCategoryDraft())}><Icon name="add" size="card" />新增分类</button>
          </div>
          <input className="input" placeholder="搜索分类" value={categorySearch} onChange={(event) => setCategorySearch(event.target.value)} />
          <div className="taxonomy-category-list">
            {filteredCategories.map((category) => (
              <article className="taxonomy-category-card" key={category.id}>
                <div className="taxonomy-category-icon" style={{ background: category.color }}>
                  <Icon name={taxonomyIcon(category.icon, category.name)} size={20} />
                </div>
                <div className="taxonomy-category-main">
                  <div className="taxonomy-title-row">
                    <strong>{category.name}</strong>
                    <span className={`taxonomy-status ${category.isEnabled ? "enabled" : ""}`}>{category.isEnabled ? "启用" : "停用"}</span>
                  </div>
                  <p>{category.description || "暂无描述"}</p>
                  <div className="taxonomy-meta-row">
                    <span>{category.assetCount ?? 0} 件资产</span>
                    <span>{currency(category.totalCost ?? 0)}</span>
                  </div>
                </div>
                <details className="taxonomy-actions">
                  <summary aria-label={`${category.name} 更多操作`}><Icon name="more-2" size={16} /></summary>
                  <div>
                    <button onClick={() => setCategoryForm(categoryDraft(category))}>编辑</button>
                    <Link href={`/assets?categoryId=${category.id}`}>查看资产</Link>
                    <button onClick={() => toggleCategory(category)}>{category.isEnabled ? "停用" : "启用"}</button>
                    <button className="danger" onClick={() => { setDeleteCategory(category); setMigrateToCategoryId(""); }}>删除</button>
                  </div>
                </details>
              </article>
            ))}
            {!loading && filteredCategories.length === 0 && <div className="empty">没有匹配的分类。</div>}
          </div>
        </section>

        <section className="card taxonomy-panel">
          <div className="taxonomy-panel-head">
            <div><h2>标签管理</h2><p>标签可以多选，用来标记使用频率、价值判断和风险。</p></div>
            <button className="btn" onClick={() => setTagForm(newTagDraft())}><Icon name="add" size="card" />新增标签</button>
          </div>
          <input className="input" placeholder="搜索标签" value={tagSearch} onChange={(event) => setTagSearch(event.target.value)} />
          <div className="taxonomy-tag-groups">
            {groupedTags.map(([group, tags]) => (
              <div className="taxonomy-tag-group" key={group}>
                <h3>{group}</h3>
                <div className="taxonomy-chip-row">
                  {tags.map((tag) => (
                    <details className="taxonomy-tag-chip" key={tag.id} style={{ "--tag-color": tag.color } as CSSProperties}>
                      <summary>
                        <span>{tag.name}</span>
                        <em>{tag.assetCount ?? 0}</em>
                        <Icon name="more-2" size={13} />
                      </summary>
                      <div>
                        <button onClick={() => setTagForm(tagDraft(tag))}>编辑</button>
                        <Link href={`/assets?tagId=${tag.id}`}>查看资产</Link>
                        <button onClick={() => { setMergeTag(tag); setTargetTagId(""); }}>合并</button>
                        <button className="danger" onClick={() => setDeleteTag(tag)}>删除</button>
                      </div>
                    </details>
                  ))}
                </div>
              </div>
            ))}
            {!loading && groupedTags.length === 0 && <div className="empty">没有匹配的标签。</div>}
          </div>
        </section>
      </div>

      {categoryForm && (
        <div className="taxonomy-modal-backdrop">
          <form className="taxonomy-modal" onSubmit={saveCategory}>
            <h2>{categoryForm.id ? "编辑分类" : "新增分类"}</h2>
            <label>分类名称<input className="input" required value={categoryForm.name} onChange={(event) => setCategoryForm({ ...categoryForm, name: event.target.value })} /></label>
            <label>图标</label>
            <div className="taxonomy-option-grid">
              {categoryIcons.map((icon) => (
                <button
                  type="button"
                  className={categoryForm.icon === icon.key ? "active" : ""}
                  onClick={() => setCategoryForm({ ...categoryForm, icon: icon.key })}
                  key={icon.key}
                  title={icon.label}
                  aria-label={icon.label}
                >
                  <Icon name={taxonomyIcon(icon.key)} size={18} />
                </button>
              ))}
            </div>
            <label>颜色</label>
            <div className="taxonomy-swatch-row">
              {categoryColors.map((color) => <button type="button" className={categoryForm.color === color ? "active" : ""} style={{ background: color }} onClick={() => setCategoryForm({ ...categoryForm, color })} key={color} aria-label={color} />)}
            </div>
            <label>描述<textarea className="textarea" value={categoryForm.description} onChange={(event) => setCategoryForm({ ...categoryForm, description: event.target.value })} /></label>
            <label className="taxonomy-switch"><input type="checkbox" checked={categoryForm.isEnabled} onChange={(event) => setCategoryForm({ ...categoryForm, isEnabled: event.target.checked })} />启用分类</label>
            <div className="taxonomy-modal-actions">
              <button className="btn" type="submit" disabled={busy}>{busy ? "保存中" : "保存"}</button>
              <button className="btn secondary" type="button" onClick={() => setCategoryForm(null)} disabled={busy}>取消</button>
            </div>
          </form>
        </div>
      )}

      {tagForm && (
        <div className="taxonomy-modal-backdrop">
          <form className="taxonomy-modal" onSubmit={saveTag}>
            <h2>{tagForm.id ? "编辑标签" : "新增标签"}</h2>
            <label>标签名称<input className="input" required value={tagForm.name} onChange={(event) => setTagForm({ ...tagForm, name: event.target.value })} /></label>
            <label>分组
              <CustomSelect
                value={tagForm.group}
                onChange={(val) => setTagForm({ ...tagForm, group: val })}
                options={availableTagGroups.map((group) => ({ value: group, label: group }))}
                className="full-width"
              />
            </label>
            <label>颜色</label>
            <div className="taxonomy-swatch-row">
              {tagColors.map((color) => <button type="button" className={tagForm.color === color ? "active" : ""} style={{ background: color }} onClick={() => setTagForm({ ...tagForm, color })} key={color} aria-label={color} />)}
            </div>
            <label>说明<textarea className="textarea" value={tagForm.description} onChange={(event) => setTagForm({ ...tagForm, description: event.target.value })} /></label>
            <div className="taxonomy-modal-actions">
              <button className="btn" type="submit" disabled={busy}>{busy ? "保存中" : "保存"}</button>
              <button className="btn secondary" type="button" onClick={() => setTagForm(null)} disabled={busy}>取消</button>
            </div>
          </form>
        </div>
      )}

      {deleteCategory && (
        <div className="taxonomy-modal-backdrop">
          <div className="taxonomy-modal">
            <h2>删除分类</h2>
            <p>确定删除「{deleteCategory.name}」吗？{(deleteCategory.assetCount ?? 0) > 0 ? " 删除前需要把资产迁移到其它分类。" : "该分类下没有资产，可以直接删除。"}</p>
            {(deleteCategory.assetCount ?? 0) > 0 && (
              <label>迁移到
                <CustomSelect
                  value={migrateToCategoryId}
                  onChange={setMigrateToCategoryId}
                  options={[
                    { value: "", label: "选择目标分类" },
                    ...data.categories
                      .filter((item) => item.id !== deleteCategory.id)
                      .map((item) => ({ value: item.id, label: item.name }))
                  ]}
                  placeholder="选择目标分类"
                  className="full-width"
                />
              </label>
            )}
            <div className="taxonomy-modal-actions">
              <button className="btn danger" onClick={confirmDeleteCategory} disabled={busy}>确认删除</button>
              <button className="btn secondary" onClick={() => setDeleteCategory(null)} disabled={busy}>取消</button>
            </div>
          </div>
        </div>
      )}

      {deleteTag && (
        <div className="taxonomy-modal-backdrop">
          <div className="taxonomy-modal">
            <h2>删除标签</h2>
            <p>删除「{deleteTag.name}」只会解除它与资产的关联，不会删除任何资产。</p>
            <div className="taxonomy-modal-actions">
              <button className="btn danger" onClick={confirmDeleteTag} disabled={busy}>确认删除</button>
              <button className="btn secondary" onClick={() => setDeleteTag(null)} disabled={busy}>取消</button>
            </div>
          </div>
        </div>
      )}

      {mergeTag && (
        <div className="taxonomy-modal-backdrop">
          <div className="taxonomy-modal">
            <h2>合并标签</h2>
            <p>将「{mergeTag.name}」关联的资产迁移到目标标签，然后删除当前标签。</p>
            <label>目标标签
              <CustomSelect
                value={targetTagId}
                onChange={setTargetTagId}
                options={[
                  { value: "", label: "选择目标标签" },
                  ...data.tags
                    .filter((item) => item.id !== mergeTag.id)
                    .map((item) => ({
                      value: item.id,
                      label: item.group ? `${item.group} / ${item.name}` : item.name
                    }))
                ]}
                placeholder="选择目标标签"
                className="full-width"
              />
            </label>
            <div className="taxonomy-modal-actions">
              <button className="btn" onClick={confirmMergeTag} disabled={busy}>确认合并</button>
              <button className="btn secondary" onClick={() => setMergeTag(null)} disabled={busy}>取消</button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="asset-toast taxonomy-toast">{toast}</div>}
    </section>
  );
}
