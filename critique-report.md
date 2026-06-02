# SeeSum 首页仪表盘设计评审报告

**Target**: `src/app/page.tsx` (`/`)
**Score**: 25/40 (Acceptable)
**Date**: 2026-06-02
**Register**: product

---

## Design Health Score

| # | Heuristic | Score | Key Issue |
|---|-----------|-------|-----------|
| 1 | Visibility of System Status | 3 | Toast 和状态徽章好，但无 loading/skeleton 状态 |
| 2 | Match System / Real World | 3 | 中文标签自然，领域术语（日均成本、服役中）得体 |
| 3 | User Control and Freedom | 3 | 返回链接、取消按钮、回收站齐全，缺 undo |
| 4 | Consistency and Standards | 3 | btn/card/pill/input 词汇一致，card 变体略有分化 |
| 5 | Error Prevention | 2 | 删除有确认弹窗，但表单内联验证不明显 |
| 6 | Recognition Rather Than Recall | 3 | 侧边栏图标+文字标签，状态徽章带文字 |
| 7 | Flexibility and Efficiency of Use | 2 | 无键盘快捷键，无批量操作，纯鼠标流 |
| 8 | Aesthetic and Minimalist Design | 3 | 干净聚焦，森林绿色调有辨识度，部分可更紧凑 |
| 9 | Error Recovery | 2 | 表单有错误提示，但恢复路径不够清晰 |
| 10 | Help and Documentation | 1 | 无帮助系统、无 tooltip、无引导 |
| **Total** | | **25/40** | **Acceptable** |

---

## Anti-Patterns Verdict

**这不像 AI 生成的界面。** 森林绿 + 雪白的配色方案有明确的品牌意图，SF Pro 字体家族是刻意选择（不是 Inter/Roboto 默认），药丸形交互元素和一致的圆角系统创造了内聚的视觉语言。中文标签自然流畅，状态命名（服役中/已退役/已卖出/丢失）有生活感。

**Deterministic scan**: bundled detector 在此项目中不可用（`detect.mjs` 返回 "bundled detector not found"），评审完全基于源码人工分析。

**LLM 评估发现的 codex 违规：**

1. **Ghost-card 模式（局部影响）**：`.card` 基础类同时定义了 `1px solid var(--line)` 边框和 `var(--shadow)` 阴影。但多数使用 `.card` 的组件会覆盖边框（如 `chart-card`、`asset-list-card` 设 `border-color: transparent`），实际同时显示边框+阴影的仅限详情页的 `asset-detail-section` 面板等少数场景。
2. **24px 卡片圆角**：`.card` 的 `border-radius: 24px` 超出 codex 指导的 12-16px 上限（用户选择保持现状）。
3. **Hover 动画图标**：`.asset-card:hover .asset-cover-fallback .icon` 通过父级 hover 触发子元素 `scale(1.08)`，违反 gemini 禁令。

---

## Overall Impression

SeeSum 是一个设计成熟、有明确身份的产品。森林绿配色方案在资产管理工具中是罕见的选择，赋予了界面独特的"自然笔记"气质。信息架构清晰：侧边栏导航、仪表盘总览、详情页 Tab 系统形成了可预测的用户路径。

最大的问题是**对比度不足**和**交互细节的缺失**。`--muted` 和 `--weak` 文字在雪白背景上对比度不达标，影响了大量标签和描述文字的可读性。缺少 loading 状态、键盘快捷键和帮助系统，让这个视觉上优雅的界面在可用性层面打了折扣。

**最大机会**：修复对比度并添加 skeleton loading 状态，这两个改动成本低、收益高，能立即将体验从 "Acceptable" 推向 "Good"。

---

## What's Working

1. **色彩身份明确**：森林绿 `#1c3a13` + 雪白 `#f8f9f4` + 暖灰的三层色彩系统在同类工具中辨识度极高。`--line` 使用 `rgba(31, 59, 25, 0.07)` 将品牌色融入边框，细节到位。

2. **信息架构清晰**：侧边栏 9 个导航项分类合理，仪表盘的两栏布局（主内容 + 洞察面板）充分利用了桌面端宽度。详情页的 Tab 系统（概览/成本/维护/附加/附件/备注）实现了渐进式披露。

3. **组件词汇一致**：`.btn`、`.card`、`.pill`、`.input`、`.select` 形成了统一的组件语言。药丸形按钮和徽章贯穿全站，用户学一次就能复用。

---

## Priority Issues

### [P1] 对比度不达标：muted 和 weak 文字

