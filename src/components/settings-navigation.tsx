"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { Icon } from "@/components/icon";

const groups = [
  { label: "偏好设置", items: [{ href: "/settings", label: "显示偏好", icon: "palette" }] },
  { label: "连接与扩展", items: [
    { href: "/settings/game-integrations", label: "游戏数据源", icon: "gamepad" },
    { href: "/settings/mcp", label: "AI 与 MCP", icon: "links" }
  ] },
  { label: "数据与应用", items: [
    { href: "/settings/data", label: "数据与备份", icon: "database-2" },
    { href: "/settings/about", label: "关于 SeeSum", icon: "information" }
  ] }
];

export function SettingsNavigation() {
  const pathname = usePathname();
  const navigationRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (window.matchMedia("(max-width: 960px)").matches) {
      navigationRef.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }, [pathname]);
  return <nav className="settings-nav" aria-label="设置分组" ref={navigationRef}>
    {groups.map((group) => <div className="settings-nav-group" key={group.label}>
      <p className="settings-nav-label">{group.label}</p>
      {group.items.map((item) => <Link className="settings-nav-link" href={item.href} key={item.href} aria-current={pathname === item.href ? "page" : undefined}>
        <Icon name={item.icon} size="card" /><span>{item.label}</span>
      </Link>)}
    </div>)}
  </nav>;
}
