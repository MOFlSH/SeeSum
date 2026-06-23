"use client";

import { useEffect, useState } from "react";
import { DatePicker, isoDate, todayDate } from "@/components/date-picker";
import { Icon } from "@/components/icon";
import { CustomSelect } from "@/components/custom-select";
import { proxiedCoverUrl } from "@/lib/cover-proxy";
import type { Game, GameMediaFormat, GameStatus } from "@/lib/types";

type Props = {
  game?: Game | null;
  onClose: () => void;
  onSaved: () => void;
};

const PLATFORM_OPTIONS = [
  { value: "Steam", label: "Steam" },
  { value: "Switch", label: "Nintendo Switch" },
  { value: "PS5", label: "PlayStation 5" },
  { value: "PS4", label: "PlayStation 4" },
  { value: "Xbox", label: "Xbox" },
  { value: "Epic", label: "Epic Games" },
  { value: "GOG", label: "GOG" },
  { value: "AppStore", label: "App Store" },
  { value: "Other", label: "其他" }
];

const MEDIA_FORMAT_OPTIONS: { value: GameMediaFormat; label: string }[] = [
  { value: "Digital", label: "数字版" },
  { value: "Cartridge", label: "卡带" },
  { value: "Disc", label: "光盘" },
  { value: "SubscriptionIncluded", label: "订阅库" },
  { value: "Borrowed", label: "借用" },
  { value: "Gift", label: "礼物" }
];

const STATUS_OPTIONS: { value: GameStatus; label: string }[] = [
  { value: "WISHLIST", label: "想玩" },
  { value: "BACKLOG", label: "已拥有未开始" },
  { value: "PLAYING", label: "在玩" },
  { value: "FINISHED", label: "已通关" },
  { value: "COMPLETED", label: "全收集 / 白金" },
  { value: "PAUSED", label: "暂停" },
  { value: "DROPPED", label: "弃坑" },
  { value: "ARCHIVED", label: "归档" },
  { value: "SOLD", label: "已卖出" }
];

const REGION_OPTIONS = [
  { value: "", label: "不限区服" },
  { value: "CN", label: "国服 (CN)" },
  { value: "HK", label: "港服 (HK)" },
  { value: "JP", label: "日服 (JP)" },
  { value: "US", label: "美服 (US)" },
  { value: "EU", label: "欧服 (EU)" }
];

const CONSOLE_PLATFORMS = new Set(["Switch", "PS5", "PS4", "Xbox"]);
const PHYSICAL_MEDIA: GameMediaFormat[] = ["Cartridge", "Disc"];

