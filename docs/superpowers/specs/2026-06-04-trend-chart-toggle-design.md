# 资产总值趋势图表切换设计文档

## 项目概况
在主页（`src/app/page.tsx`）的“资产总值趋势”图表卡片中，添加右上角“今年”和“全部”按钮的切换功能，提供丝滑且自适应的趋势展示。

## 方案选型：纯客户端状态切换（方案一）
在服务端一次性计算好“今年”和“全部”的趋势数据，传给客户端组件 `TrendChartCard`，通过 React 状态进行秒切。

## 详细设计

### 1. 服务端数据计算 (`src/lib/metrics.ts`)
修改 `getDashboard` 返回的 `trend` 结构为：
```typescript
{
  thisYearTrend: { name: string; value: number }[];
  allTrend: { name: string; value: number }[];
}
```

#### “今年”趋势 (`thisYearTrend`)
- 仅展示今年已过去的月份（如当前为 6 月，则展示 1 月至 6 月）。
- 格式为：`1月`、`2月`……`6月`。

#### “全部”趋势 (`allTrend`)
- 从系统中最古老的一笔资产购入月份开始，至当前月份。
- **步长采样**：
  - 总跨度 $\le 18$ 个月：步长 = 1 个月
  - 总跨度在 $18 - 36$ 个月：步长 = 2 个月
  - 总跨度在 $36 - 60$ 个月：步长 = 3 个月
  - 总跨度 $> 60$ 个月：步长 = 6 个月
- 格式为：`YY年M月`（如 `21年4月`、`21年7月`……）。
- 确保最后一个数据点一定是当前月份，以反映当前的最新真实资产总值。

### 2. 客户端图表卡片组件 (`src/components/trend-chart-card.tsx`) [NEW]
- 属性（Props）：
  - `thisYearTrend`: TrendPoint[]
  - `allTrend`: TrendPoint[]
  - `currentHolding`: number
- 状态（State）：
  - `range`: 'year' | 'all' (默认 'year')
- 行为：
  - 渲染卡片头部（标题、资产总值数值、切换按钮）。
  - 根据选中的 `range` 渲染 `ValueTrend` 图表。
  - 动态为选中的按钮添加 `.green` 样式。

### 3. 主页集成 (`src/app/page.tsx`)
- 引入 `<TrendChartCard>` 并替换原本静态的图表卡片。

### 4. 图表细节优化 (`src/components/charts.tsx`)
- 在 `<XAxis>` 组件上设置 `minTickGap={40}` 以防在“全部”视图下刻度过多发生重叠。
