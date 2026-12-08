"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { CustomSelect } from "@/components/custom-select";
import { currency } from "@/lib/format";
import type { Category, Location, Tag } from "@/lib/types";

export function MetaManager({ mode }: { mode: "taxonomy" | "locations" }) {
  const [meta, setMeta] = useState<{ categories: Category[]; tags: Tag[]; locations: Location[] }>({ categories: [], tags: [], locations: [] });
  const [name, setName] = useState("");
  const [parentId, setParentId] = useState("");

  async function load() {
    setMeta(await (await fetch("/api/meta")).json());
  }

  useEffect(() => { load(); }, []);

  async function create(type: "category" | "tag" | "location") {
    if (!name.trim()) return;
    await fetch("/api/meta", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ type, name, parentId }) });
    setName("");
    setParentId("");
    load();
  }

  if (mode === "locations") {
    return (
      <section>
        <div className="page-head">
          <div><div className="eyebrow">位置管理</div><h1>层级位置</h1><p>按家里、公司、房间和容器记录资产所在位置。</p></div>
        </div>
        <div className="card" style={{ marginBottom: 16 }}>
          <div className="toolbar" style={{ gridTemplateColumns: "1fr 220px auto" }}>
            <input className="input" placeholder="新位置名称" value={name} onChange={(event) => setName(event.target.value)} aria-label="新位置名称" />
            <CustomSelect
              value={parentId}
              onChange={setParentId}
              options={[
                { value: "", label: "无上级位置" },
                ...meta.locations.map((item) => ({ value: item.id, label: item.name }))
              ]}
              style={{ width: "220px" }}
            />
            <button className="btn" onClick={() => create("location")}><Icon name="add" size="card" />新增位置</button>
          </div>
        </div>
        <div className="grid cols-3">
          {meta.locations.map((item) => {
            const amount = item.assets?.reduce((sum, asset) => sum + asset.price, 0) ?? 0;
            return <div className="card" key={item.id}><h3>{item.parent ? `${item.parent.name} / ${item.name}` : item.name}</h3><p>{item.assets?.length ?? 0} 件资产</p><span className="pill">{currency(amount)}</span></div>;
          })}
        </div>
      </section>
    );
  }

  return (
    <section>
      <div className="page-head">
        <div><div className="eyebrow">分类与标签</div><h1>分类管理</h1><p>第一版采用一级分类，标签用于补充使用频率、价值判断与场景。</p></div>
      </div>
      <div className="grid cols-2">
        <div className="card">
          <h2>分类</h2>
          <div className="button-row" style={{ marginBottom: 12 }}>
            <input className="input" placeholder="新增分类" value={name} onChange={(event) => setName(event.target.value)} aria-label="新增分类" />
            <button className="btn" onClick={() => create("category")}><Icon name="add" size="card" />添加</button>
          </div>
          <div className="list">{meta.categories.map((item) => <div className="list-item" key={item.id}><span><strong>{item.name}</strong><span className="muted" style={{ display: "block" }}>{item.isEnabled ? "启用" : "停用"}</span></span><span className="pill" style={{ background: item.color, color: "#fcfcf7" }}>{item.icon ?? "Box"}</span></div>)}</div>
        </div>
        <div className="card">
          <h2>标签</h2>
          <div className="button-row" style={{ marginBottom: 12 }}>
            <input className="input" placeholder="新增标签" value={name} onChange={(event) => setName(event.target.value)} aria-label="新增标签" />
            <button className="btn" onClick={() => create("tag")}><Icon name="add" size="card" />添加</button>
          </div>
          <div className="button-row">{meta.tags.map((item) => <span className="pill green" key={item.id}>{item.name}</span>)}</div>
        </div>
      </div>
    </section>
  );
}