export function GameForm({ game, onClose, onSaved }: Props) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [platform, setPlatform] = useState<string>(game?.platform ?? "Steam");
  const [mediaFormat, setMediaFormat] = useState<GameMediaFormat>(game?.mediaFormat ?? "Digital");
  const [status, setStatus] = useState<GameStatus>(game?.status ?? "BACKLOG");
  const [price, setPrice] = useState<number>(game?.price ?? 0);
  const [playtimeMinutes, setPlaytimeMinutes] = useState<number>(game?.playtimeMinutes ?? 0);
  const [rating, setRating] = useState<number>(game?.rating ?? 0);
  const [worthKeeping, setWorthKeeping] = useState<string>(game?.worthKeeping ?? "");
  const [notes, setNotes] = useState<string>(game?.notes ?? "");
  const [coverImage, setCoverImage] = useState<string>(game?.coverImage ?? "");
  const [showEvaluation, setShowEvaluation] = useState<boolean>(
    !!(game?.rating || game?.worthKeeping)
  );

  useEffect(() => {
    setPlatform(game?.platform ?? "Steam");
    setMediaFormat(game?.mediaFormat ?? "Digital");
    setStatus(game?.status ?? "BACKLOG");
    setPrice(game?.price ?? 0);
    setPlaytimeMinutes(game?.playtimeMinutes ?? 0);
    setRating(game?.rating ?? 0);
    setWorthKeeping(game?.worthKeeping ?? "");
    setNotes(game?.notes ?? "");
    setCoverImage(game?.coverImage ?? "");
    setShowEvaluation(!!(game?.rating || game?.worthKeeping));
  }, [game?.id]);

  // 主机平台自动切换载体为数字版（如果当前是订阅库/借用/礼物）
  useEffect(() => {
    if (CONSOLE_PLATFORMS.has(platform)) {
      if (!["Digital", "Cartridge", "Disc"].includes(mediaFormat)) {
        setMediaFormat("Digital");
      }
    }
  }, [platform, mediaFormat]);

  const isConsole = CONSOLE_PLATFORMS.has(platform);
  const isPhysical = PHYSICAL_MEDIA.includes(mediaFormat);
  const isSold = status === "SOLD";

  // 媒体格式选项：主机平台限制为数字版/卡带/光盘
  const availableMediaFormats = isConsole
    ? MEDIA_FORMAT_OPTIONS.filter((opt) => ["Digital", "Cartridge", "Disc"].includes(opt.value))
    : MEDIA_FORMAT_OPTIONS;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const payload = Object.fromEntries(formData.entries()) as Record<string, any>;

    // 校验主机平台必须明确载体
    if (isConsole && !["Digital", "Cartridge", "Disc"].includes(mediaFormat)) {
      setError(`${platform} 平台必须选择数字版、卡带或光盘`);
      return;
    }

    // 校验卖出状态：只有实体载体可以卖出
    if (isSold && !isPhysical) {
      setError("只有卡带或光盘游戏可以卖出");
      return;
    }

    const body: any = {
      title: payload.title,
      originalTitle: payload.originalTitle || null,
      sortTitle: payload.sortTitle || null,
      description: payload.description || null,
      coverImage: coverImage || null,
      platform,
      store: payload.store || null,
      mediaFormat,
      status,
      price: Number(payload.price ?? 0),
      currency: "CNY",
      purchaseDate: payload.purchaseDate || null,
      purchaseChannel: payload.purchaseChannel || null,
      orderNumber: payload.orderNumber || null,
      region: payload.region || null,
      developer: payload.developer || null,
      publisher: payload.publisher || null,
      releaseDate: payload.releaseDate || null,
      genres: payload.genres || null,
      playtimeMinutes: Number(payload.playtimeMinutes ?? 0),
      startedAt: payload.startedAt || null,
      finishedAt: payload.finishedAt || null,
      lastPlayedAt: payload.lastPlayedAt || null,
      rating: rating > 0 ? Number(rating) : null,
      worthKeeping: worthKeeping || null,
      notes: notes || null
    };

    if (isSold && isPhysical) {
      body.soldDate = payload.soldDate || null;
      body.soldPrice = payload.soldPrice ? Number(payload.soldPrice) : null;
      body.soldChannel = payload.soldChannel || null;
    }

    setSaving(true);
    setError(null);
    try {
      const res = await fetch(game ? `/api/games/${game.id}` : "/api/games", {
        method: game ? "PUT" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body)
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? "保存失败，请重试");
      }
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败，请重试");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="game-drawer-form">
      <div className="drawer-header-sticky">
        <div>
          <div className="eyebrow">{game ? "修改游戏" : "新增游戏"}</div>
          <h1>游戏库</h1>
        </div>
        <div className="drawer-header-actions" style={{ display: "flex", gap: "12px" }}>
          <button className="btn secondary" onClick={onClose} type="button" disabled={saving}>
            取消
          </button>
          <button className="btn" type="submit" disabled={saving}>
            {saving ? (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <Icon name="loader-4" className="seesum-spinner" />
                保存中
              </span>
            ) : "保存"}
          </button>
        </div>
      </div>

      {error && (
        <div className="form-error-banner">
          <Icon name="error-warning" />
          <span>{error}</span>
        </div>
      )}

      {/* 基础信息 */}
      <div className="form-section">
        <h3 className="section-title">
          <Icon name="file-list-3" size="card" />
          基础信息
        </h3>
        <div className="form-grid">
          <div className="field full">
            <label>游戏名称</label>
            <input className="input" name="title" required defaultValue={game?.title ?? ""} placeholder="例如 塞尔达传说：王国之泪" />
          </div>
          <div className="field">
            <label>外文 / 原始名称</label>
            <input className="input" name="originalTitle" defaultValue={game?.originalTitle ?? ""} placeholder="The Legend of Zelda: Tears of the Kingdom" />
          </div>
          <div className="field">
            <label>排序名</label>
            <input className="input" name="sortTitle" defaultValue={game?.sortTitle ?? ""} placeholder="用于列表排序" />
          </div>
          <div className="field full">
            <label>简介</label>
            <textarea className="textarea" name="description" defaultValue={game?.description ?? ""} placeholder="游戏简介或补充说明" />
          </div>
          <div className="field full">
            <label>封面图 URL</label>
            <input
              className="input"
              name="coverImage"
              value={coverImage}
              onChange={(e) => setCoverImage(e.target.value)}
              placeholder="https://..."
            />
            {coverImage && (
              <div className="game-cover-preview" style={{ marginTop: 8 }}>
                <img src={proxiedCoverUrl(coverImage) ?? undefined} alt="封面预览" style={{ width: 80, height: 100, objectFit: "cover", borderRadius: 6, border: "1px solid var(--line)" }} />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 平台与载体 */}
      <div className="form-section">
        <h3 className="section-title">
          <Icon name="gamepad" size="card" />
          平台与载体
        </h3>
        <div className="form-grid">
          <div className="field">
            <label>平台</label>
            <CustomSelect
              name="platform"
              value={platform}
              onChange={setPlatform}
              options={PLATFORM_OPTIONS}
              className="full-width"
            />
          </div>
          <div className="field">
            <label>载体形态</label>
            <CustomSelect
              name="mediaFormat"
              value={mediaFormat}
              onChange={(val) => setMediaFormat(val as GameMediaFormat)}
              options={availableMediaFormats}
              className="full-width"
            />
            {isConsole && (
              <span className="field-hint">{platform} 平台必须选择数字版、卡带或光盘</span>
            )}
          </div>
          <div className="field">
            <label>购买商店</label>
            <input className="input" name="store" defaultValue={game?.store ?? ""} placeholder="例如 Steam、Nintendo eShop、PlayStation Store" />
          </div>
          <div className="field">
            <label>区服</label>
            <CustomSelect
              name="region"
              value={game?.region ?? ""}
              onChange={(val) => {}}
              options={REGION_OPTIONS}
              className="full-width"
            />
          </div>
        </div>
      </div>

      {/* 购买信息 */}
      <div className="form-section">
        <h3 className="section-title">
          <Icon name="wallet" size="card" />
          购买信息
        </h3>
        <div className="form-grid">
          <div className="field">
            <label>本体购买价 (CNY)</label>
            <input
              className="input"
              name="price"
              type="number"
              step="0.01"
              value={price}
              onChange={(e) => setPrice(Number(e.target.value))}
            />
          </div>
          <DatePicker
            label="购买日期"
            name="purchaseDate"
            defaultValue={isoDate(game?.purchaseDate) || (!game ? todayDate() : "")}
          />
          <div className="field">
            <label>购买渠道</label>
            <input className="input" name="purchaseChannel" defaultValue={game?.purchaseChannel ?? ""} placeholder="例如 淘宝、京东、二手" />
          </div>
          <div className="field">
            <label>订单号</label>
            <input className="input" name="orderNumber" defaultValue={game?.orderNumber ?? ""} />
          </div>
        </div>
      </div>

      {/* 游玩状态 */}
      <div className="form-section">
        <h3 className="section-title">
          <Icon name="play-circle" size="card" />
          游玩状态
        </h3>
        <div className="form-grid">
          <div className="field">
            <label>游戏状态</label>
            <CustomSelect
              name="status"
              value={status}
              onChange={(val) => setStatus(val as GameStatus)}
              options={STATUS_OPTIONS}
              className="full-width"
            />
            {isSold && !isPhysical && (
              <span className="field-hint" style={{ color: "var(--danger)" }}>只有卡带或光盘游戏可以卖出</span>
            )}
          </div>
          <div className="field">
            <label>游玩时长 (分钟)</label>
            <input
              className="input"
              name="playtimeMinutes"
              type="number"
              step="1"
              min="0"
              value={playtimeMinutes}
              onChange={(e) => setPlaytimeMinutes(Number(e.target.value))}
            />
          </div>
          <DatePicker label="开始游玩" name="startedAt" defaultValue={isoDate(game?.startedAt)} />
          <DatePicker label="通关日期" name="finishedAt" defaultValue={isoDate(game?.finishedAt)} />
          <DatePicker label="最近游玩" name="lastPlayedAt" defaultValue={isoDate(game?.lastPlayedAt)} />
        </div>
      </div>

      {/* 实体版卖出信息 */}
      {isPhysical && isSold && (
        <div className="form-section">
          <h3 className="section-title">
            <Icon name="money-cny-circle" size="card" />
            卖出回血
          </h3>
          <div className="form-grid">
            <DatePicker label="卖出日期" name="soldDate" defaultValue={isoDate(game?.soldDate)} />
            <div className="field">
              <label>卖出价格 (CNY)</label>
              <input className="input" name="soldPrice" type="number" step="0.01" defaultValue={game?.soldPrice ?? ""} />
            </div>
            <div className="field">
              <label>卖出渠道</label>
              <input className="input" name="soldChannel" defaultValue={game?.soldChannel ?? ""} placeholder="例如 闲鱼、二手店" />
            </div>
          </div>
        </div>
      )}

      {/* 游戏元数据 */}
      <div className="form-section">
        <h3 className="section-title">
          <Icon name="information" size="card" />
          游戏资料
        </h3>
        <div className="form-grid">
          <div className="field">
            <label>开发商</label>
            <input className="input" name="developer" defaultValue={game?.developer ?? ""} placeholder="例如 Nintendo EPD" />
          </div>
          <div className="field">
            <label>发行商</label>
            <input className="input" name="publisher" defaultValue={game?.publisher ?? ""} placeholder="例如 Nintendo" />
          </div>
          <DatePicker label="发售日期" name="releaseDate" defaultValue={isoDate(game?.releaseDate)} />
          <div className="field">
            <label>类型 / 标签</label>
            <input className="input" name="genres" defaultValue={game?.genres ?? ""} placeholder="例如 Action, Adventure, RPG" />
          </div>
        </div>
      </div>

      {/* 价值评估（折叠） */}
      <div className="form-section collapsible-section">
        <button
          type="button"
          className="section-collapse-header"
          onClick={() => setShowEvaluation(!showEvaluation)}
        >
          <span className="section-title-text">
            <Icon name="heart-pulse" size="card" />
            价值评估 (选填)
          </span>
          <Icon name={showEvaluation ? "arrow-down-s" : "arrow-right-s"} size="card" />
        </button>
        {showEvaluation && (
          <div className="form-grid" style={{ marginTop: 12 }}>
            <div className="field">
              <label>保留意愿</label>
              <CustomSelect
                name="worthKeeping"
                value={worthKeeping}
                onChange={setWorthKeeping}
                options={[
                  { value: "", label: "选择保留意愿" },
                  { value: "keep", label: "保留" },
                  { value: "observe", label: "观察中" },
                  { value: "archive", label: "归档" }
                ]}
                className="full-width"
              />
            </div>
            <div className="field full">
              <label>综合评分</label>
              <div style={{ display: "flex", gap: 6, alignItems: "center", height: 38 }}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star === rating ? 0 : star)}
                    style={{ background: "none", border: "none", padding: 4, cursor: "pointer", color: star <= rating ? "#faad14" : "#bfbfbf" }}
                  >
                    <Icon name={star <= rating ? "star-fill" : "star-line"} size={20} />
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 备注 */}
      <div className="form-section">
        <h3 className="section-title">
          <Icon name="chat-3" size="card" />
          备注
        </h3>
        <div className="form-grid">
          <div className="field full">
            <textarea
              className="textarea"
              name="notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="记录存档、版本、账号绑定或其他补充信息..."
            />
          </div>
        </div>
      </div>
    </form>
  );
}
