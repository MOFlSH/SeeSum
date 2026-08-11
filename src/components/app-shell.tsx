"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { CommandPalette } from "@/components/command-palette";

const nav = [
  { href: "/", label: "资产总览", icon: "home-5" },
  { href: "/assets", label: "所有资产", icon: "box-3" },
  { href: "/timeline", label: "资产时间线", icon: "time" },
  { href: "/subscriptions", label: "订阅服务", icon: "repeat-2" },
  { href: "/games", label: "游戏库", icon: "gamepad" },
  { href: "/reminders", label: "提醒中心", icon: "notification-3" },
  { href: "/insights", label: "统计分析", icon: "line-chart" },
  { href: "/locations", label: "位置管理", icon: "map-pin-2" },
  { href: "/taxonomy", label: "分类与标签", icon: "price-tag-3" },
  { href: "/trash", label: "回收站", icon: "delete-bin-6" },
  { href: "/settings", label: "设置", icon: "settings-4" }
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [section, setSection] = useState<string | null>(null);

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

  const activeSection = pathname.startsWith("/assets/") && section === "subscriptions" ? "/subscriptions" : null;
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">跳到主要内容</a>
      <aside className="sidebar">
        <Link className="brand" href="/">
          <span className="brand-mark"><Icon name="sparkling" size={18} fill /></span>
          <span>
            <span className="brand-title">悉数</span>
            <span className="brand-subtitle">SeeSum</span>
          </span>
        </Link>
        <CommandPalette />
        <nav className="nav-list">
          {nav.map((item) => {
            const active = activeSection
              ? item.href === activeSection
              : pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href));
            return (
              <Link className={`nav-item ${active ? "active" : ""}`} href={item.href} key={item.href}>
                <Icon name={item.icon} size="nav" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
        <ThemeSwitcher />
      </aside>
      <main className="main-area" id="main-content" tabIndex={-1}>
        <div className="main-area-container">
          <div className="route-transition" key={pathname}>{children}</div>
        </div>
      </main>
    </div>
  );
}
