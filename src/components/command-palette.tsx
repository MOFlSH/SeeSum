"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/icon";
import { isAbortError } from "@/lib/request-abort";
import { lockBodyScroll } from "@/lib/body-scroll-lock";
import { navigationEntries } from "@/lib/navigation-config";

type SearchData = {
  assets: Array<{ id: string; name: string; isSubscription: boolean; status: string; category: { name: string } | null }>;
  games: Array<{ id: string; title: string; playStatus: string; platforms: string[] }>;
};

type Command = {
  id: string;
  label: string;
  hint: string;
  href: string;
  icon: string;
  group: string;
};

const quickActions: Command[] = [
  { id: "new-asset", label: "新增实物资产", hint: "打开实物资产记录抽屉", href: "/assets?new=1", icon: "add-circle", group: "快捷操作" },
  { id: "new-subscription", label: "新增订阅", hint: "记录新的服务订阅", href: "/subscriptions?new=1", icon: "repeat-2", group: "快捷操作" },
  { id: "new-game", label: "新增游戏", hint: "打开游戏记录表单", href: "/games?new=1", icon: "add-circle", group: "快捷操作" }
];

const pageCommands: Command[] = navigationEntries.map((item) => ({
  id: `page-${item.href === "/" ? "home" : item.href.slice(1).replaceAll("/", "-")}`,
  label: item.label,
  hint: item.description,
  href: item.href,
  icon: item.icon,
  group: "页面"
}));

export function CommandPalette() {
  const router = useRouter();
  const pathname = usePathname();
  const inputRef = useRef<HTMLInputElement>(null);
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [data, setData] = useState<SearchData>({ assets: [], games: [] });
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [retryToken, setRetryToken] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [shortcutLabel, setShortcutLabel] = useState("Ctrl K");
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => { setMounted(true); }, []);

  useEffect(() => {
    if (/Mac|iPhone|iPad/.test(navigator.platform)) setShortcutLabel("⌘ K");
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((current) => {
          if (current) {
            window.setTimeout(() => {
              const trigger = triggerRef.current;
              if (trigger && trigger.getClientRects().length > 0) trigger.focus();
            }, 0);
          }
          return !current;
        });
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
    setSearchError(false);
    setActiveIndex(0);
    window.setTimeout(() => inputRef.current?.focus(), 0);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    return lockBodyScroll();
  }, [open]);

  useEffect(() => {
    const term = query.trim();
    if (!term) {
      setData({ assets: [], games: [] });
      setSearchError(false);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setSearchError(false);
      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: controller.signal });
        if (!response.ok) throw new Error("搜索失败");
        setData(await response.json());
      } catch (error) {
        if (!isAbortError(error, controller.signal)) {
          setData({ assets: [], games: [] });
          setSearchError(true);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, retryToken]);

  const commands = useMemo<Command[]>(() => {
    const term = query.trim().toLocaleLowerCase("zh-CN");
    if (!term) return [...quickActions, ...pageCommands];

    const pages = [...quickActions, ...pageCommands].filter((item) => `${item.label}${item.hint}`.toLocaleLowerCase("zh-CN").includes(term));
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
      hint: `游戏 · ${game.platforms.length > 0 ? game.platforms.join(" / ") : "未记录平台"}`,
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

  function closePalette() {
    setOpen(false);
    window.setTimeout(() => {
      const trigger = triggerRef.current;
      if (trigger && trigger.getClientRects().length > 0) trigger.focus();
    }, 0);
  }

  function onInputKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      // 移动端抽屉同时打开时，Escape 只关闭最上层的命令面板。
      event.stopPropagation();
      closePalette();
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
      <button ref={triggerRef} className="command-trigger" type="button" onClick={() => setOpen(true)} aria-label="打开快速访问" aria-keyshortcuts="Control+K Meta+K" title="打开快速访问">
        <Icon name="search-2" size={16} />
        <span>快速访问</span>
        <kbd>{shortcutLabel}</kbd>
      </button>
      {mounted && open && createPortal(
        <div className="command-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) closePalette();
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
              {!loading && searchError && (
                <div className="command-error" role="alert">
                  <Icon name="error-warning" size={24} />
                  <strong>搜索暂时不可用</strong>
                  <span>请检查网络连接后重试。</span>
                  <button className="btn secondary" type="button" onClick={() => setRetryToken((value) => value + 1)}>重试</button>
                </div>
              )}
              {!loading && !searchError && commands.length === 0 && <div className="command-empty"><Icon name="search-eye" size={24} /><strong>没有找到匹配内容</strong><span>换一个名称或关键词试试。</span></div>}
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
