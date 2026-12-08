---
name: SeeSum 悉数
description: 桌面优先的个人资产、订阅与游戏库陈列系统
colors:
  forest: "#1c3a13"
  forest-soft: "#e7f1dc"
  pale: "#b9dc8d"
  snow: "#f8f9f4"
  surface: "#fffffb"
  surface-raised: "#ffffff"
  surface-muted: "rgba(241, 243, 236, 0.74)"
  surface-muted-strong: "#f4f6f0"
  warm: "#f1f3ec"
  frost: "#e8ece2"
  line: "rgba(31, 59, 25, 0.07)"
  text: "#11170f"
  body-text: "#2f352d"
  muted: "#5e6559"
  weak: "#7a8172"
  danger: "#9b5147"
  sidebar: "#eef1ea"
  nav-text: "#3b4335"
  control-surface: "#ffffff"
  control-surface-soft: "#f0f2eb"
  control-line: "rgba(28, 58, 19, 0.1)"
  focus-ring: "rgba(28, 58, 19, 0.12)"
  primary-hover: "#2d551f"
  primary-contrast: "#f8f9f4"
  chart-primary: "#7fa36f"
  chart-primary-strong: "#6f8f62"
  status-active: "#b9dc8d"
  status-retired: "#cbd4bc"
  status-sold: "#a9c0a3"
  status-lost: "#d9b7ad"
typography:
  display:
    fontFamily: "SeeSum Display, Inter, Segoe UI, system-ui, sans-serif"
    fontSize: "clamp(48px, 5.1vw, 56px)"
    fontWeight: 500
    lineHeight: "64px"
    letterSpacing: "-0.01em"
  headline:
    fontFamily: "SeeSum Display, Inter, Segoe UI, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 500
    lineHeight: "34px"
    letterSpacing: "0"
  title:
    fontFamily: "SeeSum Text, OPPOSans, Inter, Segoe UI, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 500
    lineHeight: "24px"
    letterSpacing: "0"
  subtitle:
    fontFamily: "SeeSum Text, OPPOSans, Inter, Segoe UI, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 500
    lineHeight: "20px"
    letterSpacing: "0"
  body:
    fontFamily: "SeeSum Text, OPPOSans, Inter, Segoe UI, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: "22px"
    letterSpacing: "0"
  label:
    fontFamily: "SeeSum Text, OPPOSans, Inter, Segoe UI, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: "18px"
    letterSpacing: "0"
  mono:
    fontFamily: "SeeSum Mono, IBM Plex Mono, Cascadia Mono, monospace"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: "16px"
    letterSpacing: "0.01em"
rounded:
  pill: "999px"
  panel: "28px"
  hero: "28px"
  card: "24px"
  section: "22px"
  cover: "20px"
  info: "18px"
  dropdown: "14px"
  chip: "13px"
  input: "10px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "26px"
  page: "28px 30px"
components:
  button-primary:
    backgroundColor: "{colors.forest}"
    textColor: "{colors.primary-contrast}"
    rounded: "{rounded.pill}"
    height: "38px"
    padding: "9px 17px"
    typography: "{typography.body}"
  button-light:
    backgroundColor: "{colors.control-surface}"
    textColor: "{colors.forest}"
    rounded: "{rounded.pill}"
    height: "38px"
    padding: "9px 17px"
  button-soft:
    backgroundColor: "{colors.warm}"
    textColor: "{colors.forest}"
    rounded: "{rounded.pill}"
    height: "38px"
    padding: "9px 17px"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.forest}"
    rounded: "{rounded.pill}"
    height: "38px"
    padding: "9px 17px"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.card}"
    padding: "20px"
  pill:
    backgroundColor: "{colors.warm}"
    textColor: "{colors.muted}"
    rounded: "{rounded.pill}"
    padding: "5px 9px"
    typography: "{typography.label}"
  input:
    backgroundColor: "{colors.snow}"
    textColor: "{colors.body-text}"
    rounded: "{rounded.input}"
    padding: "11px 12px"
    typography: "{typography.body}"
  navigation-item:
    backgroundColor: "transparent"
    textColor: "{colors.nav-text}"
    rounded: "{rounded.pill}"
    height: "38px"
    padding: "9px 14px"
