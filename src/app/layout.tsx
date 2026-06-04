import type { Metadata } from "next";
import { Suspense } from "react";
import "remixicon/fonts/remixicon.css";
import "./globals.css";
import { AppShell } from "@/components/app-shell";
import { RefreshIndicator } from "@/components/refresh-indicator";

export const metadata: Metadata = {
  title: "悉数 SeeSum",
  description: "桌面优先的个人实物资产管理工具"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <body>
        <Suspense fallback={null}>
          <RefreshIndicator />
        </Suspense>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
