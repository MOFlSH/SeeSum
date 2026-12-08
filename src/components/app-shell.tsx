"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useSlidingIndicator } from "@/components/use-sliding-indicator";
import { useSidebarMotion } from "@/components/use-sidebar-motion";
import { Icon } from "@/components/icon";
import { CommandPalette } from "@/components/command-palette";
import { lockBodyScroll } from "@/lib/body-scroll-lock";
import { dismissReminderCenterItems, type ReminderCenterItem } from "@/lib/reminder-center";
import {
  readDismissedReminderKeys,
  reminderCenterChangeEvent,
  reminderCenterSyncStorageKey,
  reminderDismissedStorageKey
} from "@/lib/reminder-center-state";
import { resolveActiveNavHref } from "@/lib/navigation-state";
import { navigationEntries, navigationGroups } from "@/lib/navigation-config";
import { parseSidebarCollapsed, sidebarCollapsedStorageKey } from "@/lib/navigation-preferences";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [section, setSection] = useState<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [reminderCount, setReminderCount] = useState<number | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const mobileNavToggleRef = useRef<HTMLButtonElement>(null);
  const mobileNavCloseRef = useRef<HTMLButtonElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const navListRef = useRef<HTMLElement>(null);
  const navIndicatorRef = useSlidingIndicator(navListRef, ".nav-item.active");
  const animateSidebarChange = useSidebarMotion(sidebarRef);

  useEffect(() => {
    const root = document.documentElement;
    const pointer = () => { root.dataset.inputMethod = "pointer"; };
    const keyboard = () => { root.dataset.inputMethod = "keyboard"; };
    document.addEventListener("pointerdown", pointer, true);
    document.addEventListener("keydown", keyboard, true);
    return () => {
      document.removeEventListener("pointerdown", pointer, true);
      document.removeEventListener("keydown", keyboard, true);
      delete root.dataset.inputMethod;
    };
  }, []);

  useEffect(() => {
    const syncSection = () => setSection(document.body.dataset.seesumSection ?? null);
    syncSection();
    const observer = new MutationObserver(syncSection);
    observer.observe(document.body, { attributes: true, attributeFilter: ["data-seesum-section"] });
    window.addEventListener("seesum-section-change", syncSection);
    return () => {
      observer.disconnect();
      window.removeEventListener("seesum-section-change", syncSection);
    };
  }, [pathname]);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [pathname]);

  useEffect(() => {
    const rootPreference = parseSidebarCollapsed(document.documentElement.dataset.sidebarCollapsed ?? null);
    let storedPreference = false;
    try {
      storedPreference = parseSidebarCollapsed(window.localStorage.getItem(sidebarCollapsedStorageKey));
    } catch {
      // 存储不可用时使用首屏脚本已经应用的偏好，导航仍可正常使用。
    }
    const initialPreference = rootPreference || storedPreference;
    setSidebarCollapsed(initialPreference);
    document.documentElement.dataset.sidebarCollapsed = String(initialPreference);
  }, []);

  function toggleSidebar(event: React.MouseEvent<HTMLButtonElement>) {
    const next = !sidebarCollapsed;
    animateSidebarChange(() => {
      document.documentElement.dataset.sidebarCollapsed = String(next);
      setSidebarCollapsed(next);
    }, event.detail > 0);
    try {
      window.localStorage.setItem(sidebarCollapsedStorageKey, String(next));
    } catch {
      // 当前会话仍保留切换结果，无法持久化不应阻塞导航。
    }
  }

  useEffect(() => {
    let disposed = false;

    async function loadReminderCount() {
      try {
        const response = await fetch("/api/reminders/summary", { cache: "no-store" });
        if (!response.ok || disposed) return;
        const body = await response.json() as { items?: ReminderCenterItem[] };
        if (!Array.isArray(body.items) || disposed) return;
        setReminderCount(dismissReminderCenterItems(body.items, readDismissedReminderKeys()).length);
      } catch {
        // 导航徽标只在成功读取后更新，网络异常时保留上一份已知状态，避免误报 0。
      }
    }

    const syncReminderCount = () => { void loadReminderCount(); };
    const handleStorage = (event: StorageEvent) => {
      if (event.key === reminderDismissedStorageKey || event.key === reminderCenterSyncStorageKey) syncReminderCount();
    };

    syncReminderCount();
    window.addEventListener(reminderCenterChangeEvent, syncReminderCount);
    window.addEventListener("storage", handleStorage);
    return () => {
      disposed = true;
      window.removeEventListener(reminderCenterChangeEvent, syncReminderCount);
      window.removeEventListener("storage", handleStorage);
    };
  }, [pathname]);

  useEffect(() => {
    if (!mobileNavOpen) return;

    const releaseScrollLock = lockBodyScroll();
    const mainArea = document.querySelector<HTMLElement>(".main-area");
    if (mainArea) mainArea.inert = true;
    mobileNavCloseRef.current?.focus();

    const isFocusable = (element: HTMLElement) => {
      const style = window.getComputedStyle(element);
      return style.display !== "none" && style.visibility !== "hidden" && element.getClientRects().length > 0;
    };
    const getFocusable = () =>
      Array.from(
        sidebarRef.current?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        ) ?? []
      ).filter(isFocusable);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setMobileNavOpen(false);
        return;
      }
      if (event.key !== "Tab") return;

      const focusable = getFocusable();
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const current = document.activeElement as HTMLElement | null;
      const insideSidebar = !!current && !!sidebarRef.current?.contains(current);

      if (event.shiftKey) {
        if (!insideSidebar || current === first) {
          event.preventDefault();
          last.focus();
        }
      } else if (!insideSidebar || current === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      releaseScrollLock();
      if (mainArea) mainArea.inert = false;
      window.removeEventListener("keydown", handleKeyDown);
      const toggle = mobileNavToggleRef.current;
      // 关闭抽屉后把焦点还给触发按钮，避免停留在已隐藏的遮罩或抽屉内。
      if (toggle && toggle.getClientRects().length > 0) toggle.focus();
    };
  }, [mobileNavOpen]);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const desktopQuery = window.matchMedia("(min-width: 768px)");
    const closeOnDesktop = () => {
      if (desktopQuery.matches) setMobileNavOpen(false);
    };
    closeOnDesktop();
    desktopQuery.addEventListener("change", closeOnDesktop);
    return () => desktopQuery.removeEventListener("change", closeOnDesktop);
  }, [mobileNavOpen]);

  useEffect(() => {
    const nav = navListRef.current;
    if (!nav) return;

    // 路由变化或移动端抽屉打开时，把当前激活项滚入导航可视区域。
    const syncActiveItem = () => {
      const activeItem = nav.querySelector<HTMLElement>(".nav-item.active");
      if (!activeItem) return;
      const navRect = nav.getBoundingClientRect();
      const itemRect = activeItem.getBoundingClientRect();
      const padding = 8;
      if (itemRect.top < navRect.top + padding) {
        nav.scrollTop -= navRect.top + padding - itemRect.top;
      } else if (itemRect.bottom > navRect.bottom - padding) {
        nav.scrollTop += itemRect.bottom - (navRect.bottom - padding);
      }
    };

    let cancelled = false;
    let frame = 0;
    let timer = 0;
    const sync = () => {
      if (!cancelled) syncActiveItem();
    };
    // 首屏字体与侧栏高度可能晚于首次绘制稳定，补一次延迟校正。
    frame = window.requestAnimationFrame(sync);
    timer = window.setTimeout(sync, 160);
    if (document.fonts) void document.fonts.ready.then(sync);
    window.addEventListener("resize", sync);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      window.removeEventListener("resize", sync);
    };
  }, [pathname, section, mobileNavOpen, sidebarCollapsed]);

  const activeHref = resolveActiveNavHref(pathname, section, navigationEntries);
  return (
    <div className={`app-shell ${sidebarCollapsed ? "is-sidebar-collapsed" : ""}`} data-sidebar-collapsed={sidebarCollapsed ? "true" : "false"}>
      <a className="skip-link" href="#main-content">跳到主要内容</a>
      <aside ref={sidebarRef} className={`sidebar ${mobileNavOpen ? "is-open" : ""}`} id="primary-navigation" aria-label="主导航">
        <span className="sidebar-surface" aria-hidden="true" />
        <div className="sidebar-header">
          <Link className="brand" href="/" aria-label="返回资产总览" title="返回资产总览">
            <span className="brand-mark"><Image src="/seesum-icon.png" alt="" width={38} height={38} unoptimized /></span>
            <span className="brand-copy"><span className="brand-title">悉数</span><span className="brand-subtitle">SeeSum</span></span>
          </Link>
          <button
            className="sidebar-collapse-toggle"
            type="button"
            aria-controls="primary-navigation-links"
            aria-expanded={!sidebarCollapsed}
            aria-label={sidebarCollapsed ? "展开导航" : "收起导航"}
            title={sidebarCollapsed ? "展开导航" : "收起导航"}
            onClick={toggleSidebar}
          >
            <Icon name={sidebarCollapsed ? "sidebar-unfold" : "sidebar-fold"} size={20} />
          </button>
          <button ref={mobileNavCloseRef} className="sidebar-close" type="button" aria-label="关闭导航菜单" onClick={() => setMobileNavOpen(false)}>
            <Icon name="close" size="card" />
          </button>
        </div>
        <CommandPalette />
        <nav ref={navListRef} className="nav-list moving-pills" id="primary-navigation-links" aria-label="主导航入口">
          <span ref={navIndicatorRef} className="moving-pill-indicator" aria-hidden="true" />
          {navigationGroups.map((group) => (
            <section className="nav-group" key={group.id} aria-labelledby={`nav-group-${group.id}`}>
              <h2 className="nav-group-label" id={`nav-group-${group.id}`}>{group.label}</h2>
              <div className="nav-group-items">
                {group.items.map((item) => {
                  const active = item.href === activeHref;
                  const reminderSuffix = item.href === "/reminders" && reminderCount !== null && reminderCount > 0
                    ? `，${reminderCount} 条待处理提醒`
                    : "";
                  return (
                    <Link
                      className={`nav-item ${active ? "active" : ""}`}
                      href={item.href}
                      key={item.href}
                      onClick={() => setMobileNavOpen(false)}
                      aria-current={active ? "page" : undefined}
                      aria-label={`${item.label}${reminderSuffix}`}
                      title={item.label}
                    >
                      <Icon name={item.icon} size="nav" />
                      <span className="nav-item-label">{item.label}</span>
                      {item.href === "/reminders" && reminderCount !== null && reminderCount > 0 && (
                        <span className="nav-item-count" aria-hidden="true">
                          {reminderCount > 99 ? "99+" : reminderCount}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </section>
          ))}
        </nav>
      </aside>
      <button
        className={`mobile-nav-backdrop ${mobileNavOpen ? "is-visible" : ""}`}
        type="button"
        aria-label="关闭导航菜单"
        tabIndex={mobileNavOpen ? 0 : -1}
        onClick={() => setMobileNavOpen(false)}
      />
      <main className="main-area" id="main-content" tabIndex={-1}>
        <div className="mobile-topbar">
          <Link className="mobile-topbar-brand" href="/" aria-label="返回资产总览">
            <span className="brand-mark"><Image src="/seesum-icon.png" alt="" width={32} height={32} unoptimized /></span>
            <span className="mobile-topbar-brand-name">SeeSum</span>
          </Link>
          <button
            ref={mobileNavToggleRef}
            className="mobile-nav-toggle"
            type="button"
            aria-label="打开导航菜单"
            aria-controls="primary-navigation"
            aria-expanded={mobileNavOpen}
            onClick={() => setMobileNavOpen(true)}
          >
            <Icon name="menu" size="card" />
          </button>
        </div>
        <div className="main-area-container">
          <div className="route-transition" key={pathname}>{children}</div>
        </div>
      </main>
    </div>
  );
}
