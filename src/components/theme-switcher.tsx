"use client";

import { SlidingPills } from "@/components/sliding-pills";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";

type Theme = "forest" | "soft-blue" | "cafe-beige" | "fresh-white" | "red-graphite" | "rose-pine" | "duotone-snow" | "catppuccin";
type Mode = "light" | "dark";

const themeStorageKey = "seesum-theme";
const modeStorageKey = "seesum-mode";
const themes: { id: Theme; label: string }[] = [
  { id: "forest", label: "森林绿" },
  { id: "soft-blue", label: "柔蓝色" },
  { id: "cafe-beige", label: "米咖色" },
  { id: "fresh-white", label: "清新白" },
  { id: "red-graphite", label: "石墨红" },
  { id: "rose-pine", label: "玫瑰松" },
  { id: "duotone-snow", label: "双色雪" },
  { id: "catppuccin", label: "马卡龙" }
];

function normalizeTheme(value: string | null | undefined): Theme {
  return themes.some((theme) => theme.id === value) ? value as Theme : "forest";
}

export function ThemeSwitcher() {
  const [theme, setTheme] = useState<Theme>("forest");
  const [mode, setMode] = useState<Mode>("light");

  useEffect(() => {
    const root = document.documentElement;
    setTheme(normalizeTheme(root.dataset.theme));
    setMode(root.dataset.mode === "dark" ? "dark" : "light");

    const syncFromStorage = (event: StorageEvent) => {
      if (event.key !== themeStorageKey && event.key !== modeStorageKey && event.key !== null) return;
      try {
        const nextTheme = normalizeTheme(window.localStorage.getItem(themeStorageKey));
        const nextMode = window.localStorage.getItem(modeStorageKey) === "dark" ? "dark" : "light";
        root.dataset.theme = nextTheme;
        root.dataset.mode = nextMode;
        setTheme(nextTheme);
        setMode(nextMode);
      } catch { /* 存储不可用时仍允许在当前页面切换。 */ }
    };
    window.addEventListener("storage", syncFromStorage);
    return () => window.removeEventListener("storage", syncFromStorage);
  }, []);

  function chooseTheme(value: Theme) {
    setTheme(value);
    document.documentElement.dataset.theme = value;
    try { window.localStorage.setItem(themeStorageKey, value); } catch { /* 保留当前会话选择。 */ }
  }

  function chooseMode(value: Mode) {
    setMode(value);
    document.documentElement.dataset.mode = value;
    try { window.localStorage.setItem(modeStorageKey, value); } catch { /* 保留当前会话选择。 */ }
  }

  return <div className="settings-appearance">
    <div className="settings-row settings-mode-row">
      <div className="settings-row-copy"><strong>明暗模式</strong><span>选择浅色或暗色外观，切换后立即生效。</span></div>
      <SlidingPills className="settings-mode-options" role="group" aria-label="明暗模式">
        {(["light", "dark"] as const).map((value) => <button key={value} type="button" className={`settings-mode-option${mode === value ? " active" : ""}`} data-mode-choice={value} aria-pressed={mode === value} onClick={() => chooseMode(value)} suppressHydrationWarning>
          <Icon name={value === "light" ? "sun" : "moon"} size="card" /><span>{value === "light" ? "浅色" : "暗色"}</span>
        </button>)}
      </SlidingPills>
    </div>
    <div className="settings-theme-section">
      <div className="settings-row-copy"><strong id="settings-theme-title">主题色</strong><span>八种低饱和配色，均支持浅色和暗色模式。</span></div>
      <div className="settings-theme-options" role="group" aria-labelledby="settings-theme-title">
        {themes.map((item) => <button key={item.id} type="button" className={`settings-theme-option${theme === item.id ? " active" : ""}`} data-theme-choice={item.id} aria-pressed={theme === item.id} onClick={() => chooseTheme(item.id)} suppressHydrationWarning>
          <span className="settings-theme-dot" aria-hidden="true" /><span>{item.label}</span><Icon name="check" size="card" className="settings-theme-check" />
        </button>)}
      </div>
      <p className="settings-appearance-note">外观偏好仅保存在当前浏览器，刷新或重新打开后会继续使用。</p>
    </div>
  </div>;
}
