# 资产总值趋势图表切换 实施方案

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 实现首页“资产总值趋势”图表右上角“今年”和“全部”按钮的切换功能，提供零延迟的平滑交互与大跨度时间下的步长自适应显示。

**Architecture:** 在服务端同时计算出两组趋势数据传给前端。在前端使用客户端组件维护选择状态，切换数据源，并在 Recharts X 轴上设置防重叠逻辑。

**Tech Stack:** Next.js (App Router, Server/Client Components), TypeScript, Prisma, Recharts

---

### Task 1: 服务端计算双趋势数据

**Files:**
- Modify: `src/lib/metrics.ts`

- [ ] **Step 1: 修改 getDashboard 返回结构并添加 trend 双趋势计算**

  在 `src/lib/metrics.ts` 中，将原有的 `trend` 计算修改为分别计算 `thisYearTrend` 和 `allTrend`：

```typescript
  // 计算今年趋势 (仅展示今年已过去的月份)
  const currentYear = new Date().getFullYear();
  const currentMonth = new Date().getMonth(); // 0-indexed
  const thisYearTrend = Array.from({ length: currentMonth + 1 }).map((_, index) => {
    const date = new Date(currentYear, index + 1, 0); // 传入 index+1 且 day=0，代表 index+1 月的最后一天
    const value = assets
      .filter((asset) => asset.purchaseDate && asset.purchaseDate <= date)
      .reduce((sum, asset) => sum + asset.price, 0);
    return { name: `${index + 1}月`, value };
  });

  // 计算全部历史趋势
  const purchaseDates = assets.map((a) => a.purchaseDate).filter((d): d is Date => !!d);
  let minDate = new Date();
  if (purchaseDates.length > 0) {
    minDate = new Date(Math.min(...purchaseDates.map((d) => d.getTime())));
  } else {
    minDate.setMonth(minDate.getMonth() - 11);
  }

  const maxDate = new Date();
  const totalMonths = (maxDate.getFullYear() - minDate.getFullYear()) * 12 + (maxDate.getMonth() - minDate.getMonth());

  // 动态步长采样逻辑
  let step = 1;
  if (totalMonths > 60) {
    step = 6;
  } else if (totalMonths > 36) {
    step = 3;
  } else if (totalMonths > 18) {
    step = 2;
  }

  const allTrend: { name: string; value: number }[] = [];
  const temp = new Date(minDate.getFullYear(), minDate.getMonth(), 1);

  while (temp < maxDate) {
    const lastDayOfMonth = new Date(temp.getFullYear(), temp.getMonth() + 1, 0);
    const value = assets
      .filter((asset) => asset.purchaseDate && asset.purchaseDate <= lastDayOfMonth)
      .reduce((sum, asset) => sum + asset.price, 0);

    const yearShort = lastDayOfMonth.getFullYear().toString().slice(-2);
    const monthLabel = lastDayOfMonth.getMonth() + 1;
    const name = `${yearShort}年${monthLabel}月`;
    allTrend.push({ name, value });

    temp.setMonth(temp.getMonth() + step);
  }

  // 确保最后一个点一定是当前月份
  const currentLastDay = new Date(maxDate.getFullYear(), maxDate.getMonth() + 1, 0);
  const lastPointName = `${maxDate.getFullYear().toString().slice(-2)}年${maxDate.getMonth() + 1}月`;
  if (allTrend.length === 0 || allTrend[allTrend.length - 1].name !== lastPointName) {
    const value = assets
      .filter((asset) => asset.purchaseDate && asset.purchaseDate <= currentLastDay)
      .reduce((sum, asset) => sum + asset.price, 0);
    allTrend.push({ name: lastPointName, value });
  }
```

  并在 `return` 中返回：
```typescript
  return {
    metrics: { ... },
    categoryDistribution,
    highValueAssets,
    costRank,
    recentAssets,
    reminders,
    subscriptions,
    thisYearTrend,
    allTrend
  };
```

- [ ] **Step 2: 验证编译**

  运行: `npx tsc --noEmit`
  预期：无 TypeScript 类型编译错误。

- [ ] **Step 3: 提交更改**

  运行:
  ```bash
  git add src/lib/metrics.ts
  git commit -m "feat(metrics): compute both thisYearTrend and sampled allTrend in getDashboard"
  ```