---

# Design System: SeeSum 悉数

## Overview

**Creative North Star: "安静的陈列柜"**

SeeSum 的界面像一间只属于主人的安静陈列柜：灯光柔和，物件被妥善摆放，每张标签都写得清楚，没有促销牌、没有喧闹的色块。森林绿在这里不是品牌横幅，而是柜体的衬色；白色卡片是被照亮的搁板；暖灰背景是房间本身的墙面。用户走进来，是为了看清自己拥有什么、花了多少、还值不值得留着。

整个系统以桌面端的阅读节奏组织：236px 的侧栏负责空间导航，主区域以 1320px 为上限保持舒适的阅读宽度，卡片、指标与表格在同一套间距里呼吸。信息密度偏高但不拥挤，靠的是层级而不是留白；名称、金额、状态、日期各有固定的字重与位置，扫读时不会互相争夺注意力。

品牌个性是**克制·自然·精准**。它拒绝传统后台管理系统的冷蓝与厚表格，也拒绝消费记账 App 的彩色卡片堆叠和营销腔。所有主题（森林绿、柔蓝、米咖、清新白）共享同一套语义 token 与组件骨架，只更换表面色、主色与图表色；暗色模式不是另一套设计，而是同一间陈列柜在夜间的照明。

**Key Characteristics:**
- 暖灰纸面背景 + 白色悬浮卡片 + 极细描边 + 弱阴影的四层表面关系
- 低饱和主色，全屏只在一个位置使用强主色（主操作或主指标）
- 药丸形交互控件、柔和圆角容器、克制的中性文字层级
- SF Pro Display 负责数字，SF Pro Text 负责界面，SF Mono 负责编号与元数据
- 八套主题 × 浅色 / 暗色，全部通过语义 CSS 变量切换，不写死颜色

## Colors

一套低饱和的自然色盘：森林绿做主音，暖灰做底，陶土红只负责危险与丢失。

### Primary
- **深林绿 Deep Forest**（`--forest`）：主按钮填充、侧栏选中态、关键数字强调、图表主线。它是整套系统唯一的高识别度色，出现面积始终克制。
- **苔纸绿 Moss Paper**（`--forest-soft`）：选中项背景、状态胶囊、图标底托、hover 反馈。它让主色以"被照亮的纸"的形式出现在大面积区域，而不是整块深绿。
- **淡苔 Pale Moss**（`--pale`）：进度条、封面 fallback 的光晕、装饰性图表底色。只做点缀，不承担信息编码。

### Neutral
- **雪纸 Snow**（`--snow`）：页面地面、输入框底色、抽屉面板。带一丝暖调，避免纯白的冷感。
- **暖白卡面 Warm White Surface**（`--surface`）：卡片与区块的默认表面。
- **抬升白 Raised White**（`--surface-raised`）：需要再抬一层的元素，例如指标卡内的图标底托。
- **雾灰 Warm Mist**（`--warm`）：默认 pill、soft 按钮、次级区块。
- **霜灰 Frost Grey**（`--frost`）：更冷一档的分隔区域，用于相邻表面的轻微区分。
- **森林墨 Forest Ink**（`--text`）：标题、主数字、强调文字。
- **炭绿 Charcoal Green**（`--body-text`）：正文与表单值。
- **苔灰 Moss Grey**（`--muted`）：说明文字、标签、次级信息。
- **浅苔灰 Pale Moss Grey**（`--weak`）：元数据、占位符、mono 编号。
- **陶土红 Clay Red**（`--danger`）：删除、丢失、逾期等不可逆或异常状态。

