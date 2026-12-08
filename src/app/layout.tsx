import type { Metadata } from "next";
import { Suspense } from "react";
import "remixicon/fonts/remixicon.css";
import "./globals.css";
import { AppShell } from "@/components/app-shell";
import { RefreshIndicator } from "@/components/refresh-indicator";

export const metadata: Metadata = {
  title: { default: "悉数 SeeSum", template: "%s · 悉数 SeeSum" },
  description: "清晰管理实物资产、订阅服务与游戏收藏，掌握投入、持有成本和重要提醒。",
  applicationName: "悉数 SeeSum"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
(function () {
  var themeKey = "seesum-theme";
  var modeKey = "seesum-mode";
  var sidebarKey = "seesum-sidebar-collapsed";
  var themes = { forest: true, "soft-blue": true, "cafe-beige": true, "fresh-white": true, "red-graphite": true, "rose-pine": true, "duotone-snow": true, catppuccin: true };
  function normalizeTheme(value) {
    return themes[value] ? value : "forest";
  }
  function normalizeMode(value) {
    return value === "dark" ? "dark" : "light";
  }
  function apply(theme, mode) {
    document.documentElement.dataset.theme = normalizeTheme(theme);
    document.documentElement.dataset.mode = normalizeMode(mode);
  }
  function applySidebarPreference(value) {
    document.documentElement.dataset.sidebarCollapsed = value === "true" ? "true" : "false";
  }
  function syncControls() {
    var theme = document.documentElement.dataset.theme || "forest";
    var mode = document.documentElement.dataset.mode || "light";
    document.querySelectorAll("[data-theme-choice]").forEach(function (button) {
      var active = button.getAttribute("data-theme-choice") === theme;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
    document.querySelectorAll("[data-mode-choice]").forEach(function (button) {
      var active = button.getAttribute("data-mode-choice") === mode;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }
  try {
    apply(localStorage.getItem(themeKey), localStorage.getItem(modeKey));
    applySidebarPreference(localStorage.getItem(sidebarKey));
  } catch (_) {
    apply("forest", "light");
    applySidebarPreference(null);
  }
  document.addEventListener("DOMContentLoaded", syncControls);
  document.addEventListener("click", function (event) {
    var target = event.target && event.target.closest ? event.target.closest("[data-theme-choice], [data-mode-choice]") : null;
    if (!target) return;
    var nextTheme = target.getAttribute("data-theme-choice") || document.documentElement.dataset.theme || "forest";
    var nextMode = target.getAttribute("data-mode-choice") || document.documentElement.dataset.mode || "light";
    apply(nextTheme, nextMode);
    try {
      localStorage.setItem(themeKey, document.documentElement.dataset.theme);
      localStorage.setItem(modeKey, document.documentElement.dataset.mode);
    } catch (_) {}
    syncControls();
  });
})();`
          }}
        />
      </head>
      <body>
        <Suspense fallback={null}>
          <RefreshIndicator />
        </Suspense>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