**What**: `--muted` (#737a6d) 在 `--snow` (#f8f9f4) 背景上的对比度约 4.19:1，低于 WCAG AA 要求的 4.5:1。`--weak` (#9ea594) 仅 2.41:1，远低于标准。

**Why it matters**: 这两个 token 被用于全站的标签、描述、元数据、辅助信息。对比度不足意味着用户在正常光照下阅读这些文字会感到吃力，尤其是长时间使用时。

**Fix**: 将 `--muted` 调深至 `#5e6559`（约 5.5:1），将 `--weak` 调深至 `#7a8172`（约 4.5:1）。保持绿色调不变，只调整明度。

**Suggested command**: `/impeccable colorize` 或直接修改 globals.css

### [P2] Ghost-card 模式：边框 + 阴影并存（局部）

**What**: `.card` 基础类同时定义了 `border: 1px solid var(--line)` 和 `box-shadow: var(--shadow)`。多数使用 `.card` 的组件通过覆盖 `border-color: transparent` 避免了这个问题，但详情页的 `asset-detail-section` 面板等少数场景仍然同时显示边框和阴影。

**Why it matters**: 影响范围有限，但在详情页中，多个 section 面板叠加时，边框+阴影的组合会让层级关系显得模糊。

**Fix**: 在 `.card` 基础类中去掉 box-shadow（保留边框），或者在受影响的子类中单独处理。考虑到多数子类已经通过 `border-color: transparent` 绕过了这个问题，统一去掉基础类的 shadow 是更干净的做法。

**Suggested command**: `/impeccable polish`

### [P2] 无 prefers-reduced-motion 支持

**What**: globals.css 中所有 CSS transition（资产卡片 hover、下拉菜单动画、日历弹窗等）都没有 `@media (prefers-reduced-motion: reduce)` 替代方案。

**Why it matters**: 对动画敏感的用户（前庭障碍、偏头痛患者）无法关闭这些动效。

**Fix**: 为所有 transition 添加 reduced-motion 媒体查询，将动画替换为 instant 切换或极短 crossfade。

**Suggested command**: `/impeccable audit` 检查 + `/impeccable polish` 修复

### [P2] 无 Loading/Skeleton 状态

**What**: 页面依赖 Next.js 服务端渲染，但客户端导航（`router.refresh()`、Tab 切换）没有 loading 指示器。用户点击操作后看到的是静止的界面。

**Why it matters**: 用户无法判断操作是否生效，会产生"点了没反应"的焦虑感，尤其在数据量大时。

**Fix**: 为关键操作添加 skeleton 占位或轻量 loading 指示器。

**Suggested command**: `/impeccable harden`

### [P2] 无键盘快捷键和批量操作

**What**: 所有操作都需要鼠标点击。无 Cmd+K 命令面板、无批量选择/删除、无键盘导航快捷键。

**Why it matters**: 高频用户（拥有 50+ 资产的收藏者）每次操作都需要精确鼠标点击，效率低下。

**Fix**: 添加 Cmd+K 命令面板作为全局快捷入口，资产列表支持 Shift+Click 批量选择。

**Suggested command**: `/impeccable craft 命令面板`

---

## Persona Red Flags

### Alex (Power User)

**Red flags**:
- 无键盘快捷键。添加一个资产需要：点击侧边栏 → 点击新增 → 填写表单 → 点击保存。4 次鼠标操作，无加速路径。
- 无批量操作。想删除 5 个旧资产？必须逐个打开、逐个删除、逐个确认。
- 无命令面板或快速搜索。在 50+ 资产中找到目标只能靠滚动或搜索框。

### Sam (Accessibility-Dependent)

**Red flags**:
- `--muted` 和 `--weak` 文字对比度不达标，低视力用户难以阅读标签和元数据。
- 图表组件（Recharts）缺少 ARIA 标签，屏幕阅读器无法理解趋势图和饼图的内容。
- 自定义组件（DatePicker、Segmented Control）的 focus 指示器不够明显，键盘导航时难以追踪当前位置。

### Jordan (First-Timer)

**Red flags**:
- 无引导流程。首次打开 SeeSum，看到空仪表盘和"新增资产"按钮，但不知道"日均成本"是什么意思、为什么要记录购买渠道。
- 无上下文帮助。"附加项"和"维护记录"的区别、"计入成本"开关的含义，都需要用户自己猜测。
- 侧边栏 9 个导航项对新用户来说信息量偏大，没有渐进式揭示。

---

## Minor Observations

1. **卡片圆角 24px 偏大**：codex 指导卡片圆角上限为 12-16px。24px 在资产卡片上显得过于圆润，削弱了"精准"的品牌调性。用户选择保持现状。

2. **图表 tooltip 样式硬编码**：`charts.tsx` 中 tooltip 样式直接写成对象字面量，没有引用 CSS 变量。如果未来调整配色，需要同时修改 CSS 和 JS。

3. **`.asset-card` 的 `!important` 声明**：globals.css 中 `.asset-card` 使用了多个 `!important`（padding、box-shadow、border-radius），表明存在样式优先级冲突，应清理。

4. **`compactNumber` 函数使用中文单位**：`charts.tsx` 中 `w` 表示"万"，这对中文用户直观，但如果未来支持多语言需要抽象。

---

## Questions to Consider

- 仪表盘的"今日洞悉"面板是否应该根据数据量动态调整？当用户只有 3 个资产时，面板内容很稀疏；有 100 个资产时，可能需要更好的筛选和优先级排序。
- 资产卡片的封面图 sticker 风格（倾斜 -3deg + 白色描边）是品牌特色还是可以简化？在资产数量多时，大量倾斜图片可能造成视觉疲劳。
- 是否需要一个"空状态"引导页面？新用户首次打开时看到空仪表盘，可能会不知所措。

---

## Recommended Actions

按优先级排序：

1. **`/impeccable polish`**：修复 P1 对比度问题（`--muted` 调深至 `#5e6559`，`--weak` 调深至 `#7a8172`），清理 `.asset-card` 的 `!important` 声明，修复 hover 图标动画违反 gemini 禁令的问题。顺带处理 `.card` 基础类的 ghost-card 模式（去掉基础类的 box-shadow，让需要阴影的子类自行添加）。

2. **`/impeccable audit`**：全站添加 `@media (prefers-reduced-motion: reduce)` 替代方案，检查所有交互组件的 focus 指示器和 ARIA 标签。

3. **`/impeccable harden`**：为客户端导航（`router.refresh()`、Tab 切换）添加 skeleton loading 状态，完善表单内联验证。

4. **`/impeccable craft 命令面板`**：添加 Cmd+K 全局命令面板，支持快速搜索资产、导航页面和执行常用操作。