### Status
- 服役中 / 进行中：`--status-active`，同时使用 `--forest-soft` 作为胶囊底。
- 已退役 / 搁置：`--status-retired`，低对比，退到背景里。
- 已卖出 / 已通关：`--status-sold`，偏冷的灰绿。
- 丢失：`--status-lost`，与 `--danger` 同族的陶土色。

**The Theme-Set Rule.** 每套主题必须成套覆盖表面色、文字色、控件色、描边、焦点环、图表色与状态色。只改 `--forest` 会得到一套"换了主色的森林绿"，而不是一套新主题。

### Bear-inspired Themes

- **石墨红**（`red-graphite`）：深石墨侧栏、纸白卡片、柔红强调；暗色使用炭灰表面与浅玫瑰红。危险操作保持陶土红，并配合文字与图标区分。
- **玫瑰松**（`rose-pine`）：奶油白、灰玫瑰与松青；暗色使用深紫灰表面、浅玫瑰强调，以及青、紫、金等可分辨的图表分类色。
- **双色雪**（`duotone-snow`）：深蓝灰侧栏与雪白内容区形成双色关系；暗色使用分层蓝灰表面与雾蓝强调。
- **马卡龙**（`catppuccin`）：参考 Catppuccin Latte / Macchiato；浅色为冷雾白与蓝紫，暗色为深靛灰与柔紫，图表搭配薄荷、浅蓝、蜜桃与淡金色。
- 新主题 token 位于 `src/styles/additional-themes.css`。石墨红、双色雪通过局部 sidebar token 确保深色导航在浅色模式下仍有清晰对比；手机导航抽屉复用同一配色。
- 输入框、下拉与日期控件的焦点态使用 1px 主色边框与 2px 低透明度外圈；浅色外圈为主色的 10%，暗色为 14%，避免实色粗描边。
- 参考 [Bear 主题系列](https://bear.app/faq/about-free-and-pro-themes-in-bear/) 与 [Rosé Pine 色板](https://rosepinetheme.com/palette/)，按 SeeSum 的数据与控件语义适配。

**The No-Hardcoded-Green Rule.** 组件、CSS 与内联 style 一律使用语义变量。`#7fa36f`、`#437d2b`、`#f2f8eb` 这类森林绿硬编码值不得出现在实现里；需要新颜色时先扩展 token。

**The One Accent Rule.** 一屏之内，强主色只出现在一个焦点上：主操作按钮、或主指标数字、或当前选中的导航项。其余位置用 `--forest-soft` 和中性色退让。

## Typography

**Display Font:** SeeSum Display（SF Pro Display，回退 Inter / Segoe UI / system-ui）
**Body Font:** SeeSum Text（SF Pro Text，中文回退 OPPOSans / PingFang SC / Microsoft YaHei UI）
**Label/Mono Font:** SeeSum Mono（SF Mono，回退 IBM Plex Mono / Cascadia Mono）

**Character:** SF 的精确几何负责数字与标题，中文系统字负责正文的可读性，SF Mono 只出现在资产编号、日期区间与小型元数据里。三者共同营造"手工标签贴在物件上"的秩序感，而不是技术产品的冷峻。

### Hierarchy
- **Display**（500，`clamp(48px, 5.1vw, 56px)` / 64px，字距 `-0.01em`）：总览页的主金额。每屏最多一个。
- **Headline**（500，28px / 34px）：页面标题 `h1`。与副标题之间保持 8px。
- **Title**（500，18px / 24px）：区块标题 `h2`；卡片组、图表卡、抽屉分区的入口。
- **Subtitle**（500，15px / 20px）：子区块标题 `h3`、资产卡片标题、列表主行。
- **Body**（400，14px / 22px）：正文段落、表单值、列表说明。根字号为 15px，正文刻意收小一档以换取密度。
- **Label**（400–500，13px / 18px）：表单标签、指标标签、导航项。导航分组标签使用 11px 与 `0.04em` 字距。
- **Mono**（400，12px / 16px，字距 `0.01em`）：资产编号、时间区间、技术性元数据。

**The Display-Numbers Rule.** 所有需要被"读到"的金额与大数字使用 SeeSum Display；正文、标签与按钮不使用 Display。数字的字重停在 500–600，不用 700 以上制造压迫感。

## Layout

应用外壳是 `236px` 固定侧栏 + 自适应主区域的 CSS Grid。侧栏在桌面端 `position: sticky`，可折叠到 `78px`，折叠状态写入 `data-sidebar-collapsed`。主区域 padding 为 `28px 30px`，内容容器最大宽度 `1320px` 并水平居中；页面标题区与内容之间保持 `26px` 的节奏。

总览页是「实物主展示 + 320px 今日洞悉侧栏」两栏结构：主列依次为页头 → 实物 Hero 摘要（一主两辅）→ 图表双列 → 最近资产 / 高价值资产双列。实物域保持 56px 主数字与完整状态条，订阅与游戏作为辅助摘要并列在下方。窄于 `1100px` 时侧栏并入主列、双列降为单列，侧栏在 `767px` 以下变为顶部栏 + 侧滑导航抽屉，`640px` 以下表单与统计网格进一步单列化。

卡片网格使用 `repeat(auto-fill, minmax(240px, 1fr))`（实物资产）与 `minmax(200px, 1fr)`（游戏库）。详情页由 Hero 区、指标网格、Tab 面板组成；详情内容在 `1320px` 内左对齐，概览区可带一个 `340px` 的右侧栏，但订阅详情以单栏为主。

**The 1320 Rule.** 内容宽度到 1320px 为止。更宽的屏幕增加呼吸边距，不增加信息列；一屏塞进更多列只会削弱陈列柜的秩序。

**The Two-Column Ceiling Rule.** 桌面端常规内容最多两栏。三栏只用于指标卡与状态统计这类同质、短小的数据单元。

## Elevation & Depth

系统用"弱阴影 + 色调分层"的混合方式表达深度，而不是靠厚度。页面地面（`--snow`）最平，卡片（`--surface`）抬起一层，需要强调的容器使用极淡的径向渐变做环境光，而不是加重阴影。阴影始终是森林绿或黑色的低透明度扩散，没有硬边、没有内阴影堆叠。

### Shadow Vocabulary
- **Ambient page shadow**（`box-shadow: var(--shadow)`）：卡片、面板、Hero 区的默认环境阴影，扩散大、透明度低，负责"浮起"而非"压住"。
- **Control shadow**（`box-shadow: var(--control-shadow)`）：按钮、下拉、日期弹窗等可交互控件的近距阴影，让控件看起来可点。
- **Inset hairline**（`box-shadow: inset 0 0 0 1px var(--line)`）：图标底托等小面积元素的描边替代方案。
- **Scrim**（`background: var(--scrim)`）：抽屉与确认框背后的遮罩，暗色模式下自动加深。

**The Two-Shadow Rule.** 系统只有两个阴影角色：容器环境阴影与控件阴影。不要为 hover、选中、强调各发明一套阴影；状态变化优先用边框色、背景色和位移表达。

**The Night-Lighting Rule.** 暗色模式不是把浅色反相，而是换一套照明：表面色接近纯黑灰，主色变为浅色发光体，阴影加深但扩散不变。暗色下不得残留浅底卡片、白色行项目或浅色统计块。

## Shapes

形态语言由两档圆角构成：**容器柔和**（20–28px）与**控件全圆**（999px）。卡片 24px，面板与 Hero 28px，详情区块 22px，封面 20px（游戏封面内层 14px），输入框 10px，下拉菜单 14–16px。按钮、pill、状态胶囊、导航项、分段控件全部使用药丸形。

描边统一为 1px `var(--line)`；需要更强分隔时使用 `1px dashed var(--line)` 而不是加粗或加阴影。封面不裁切贴纸描边，卡片 `overflow: visible` 以保留弹出菜单与贴纸效果。

**The Pill-For-Controls Rule.** 可点击的控件用全圆角；承载内容的容器用柔和圆角。不要给卡片加药丸形，也不要给按钮加 10px 圆角。

**The No-32 Rule.** 圆角上限是 28px。更大的圆角会让界面滑向消费类 App 的膨胀感。

## Components

### Buttons
- **Shape:** 全圆角药丸（999px），最小高度 38px，水平 padding 9px 17px，图标与文字间距 8px。
- **Primary:** 深林绿底 + 浅色文字；hover 切换到 `--primary-hover`；暗色模式改为低饱和绿底 + 主文字色，避免整块浅绿发亮。
- **Light:** 控件表面底 + 主色文字 + `--control-line` 描边 + 控件阴影，用于页头主操作（如「新增资产」）。
- **Soft / Secondary:** 雾灰底或透明底，主色文字，用于次级操作。
- **Danger:** 陶土红底；`danger-ghost` 为透明底 + 陶土红描边与文字。
- **Hover / Focus:** 位移与缩放都很克制（最多 `translateY(-4px)` 用于卡片，按钮只变色）；焦点使用 2px `--focus-ring` 外环。

### Pills & Status Capsules
- **Style:** 默认雾灰底 + 苔灰文字，12px；`pill.green` 使用苔纸绿底 + 深林绿文字。
- **Status capsule:** 高 26px，12px 字，内含 6px 状态点；背景随状态在苔纸绿、雾灰、冷灰绿、陶土红之间变化。
- **State:** 选中筛选 pill 使用 `--forest-soft`；状态胶囊只编码事实，不做可点击样式。

### Cards / Containers
- **Corner Style:** 24px（卡片）、28px（总览 Hero / 面板）、20–22px（详情区块）。
- **Background:** `--surface` 为主；总览 Hero 与洞察面板使用 `--surface-gradient-hero` / `--surface-gradient-card`，渐变只作为极淡的环境光。
- **Border:** 1px `--line`，不叠加第二条边。
- **Shadow:** 引用 Elevation 的环境阴影；详情页的次级卡片主动去掉阴影，只留描边与色调。
- **Internal Padding:** 20px 为标准；Hero 28px；紧凑指标卡 16–18px。

### Inputs / Fields
- **Style:** 1px `--line` 描边、10px 圆角、`--snow` 底、11px 12px 内边距；表单字体走 `--font-form`。
- **Toolbar variant:** 工具栏内的搜索与筛选使用药丸形、`--control-surface` 底、36px 高，聚焦时描边转主色并加 3px `--focus-ring`。
- **Focus:** 主色描边 + 柔和外环；不使用发光或强对比。
- **Error / Disabled:** 错误使用 `--danger` 文字与浅陶土底；禁用降低透明度并保留描边，不改变布局。

### Navigation
- **Style:** 236px 侧栏，分组标签 11px；导航项为 38px 高药丸，默认 `--nav-text`，hover / active 切换为 `--forest-soft` 底 + `--forest` 文字。
- **Structure:** 四组——总览 / 我的记录 / 事项 / 管理；组间用 1px `--line` 分隔。
- **Badges:** 提醒数量使用小型圆角计数胶囊，主色描边 + 浅底。
- **Mobile:** 顶部栏 58px，品牌 + 菜单按钮；导航抽屉保留完整桌面结构，带遮罩、焦点陷阱与 44px 触控目标。

### Asset Card
- **Shape:** 24px 圆角，最大宽 280px，最小高 270px，16px 内边距。
- **Composition:** 顶部 96px 封面区（方形、可贴纸旋转）→ 状态胶囊 → 标题两行截断 → 购买信息 / 位置 → 成本数字（Display）→ 目标进度条 → 极淡标签行。
- **Interaction:** hover 上浮 4px、描边微调；右上角更多按钮与操作圆钮默认隐藏，hover / 长按出现。
- **Progress:** 4px 轨道，`--chart-primary` 填充，目标位置用 4px 三角指针标记。

### Game Card
- **Shape:** 20px 圆角，12px 内边距，竖向 3:4 封面（14px 内圆角），与实物资产的方形封面形成明确区分。
- **Status:** 封面左上角悬浮 11px 胶囊，背景取状态色的 88% 混合，保留封面可读性。
- **Grid:** `repeat(auto-fill, minmax(200px, 1fr))`，比实物资产更密，因为游戏封面本身承担识别。

### Drawers & Dialogs
- **Drawer:** 从右侧滑入，最大宽 720px，`--snow` 面板，160ms 遮罩淡入 + 260ms 抽屉进入；记录型抽屉宽 520px，头 / 表单 / 底栏三段式。
- **Dialog:** 最大宽 460px，24px 圆角，陶土红图标 + 文案 + 双按钮，背后使用 `--scrim`。
- **Motion:** 统一使用 `cubic-bezier(0.16, 1, 0.3, 1)`，进入 160–260ms，不做弹跳。

### Charts
- **Colors:** 所有线条、填充、分段来自 `--chart-primary`、`--chart-primary-strong` 与 `--chart-category-1..6`；网格线使用 `--line` 虚线。
- **Tooltip:** 必须同时设置 `contentStyle` / `itemStyle` / `labelStyle` / `wrapperStyle`，使用 `--surface` 底与 `--text` 字色，避免暗色模式文字被默认黑色覆盖。
- **Shape:** 面积图使用 3px 主线与顶部 30–36% 的渐变填充；柱状图顶部圆角 12px；环图分段保持低饱和但可分辨。

### Date Picker & Custom Select
- **Date Picker:** 触发器和弹窗均为 SeeSum 自有样式（14px / 20px 圆角），7 列日历网格，禁止使用原生 `<input type="date">`。
- **Custom Select:** 药丸形触发器，14–16px 圆角下拉，6px 内边距；选项 hover / 选中使用苔纸绿底 + 主色文字，展开带 160ms 淡入。

## Do's and Don'ts

### Do:
- **Do** 用语义变量取值：`--forest`、`--surface`、`--line`、`--status-*`、`--chart-*`；新增主题时成套覆盖 token。
- **Do** 保持"暖灰地面 + 白卡片 + 1px 细边 + 弱阴影"的四层表面关系。
- **Do** 让金额与大数字使用 SeeSum Display，界面文字使用 SeeSum Text，编号使用 SeeSum Mono。
- **Do** 用单一强主色建立焦点；其余层级靠字重、字号与中性色区分。
- **Do** 对交互控件使用药丸形，对内容容器使用 20–28px 柔和圆角。
- **Do** 使用 `DatePicker` 与 `CustomSelect` 替代原生日期和下拉控件。
- **Do** 在暗色模式下检查卡片、列表项、输入框、图表 tooltip、空状态与抽屉，确保没有残留浅底。
- **Do** 保持桌面端的信息密度：卡片网格 `auto-fill`，宽屏不强行增加列数。

### Don't:
- **Don't** 使用高饱和色、强渐变、玻璃拟态或厚重阴影；渐变只能作为极淡的环境光。
- **Don't** 在组件、CSS 或内联 style 中写死森林绿 hex 或固定 hex；需要新颜色时先加 token。
- **Don't** 只改 `--forest` 就交付一套新主题；柔蓝、米咖、清新白的暗色底必须各自成套。
- **Don't** 使用传统后台管理系统的冷蓝灰配色、厚表格与密集表单布局。
- **Don't** 使用消费类记账 App 的彩色卡片堆叠、夸张图表动画或营销式"消费洞察"文案。
- **Don't** 给卡片使用 32px 以上的圆角，或给药丸按钮加小圆角。
- **Don't** 在暗色模式留下白色行项目、浅色统计块或大面积浅底卡片。
- **Don't** 在同一屏堆叠多个强主色焦点；主色是稀缺资源。
- **Don't** 为 hover、选中、强调各发明一套阴影；状态变化优先用背景、描边与轻微位移。
- **Don't** 使用原生 `<input type="date">` 或原生 `<select>` 作为主要交互控件。
