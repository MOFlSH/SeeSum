"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/icon";
import { isAbortError } from "@/lib/request-abort";

type SearchData = {
  assets: Array<{ id: string; name: string; isSubscription: boolean; status: string; category: { name: string } | null }>;
  games: Array<{ id: string; title: string; platform: string; status: string }>;
};

type Command = {
  id: string;
  label: string;
  hint: string;
  href: string;
  icon: string;
  group: string;
};

const quickCommands: Command[] = [
  { id: "new-asset", label: "新增资产", hint: "打开资产记录抽屉", href: "/assets?new=1", icon: "add-circle", group: "快捷操作" },
  { id: "new-subscription", label: "新增订阅", hint: "记录新的服务订阅", href: "/subscriptions?new=1", icon: "repeat-2", group: "快捷操作" },
  { id: "assets", label: "所有资产", hint: "浏览、筛选与管理资产", href: "/assets", icon: "box-3", group: "页面" },
  { id: "subscriptions", label: "订阅服务", hint: "查看续费与周期支出", href: "/subscriptions", icon: "repeat-2", group: "页面" },
  { id: "games", label: "游戏库", hint: "管理游戏版本与消费记录", href: "/games", icon: "gamepad", group: "页面" },
  { id: "insights", label: "统计分析", hint: "统一查看实物、订阅与游戏统计", href: "/insights", icon: "line-chart", group: "页面" },
  { id: "reminders", label: "提醒中心", hint: "处理续费、保修与自定义提醒", href: "/reminders", icon: "notification-3", group: "页面" },
  { id: "settings", label: "设置", hint: "主题、币种与集成设置", href: "/settings", icon: "settings-4", group: "页面" }
];

export function CommandPalette() {
  const router = useRouter();
  const pathname = usePathname();
  const inputRef = useRef<HTMLInputElement>(null);
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [data, setData] = useState<SearchData>({ assets: [], games: [] });
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => { setMounted(true); }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((current) => !current);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => { setOpen(false); }, [pathname]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setData({ assets: [], games: [] });
    setActiveIndex(0);
    window.setTimeout(() => inputRef.current?.focus(), 0);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [open]);

  useEffect(() => {
    const term = query.trim();
    if (!term) {
      setData({ assets: [], games: [] });
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: controller.signal });
        if (!response.ok) throw new Error("搜索失败");
        setData(await response.json());
      } catch (error) {
        if (!isAbortError(error, controller.signal)) setData({ assets: [], games: [] });
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const commands = useMemo<Command[]>(() => {
    const term = query.trim().toLocaleLowerCase("zh-CN");
    if (!term) return quickCommands;

    const pages = quickCommands.filter((item) => `${item.label}${item.hint}`.toLocaleLowerCase("zh-CN").includes(term));
    const assets = data.assets.map((asset) => ({
      id: `asset-${asset.id}`,
      label: asset.name,
      hint: asset.isSubscription ? `订阅服务 · ${asset.category?.name ?? "未分类"}` : `资产 · ${asset.category?.name ?? "未分类"}`,
      href: `/assets/${asset.id}`,
      icon: asset.isSubscription ? "repeat-2" : "box-3",
      group: "记录"
    }));
    const games = data.games.map((game) => ({
      id: `game-${game.id}`,
      label: game.title,
      hint: `游戏 · ${game.platform}`,
      href: `/games/${game.id}`,
      icon: "gamepad",
      group: "记录"
    }));
    return [...assets, ...games, ...pages];
  }, [data, query]);

  useEffect(() => { setActiveIndex(0); }, [commands.length, query]);

  function navigate(command: Command) {
    setOpen(false);
    router.push(command.href);
  }

  function onInputKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) => commands.length ? (index + 1) % commands.length : 0);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => commands.length ? (index - 1 + commands.length) % commands.length : 0);
    } else if (event.key === "Enter" && commands[activeIndex]) {
      event.preventDefault();
      navigate(commands[activeIndex]);
    }
  }

  return (
    <>
      <button className="command-trigger" type="button" onClick={() => setOpen(true)} aria-label="打开快速访问">
        <Icon name="search-2" size={16} />
        <span>快速访问</span>
        <kbd>Ctrl K</kbd>
      </button>
      {mounted && open && createPortal(
        <div className="command-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setOpen(false);
        }}>
          <section className="command-dialog" role="dialog" aria-modal="true" aria-label="快速访问">
            <div className="command-search-row">
              <Icon name="search-2" size={20} />
              <input
                ref={inputRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={onInputKeyDown}
                placeholder="搜索资产、订阅、游戏或页面…"
                aria-label="搜索"
                aria-controls="command-results"
                aria-activedescendant={commands[activeIndex] ? `command-${commands[activeIndex].id}` : undefined}
              />
              <kbd>Esc</kbd>
            </div>
            <div className="command-results" id="command-results" role="listbox" aria-label="搜索结果">
              {loading && <div className="command-status"><span className="seesum-spinner"><Icon name="loader-4" /></span>正在查找…</div>}
              {!loading && commands.length === 0 && <div className="command-empty"><Icon name="search-eye" size={24} /><strong>没有找到匹配内容</strong><span>换一个名称或关键词试试。</span></div>}
              {!loading && commands.map((command, index) => (
                <button
                  id={`command-${command.id}`}
                  key={command.id}
                  className={`command-item ${index === activeIndex ? "active" : ""}`}
                  type="button"
                  role="option"
                  aria-selected={index === activeIndex}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => navigate(command)}
                >
                  <span className="command-item-icon"><Icon name={command.icon} size={18} /></span>
                  <span className="command-item-copy"><strong>{command.label}</strong><small>{command.hint}</small></span>
                  <span className="command-item-group">{command.group}</span>
                </button>
              ))}
            </div>
            <footer className="command-footer"><span><kbd>↑</kbd><kbd>↓</kbd> 选择</span><span><kbd>↵</kbd> 打开</span></footer>
          </section>
        </div>,
        document.body
      )}
    </>
  );
}