---

### Task 2: 创建趋势图表卡片客户端组件

**Files:**
- Create: `src/components/trend-chart-card.tsx`

- [ ] **Step 1: 创建客户端组件文件并编写切换交互逻辑**

  在 `src/components/trend-chart-card.tsx` 中写入：

```typescript
"use client";

import { useState } from "react";
import { ValueTrend } from "@/components/charts";
import { currency } from "@/lib/format";

type TrendPoint = {
  name: string;
  value: number;
};

type TrendChartCardProps = {
  thisYearTrend: TrendPoint[];
  allTrend: TrendPoint[];
  currentHolding: number;
};

export function TrendChartCard({ thisYearTrend, allTrend, currentHolding }: TrendChartCardProps) {
  const [range, setRange] = useState<"year" | "all">("year");

  const activeData = range === "year" ? thisYearTrend : allTrend;

  return (
    <div className="card chart-card">
      <div className="chart-card-head">
        <div>
          <h2>资产总值趋势</h2>
          <strong>{currency(currentHolding)}</strong>
        </div>
        <div className="range-pills">
          <button
            type="button"
            className={`pill ${range === "year" ? "green" : ""}`}
            onClick={() => setRange("year")}
            style={{ border: "none", cursor: "pointer", font: "inherit", background: "none", outline: "none" }}
          >
            今年
          </button>
          <button
            type="button"
            className={`pill ${range === "all" ? "green" : ""}`}
            onClick={() => setRange("all")}
            style={{ border: "none", cursor: "pointer", font: "inherit", background: "none", outline: "none" }}
          >
            全部
          </button>
        </div>
      </div>
      <ValueTrend data={activeData} />
    </div>
  );
}
```

- [ ] **Step 2: 验证编译**

  运行: `npx tsc --noEmit`
  预期：无 TypeScript 类型编译错误。

- [ ] **Step 3: 提交更改**

  运行:
  ```bash
  git add src/components/trend-chart-card.tsx
  git commit -m "feat(components): add TrendChartCard client component with toggle logic"
  ```

---

### Task 3: 优化图表组件防重叠设置

**Files:**
- Modify: `src/components/charts.tsx`

- [ ] **Step 1: 在 ValueTrend 中设置 minTickGap**

  修改 `src/components/charts.tsx` 中的 `ValueTrend` 组件（第32行左右）：
  将：
  ```tsx
  <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fill: "#8a927f", fontSize: 12 }} />
  ```
  修改为：
  ```tsx
  <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fill: "#8a927f", fontSize: 12 }} minTickGap={40} />
  ```

- [ ] **Step 2: 验证编译**

  运行: `npx tsc --noEmit`
  预期：无编译错误。

- [ ] **Step 3: 提交更改**

  运行:
  ```bash
  git add src/components/charts.tsx
  git commit -m "style(charts): add minTickGap to ValueTrend XAxis to prevent label overlap"
  ```

---

### Task 4: 主页集成与清理

**Files:**
- Modify: `src/app/page.tsx`

- [ ] **Step 1: 引入 TrendChartCard 并集成至主页**

  修改 `src/app/page.tsx`：
  - 引入 `TrendChartCard` 组件：
    `import { TrendChartCard } from "@/components/trend-chart-card";`
  - 替换第66-75行（原静态图表卡片）：
    将：
    ```tsx
    <div className="card chart-card">
      <div className="chart-card-head">
        <div>
          <h2>资产总值趋势</h2>
          <strong>{currency(data.metrics.currentHolding)}</strong>
        </div>
        <div className="range-pills"><span className="pill green">今年</span><span className="pill">全部</span></div>
      </div>
      <ValueTrend data={data.trend} />
    </div>
    ```
    修改为：
    ```tsx
    <TrendChartCard 
      thisYearTrend={data.thisYearTrend} 
      allTrend={data.allTrend} 
      currentHolding={data.metrics.currentHolding} 
    />
    ```

- [ ] **Step 2: 验证编译与构建**

  运行: `npx tsc --noEmit` 并接着运行 `npm run build`。
  预期：全部成功，无编译错误。

- [ ] **Step 3: 提交更改**

  运行:
  ```bash
  git add src/app/page.tsx
  git commit -m "feat(pages): integrate TrendChartCard into the home dashboard page"
  ```
