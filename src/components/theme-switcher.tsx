"use client";

import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import { Icon } from "@/components/icon";

type Theme = "forest" | "soft-blue" | "cafe-beige" | "fresh-white";
type Mode = "light" | "dark";

const themeStorageKey = "seesum-theme";
const modeStorageKey = "seesum-mode";

const themes: Array<{ id: Theme; label: string; bg: string; dot: string }> = [
  { id: "forest", label: "森林绿", bg: "#eef1ea", dot: "#1c3a13" },
  { id: "soft-blue", label: "柔蓝色", bg: "#eaf1f2", dot: "#2f5f73" },
  { id: "cafe-beige", label: "米咖色", bg: "#eee9e1", dot: "#6b5640" },
  { id: "fresh-white", label: "清新白", bg: "#f0f4f2", dot: "#49685f" }
];

function applyTheme(theme: Theme, mode: Mode) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.dataset.mode = mode;
}

function readTheme(): Theme {
  if (typeof window === "undefined") return "forest";
  const value = window.localStorage.getItem(themeStorageKey);
  return themes.some((theme) => theme.id === value) ? (value as Theme) : "forest";
}

function readMode(): Mode {
  if (typeof window === "undefined") return "light";
  const value = window.localStorage.getItem(modeStorageKey);
  return value === "dark" ? "dark" : "light";
}

export function ThemeSwitcher() {
  const [theme, setTheme] = useState<Theme>("forest");
  const [mode, setMode] = useState<Mode>("light");

  useEffect(() => {
    const storedTheme = readTheme();
    const storedMode = readMode();
    setTheme(storedTheme);
    setMode(storedMode);
    applyTheme(storedTheme, storedMode);
  }, []);

  function chooseTheme(nextTheme: Theme) {
    const currentMode = document.documentElement.dataset.mode === "dark" ? "dark" : mode;
    setTheme(nextTheme);
    window.localStorage.setItem(themeStorageKey, nextTheme);
    applyTheme(nextTheme, currentMode);
  }

  function chooseMode(nextMode: Mode) {
    const currentTheme = themes.some((item) => item.id === document.documentElement.dataset.theme)
      ? (document.documentElement.dataset.theme as Theme)
      : theme;
    setMode(nextMode);
    window.localStorage.setItem(modeStorageKey, nextMode);
    applyTheme(currentTheme, nextMode);
  }

  return (
    <div className="theme-switcher" aria-label="外观设置">
      <div className="theme-mode-toggle" role="group" aria-label="明暗模式">
        <button
          type="button"
          data-mode-choice="light"
          className={`theme-mode-btn ${mode === "light" ? "active" : ""}`}
          aria-pressed={mode === "light"}
          onClick={() => chooseMode("light")}
          suppressHydrationWarning
        >
          <Icon name="sun" size={14} />
          <span>浅色</span>
        </button>
        <button
          type="button"
          data-mode-choice="dark"
          className={`theme-mode-btn ${mode === "dark" ? "active" : ""}`}
          aria-pressed={mode === "dark"}
          onClick={() => chooseMode("dark")}
          suppressHydrationWarning
        >
          <Icon name="moon" size={14} />
          <span>暗色</span>
        </button>
      </div>
      <div className="theme-palette" role="group" aria-label="主题色">
        {themes.map((item) => (
          <button
            type="button"
            data-theme-choice={item.id}
            className={`theme-swatch ${theme === item.id ? "active" : ""}`}
            style={{ "--swatch-bg": item.bg, "--swatch-dot": item.dot } as CSSProperties}
            aria-label={item.label}
            aria-pressed={theme === item.id}
            title={item.label}
            key={item.id}
            onClick={() => chooseTheme(item.id)}
            suppressHydrationWarning
          />
        ))}
      </div>
    </div>
  );
}
