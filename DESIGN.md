---
name: WearLedger Design System
description: 白架展台 × 吊牌事实——近白暖纸画布上的衣物陈列与账本数字，赤陶印章只盖在关键动作上；骨架遵循 Apple HIG（排版与留白定层级），度量取自 Material 3 token。
world: wardrobe-white-shelf-tag-facts
colors:
  canvas: "#faf9f7"
  rail: "#f1efe9"
  panel: "#ffffff"
  subtle: "#eeebe4"
  line: "#e5e1d8"
  control: "#8f897c"
  ink: "#1d1b16"
  dim: "#615d52"
  accent: "#a24e2c"
  accent-ink: "#6b3216"
  mark: "#f6e7dd"
  key: "#1d1b16"
  key-hover: "#37342c"
  key-ink: "#faf9f7"
  overlay: "rgb(24 20 15 / 0.5)"
  focus: "#a24e2c"
  danger: "#b03642"
  danger-bg: "#fbeeee"
  positive: "#2e6b50"
  positive-bg: "#e8f3ec"
  caution: "#8a5a14"
  caution-bg: "#faf0da"
  canvas-dark: "#14130f"
  rail-dark: "#1c1a15"
  panel-dark: "#232019"
  subtle-dark: "#2e2a22"
  line-dark: "#37332a"
  control-dark: "#7d7668"
  ink-dark: "#f2efe7"
  dim-dark: "#aca596"
  accent-dark: "#e6a077"
  accent-ink-dark: "#f4cdb4"
  mark-dark: "#3a2418"
  key-dark: "#f2efe7"
  key-hover-dark: "#e0dcd1"
  key-ink-dark: "#14130f"
  danger-dark: "#f09a9a"
  danger-bg-dark: "#3c1f22"
  positive-dark: "#7cc09a"
  positive-bg-dark: "#1d2e24"
  caution-dark: "#e2b04d"
  caution-bg-dark: "#332a18"
typography:
  display:
    fontFamily: '"Schibsted Grotesk Variable", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, sans-serif'
    fontSize: "2.25rem"
    fontWeight: 600
    lineHeight: "44px"
    letterSpacing: "0"
  headline:
    fontFamily: '"Schibsted Grotesk Variable", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, sans-serif'
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: "32px"
    letterSpacing: "0"
  title:
    fontFamily: '"Schibsted Grotesk Variable", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, sans-serif'
    fontSize: "1rem"
    fontWeight: 500
    lineHeight: "24px"
    letterSpacing: "0.01em"
  body:
    fontFamily: '"Schibsted Grotesk Variable", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, sans-serif'
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: "20px"
    letterSpacing: "0"
  label:
    fontFamily: '"Schibsted Grotesk Variable", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, sans-serif'
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: "20px"
    letterSpacing: "0.007em"
rounded:
  badge: "8px"
  input: "8px"
  button: "12px"
  card: "16px"
  sheet: "28px"
  pill: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  2xl: "32px"
  3xl: "48px"
components:
  button-primary:
    backgroundColor: "{colors.key}"
    textColor: "{colors.key-ink}"
    rounded: "{rounded.button}"
    height: "40px"
    padding: "0 16px"
  button-large:
    height: "56px"
    rounded: "{rounded.button}"
  button-small:
    height: "32px"
    note: "仅 pointer:fine 桌面密集场景；触控环境统一 ≥44px"
  input:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.input}"
    height: "56px"
    note: "移动端 56px 满足 M3 文本框高度与 44px 触控；桌面密集表单可用 40px"
  card:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    stroke: "1px {colors.line}"
  dialog:
    rounded: "{rounded.sheet}"
    padding: "24px"
    elevation: "level3"
---

# WearLedger 设计规范（Design System v2 · 白架展台）

> 本文档是 2026-12 UI 重构的**单一权威视觉契约**，取代 v1（Warm Linen & Charcoal Ink）。
> 重构方向：**外观与交互**，功能、路由、数据流、API、测试原样保留。
>
> - 产品事实与工程约束见 [`PRODUCT.md`](PRODUCT.md) / [`AGENTS.md`](AGENTS.md)
> - 产品字段与接口口径见 [`docs/DESIGN.md`](docs/DESIGN.md)
> - 未决事项见 [`.design/deferred.md`](.design/deferred.md)

---

## Overview — 视觉世界

**「白架展台 × 吊牌事实」**：想象一个 near-white 的木质衣架展台，每件衣物像美术馆展品一样
站在 4:5 的展位上；下面挂着的不是价签，而是**吊牌**——印着购入价、穿着次数和单次成本
（CPW）的事实卡。赤陶色只用在两处：当前所在位置（导航/选中）和页面唯一的关键动作
（primary 按钮）。其余一切交给排版、留白和 1px 细线。

- **Apple HIG 定骨架**（信息层级靠排版与留白，不靠卡片堆叠）：
  - 最重要内容靠上、靠前（HIG Layout：视觉层级 MUST）；
  - 每视图最多 1–2 个强调操作，用 style 而非 size 区分主次（HIG Buttons：MUST）；
  - 桌面 = sidebar（≥840px），移动 = bottom tab bar（<840px）；tab 只导航不动作（HIG Tab bars MUST）；
  - 文案动词开头、说用户的话（"保存修改"，不是"提交"）。
- **Material 3 定度量**（所有数值查自 `product-design-guides/scripts/material-token.py`，
  离线表 version 42.0.1，来源 m3.material.io 组件 specs 快照 2026-12-04）：
  - 字号阶梯 = M3 typescale 全 15 档（取 6 档使用）；
  - 按钮/输入框高度、点击区、形状圆角、elevation、状态层透明度、断点均取 M3 token；
  - 暗色模式 = M3 色彩角色映射（surface / surfaceContainer / onSurface /
    primary / onPrimary / primaryContainer / error…），不是颜色反相。
- **平台界限**：网页即网页。不引入 FAB、bottom sheet 之外的 Android 专属形态、
  navigation rail、tonal surface 滥用；图标只用 lucide（本仓库的"SF Symbols 位"）。

### 旧 → 新核心差异（5 条）

1. **画布提亮**：`#f6f4ef`（偏黄）→ `#faf9f7`（near-white 暖纸）。展台要白，衣物照片才
   不被底色染色；同时消灭检测器报的 cream-palette 观感。
2. **西文换字体**：Inter → **Schibsted Grotesk Variable**（OFL，自托管 woff2，CSP 安全）；
   中文继续系统字体栈（PingFang SC / MiYaHei / Noto CJK）。数字保留全局 `tabular-nums`。
3. **M3 度量接管**：字号、控件高度、圆角档、间距刻度、状态层透明度全部换成 M3 token
   映射（v1 的 6/8/12/16 四档圆角 → M3 形状标尺 8/12/16/28/full）。
4. **赤陶更亮一档**：`#9a4e31` → `#a24e2c`（白底对比 5.7:1，过 AA 且不闷）；深色
   `#de9879` → `#e6a077`。中性色阶全部按 M3 表面角色重算。
5. **信息层级去装饰化**：区块标题不再装进"卡片头条"（标题行 + 细线的组合退役），
   改用排版层级 + 分组留白 + `border-t/b` 分隔（HIG：分组靠留白与分隔线）。

---

## Colors — M3 色彩角色映射

所有颜色定义在 [`frontend/src/index.css`](frontend/src/index.css) 的 `:root` 与 `.dark`，
经 `@theme inline` 映射为 Tailwind 语义工具类（`bg-canvas`、`text-dim`、`border-line`…）。
**组件内禁止硬编码 hex 或 Tailwind 默认调色板**（logo 等 brand 例外见下表注）。

### 表面与内容（M3 surface 家族）

| CSS 变量 | Tailwind 语义 | Light | Dark | M3 角色 | Apple 对应 | 用途 |
| --- | --- | --- | --- | --- | --- | --- |
| `--canvas` | `bg-canvas` | `#faf9f7` | `#14130f` | `surface` | systemBackground | 页面画布、侧栏底 |
| `--rail` | `bg-rail` | `#f1efe9` | `#1c1a15` | `surfaceContainer` | secondarySystemBackground | 图槽衬底、搜索底、表头 |
| `--panel` | `bg-panel` | `#ffffff` | `#232019` | `surfaceContainerHigh` | tertiarySystemBackground | 卡片、弹窗、底部导航 |
| `--subtle` | `bg-subtle` | `#eeebe4` | `#2e2a22` | `surfaceContainerHighest`（hover 近似） | quaternary fill | 悬停底、次级按钮底 |
| `--line` | `border-line` | `#e5e1d8` | `#37332a` | `outlineVariant` | separator | 1px 分隔线、卡片描边 |
| `--control` | `border-control` | `#8f897c` | `#7d7668` | `outline` | opaque separator | 控件悬停边界、滚动条 |
| `--ink` | `text-ink` | `#1d1b16` | `#f2efe7` | `onSurface` | label | 标题、正文、关键数字 |
| `--dim` | `text-dim` | `#615d52` | `#aca596` | `onSurfaceVariant` | secondaryLabel | 次要说明、占位符 |
| `--overlay` | `bg-overlay` | `rgb(24 20 15 / 0.5)` | 同 | scrim | — | 弹层遮罩 |

### 动作与强调（M3 primary 家族）

| CSS 变量 | Light | Dark | M3 角色 | 用途 |
| --- | --- | --- | --- | --- |
| `--accent` | `#a24e2c` | `#e6a077` | `primary` | 当前导航、选中态文字/图标、焦点环 |
| `--accent-ink` | `#6b3216` | `#f4cdb4` | 容器上的强调文字 | `--mark` 底上的文字 |
| `--mark` | `#f6e7dd` | `#3a2418` | `primaryContainer` | 选中底、批量条、Tab 选中胶囊 |
| `--key` / `--key-hover` / `--key-ink` | `#1d1b16` / `#37342c` / `#faf9f7` | `#f2efe7` / `#e0dcd1` / `#14130f` | `inverseSurface`/`inversePrimary` 思路 | **primary 实心按钮**（浅色炭墨键、深色象牙键） |
| `--focus` | = `--accent` | = `--accent-dark` | focus ring 用 primary | `:focus-visible` 2px 轮廓 |

### 状态语义（M3 error / 自定 positive·caution，均过 AA）

| CSS 变量 | Light（文字 / 底） | Dark（文字 / 底） | 用途 |
| --- | --- | --- | --- |
| `--danger` / `--danger-bg` | `#b03642` / `#fbeeee` | `#f09a9a` / `#3c1f22` | 破坏性操作、校验错误（M3 error） |
| `--positive` / `--positive-bg` | `#2e6b50` / `#e8f3ec` | `#7cc09a` / `#1d2e24` | "在穿"、成功反馈 |
| `--caution` / `--caution-bg` | `#8a5a14` / `#faf0da` | `#e2b04d` / `#332a18` | 闲置提醒、待处理 |

### 数据色（保持 v1，已验证）

季节语义 `--spring/--summer/--autumn/--winter`、图表双系列 `--series/--series-alt`、
15 个分类色 `--category-0..14` + `--category-other`：浅/深两套值不变。

### 状态层（M3 state layers，交互反馈统一公式）

| 状态 | Token | 值 | 用法 |
| --- | --- | --- | --- |
| hover | `--state-hover` | 内容色 8% | 列表行/卡片悬停叠加 |
| focus | `--state-focus` | 内容色 10% | 键盘焦点叠加（另加 2px 轮廓） |
| pressed | `--state-pressed` | 内容色 10% | 按压叠加 |
| drag | `--state-drag` | 内容色 16% | 拖拽叠加（预留） |

实现统一用 `color-mix(in srgb, var(--ink) 8%, transparent)` 类表达式；语义悬停底
（`bg-subtle`）用于大面积容器，小控件用状态层。

---

## Typography

**字体栈**：`--font-sans: "Schibsted Grotesk Variable", "PingFang SC", "Microsoft YaHei",
"Noto Sans CJK SC", system-ui, sans-serif`。西文与数字由 Schibsted Grotesk 承担
（fontsource 自托管，`font-display: swap`，CSP `script-src 'self'` 不受影响）；
中文回落系统字体——不下载中文 webfont（体积与 FOIT 不可接受）。

**M3 字号阶梯 → 全站角色**（line-height / tracking 为 M3 token 原值；CJK 正文 tracking 归 0）：

| 角色 | M3 token | size/line-height | weight | 用途 |
| --- | --- | --- | --- | --- |
| display | `display-small` | 36/44（移动 30/38 用 `body-large`×缩放例外：仅 KPI 主数字） | 600 | 概览"累计净投入"主数字 |
| headline | `headline-small` | 24/32（移动用 `title-large` 22/28） | 700 | 页面主标题（PageHeading） |
| title-lg | `title-large` | 22/28 | 600 | 弹窗标题（桌面）、大区块标题 |
| title | `title-medium` | 16/24，tracking +0.01em | 500 | 卡片标题、列表行主文字、区块标题 |
| body-lg | `body-large` | 16/24 | 400 | 表单输入（移动端防 iOS 缩放必须 ≥16px）、引导文 |
| body | `body-medium` | 14/20 | 400 | 默认正文、表格单元格 |
| body-sm | `body-small` | 12/16 | 400 | 密集注释（移动端 KPI 标签等） |
| label | `label-large` | 14/20，tracking +0.007em | 500 | 按钮、导航项、chip |
| label-sm | `label-medium` | 12/16，tracking +0.03em | 500 | 徽章、元信息 |
| label-xs | `label-small` | 11/16 | 500 | 桌面表头、时间戳 |

- **数字排版**：`body` 全局继承 `tabular-nums`；金额、件数、天数、日期禁止宽度跳动。
- **KPI**：主指标用 display 36（移动 30）；次级指标用 `title` 16 或 22（视密度）。
- **移动端防放大**：一切输入控件保持 `text-base/5 sm:text-sm`（`Input` 已封装，勿改）。
- **禁止**：全大写 eyebrow、字重低于 400 的正文、>24px 的弹窗标题（M3 dialog headline
  上限 headline-small 24）。

---

## Layout

**壳层**（[`AppShell.tsx`](frontend/src/components/layout/AppShell.tsx)）：

- **断点决策点（M3）**：`--breakpoint-nav: 840px`。**≥840px** = Apple sidebar 模式：
  固定 232px 侧栏（导航 + 品牌 + 主题切换），主内容区 `max-w` 容器、水平留白
  32–48px；**<840px** = bottom tab bar（4 项、图标+单字标签、≥44px 点击区），
  页面标题从安全区下方开始。
  - M3 断点表：compact 0–599 / medium 600–839 / expanded 840–1199 / large 1200+；
    medium 对信息密集内容推荐单栏 + 底部导航，expanded 起双区 + 侧栏——840 即分界。
  - 组件级响应式仍用 Tailwind 默认 `sm/md/lg`（避免全局替换风险）；
    **仅导航壳层使用 `nav:` 断点**。
- **Tab bar 规则（HIG MUST）**：只导航，永不放动作；四项标签单字（概览/衣橱/品类/设置）；
  禁 overflow "更多"。
- **页面主操作（HIG Toolbars MUST）**：每页 trailing 侧唯一 primary 按钮
  （衣橱=添加衣物，品类=添加品类）；次要动作（AI 录入）用低强调 ghost 样式。
- **分组**（HIG Layout SHOULD）：相关项用留白或 `border-t/b` 分隔；不再用"卡片套标题头"
  的盒装层级；弹窗内部禁止再嵌套带边框 Card。

**响应式网格**（衣橱画廊 2–5 列、台账 md+ 表格、移动卡片台账）沿用 v1 结构，
比例统一见 Shapes。

**文本防溢出**：嵌套 Flex/Grid 容器声明 `min-w-0`；长名称配合 `truncate` /
`line-clamp-2` / `wrap-anywhere`。

---

## Elevation & Depth

M3 elevation 是层级关系，不是阴影堆叠（M3：优先色彩分层，阴影仅在需要时）：

1. **Level 0**：页面底（canvas）上的内容。卡片默认无阴影 + `1px border-line`
   （Apple 克制：hairline 优先）。
2. **Level 1（1dp）**：浮起于 canvas 的元素——KPI 卡、悬浮按钮、`shadow-panel`
   = `0 1px 2px rgb(28 25 23 / 0.05), 0 1px 3px rgb(28 25 23 / 0.05)`。
3. **Level 2（3dp）**：滚动中越过内容的 sticky 工具条（预留）。
4. **Level 3（6dp，M3 dialog 层）**：Dialog / BottomSheet / Select 浮层，`shadow-float`
   = `0 4px 10px rgb(24 20 15 / 0.1), 0 16px 40px rgb(24 20 15 / 0.18)`。

**弹层层级（不变，v1 已验证）**：普通 Dialog `z-50` → Select 下拉 `z-[60]` →
高优确认/子选择 `z-[80]` → 跳过导航链路 `z-[85]`。

---

## Shapes（M3 形状标尺）

| Token | 值 | M3 档位 | 应用 |
| --- | --- | --- | --- |
| `rounded-badge` | 8px | extra-small(+4) | 徽章、40×40 缩略图 |
| `rounded-input` | 8px | extra-small(+4) | 输入框、Textarea、Select 触发器 |
| `rounded-button` | 12px | medium | 全部按钮（同一 size 族同圆角——HIG：style 不用 size 区分主次） |
| `rounded-card` | 16px | large | 卡片、画廊展位 |
| `rounded-sheet` | 28px | extra-large | 桌面弹窗、移动 BottomSheet 顶部（M3 dialog 28dp） |
| `rounded-full` | 9999px | full | 季节/筛选胶囊、Sheet 把手、圆形图标钮 |

**图片比例**：画廊与详情统一 **4:5**（单一来源：`GarmentImage`，禁止调用方再传
`aspect-*` 覆盖）；紧凑台账缩略图 40×40。全站**不允许**出现第二套图槽比例。

---

## Components

### Core Primitives（[`frontend/src/components/ui/`](frontend/src/components/ui/)）

- **Button**（compound 变体，杜绝 boolean 泛滥）：`variant: primary | secondary | ghost | danger`
  × `size: normal 40px | large 56px | small 32px(仅桌面) | icon 40px`。
  - 高度 token（M3）：normal 40（M3 按钮 default height 40dp）、large 56（M3 Expressive
    全尺寸按钮；登录/表单主 CTA 用）、small 32 仅 `pointer:fine` 且非触控环境；
    **触控环境一切可点目标 ≥44×44 CSS px**（Apple 44pt 转移值，`.touch-target` 兜底）。
  - 状态：hover = 状态层 8%、pressed = 10%、disabled opacity 0.55 + 禁 pointer；
    `busy` 时 spinner 替换图标、锁交互。
  - React 19：直接 `ref` prop，无 forwardRef；`type` 默认 `button`。
- **Dialog / BottomSheet**（Radix 封装不变）：圆角 28、内边距 24（M3 dialog token）；
  `<640px` 非 small 尺寸自动转底部抽屉（`max-h-[92dvh]`、把手、safe-area）；
  busy 锁 Esc/外点；焦点入标题、关闭回触发元素或 `#main`（保持 v1 行为）。
- **Input / Select / Textarea**：高度 56px（M3 text field；触控环境天然 ≥44），
  桌面密集表单可 40px；圆角 8；`aria-invalid` 红框 + `role=alert` 错误文本；
  移动端字号 ≥16px。
- **EmptyState / LoadingState / ErrorState**：空态给"下一步"动作；加载 `role=status`；
  **错误 `role=alert`**（v1 用 status 是缺陷，已修）；错误文案 = 用户能执行的动作。
- **Toast**：右下/底部弹出，`role=status`；成功 toast 可携带一个"撤销"动作（≤8s）。

### Domain Patterns

- **画廊卡（白架展台）**：4:5 展位（`GarmentImage` 单一来源）→ 下方吊牌区两行：
  第一行名称（`title` 16/500，1 行截断），第二行事实行（品类 · 季节 · 金额 · CPW ·
  穿着次数，`label-sm` 级、dim 色、tabular）；品类名与衣物名相同时只显示一个（去冗余）。
  悬停：展位轻微提亮（状态层），名称变 accent。`+1` 动作在事实行尾部，40px 图标钮。
  **Accent 豁免条款**：`记录 +1` 是全站第三处、也是最后一种合法的 accent 用色——
  PRODUCT.md「打卡优先」原则高于"每屏两处 accent"的一般纪律；该豁免仅限
  穿着打卡动作本身（列表快捷 +1、详情记录穿着按钮文字），不外溢到其他列表动作。
- **台账表**：语义 `<table>`（不变）；表头 `label-xs`；数字列右对齐 tabular；
  行悬停状态层；操作列固定右缘。
- **筛选栏**：桌面一行 = 搜索（flex-1）+ 视图切换（segmented，M3）+ 批量 + **筛选摘要按钮**
  （打开抽屉式面板收纳季节/品类/状态/排序）；季节 chips 移动端保留横滑。
  （修复 v1 的 8 控件过载与 300px 空带。）
- **GarmentSilhouette**：`useId()` 滤镜隔离（不变）；展台光斑背景 `.garment-studio` 不变。
- **AIIntakeCard**：两阶段文案（识别衣物资料 / 保存到衣橱）不变；错误文案改用映射后的中文话术（后端 B4 观察联动）。

### Motion

- 原则：动效只表达"进入/离开/状态变化"，不做装饰循环；`prefers-reduced-motion` 全覆盖。
- 时长：浮层 220ms、预览入场 320ms、chip/页面切换 240ms；
  缓动统一 `cubic-bezier(0.16, 1, 0.3, 1)`（Apple 风格 spring 收尾，接近 M3
  emphasized-decelerate）；图表入场动画关闭（`isAnimationActive={false}`）。
- 焦点指示：2px `var(--focus)` 轮廓 + 2px offset（M3 focus indicator 3dp 的 web 适配，
  WCAG 2.4.13 合规）。

---

## Do's and Don'ts

### Do

- 语义工具类优先（`bg-canvas/bg-rail/bg-panel/text-ink/text-dim/text-accent/border-line/bg-mark`）。
- 每屏 1 个 primary；确认弹窗内按钮顺序 = 取消左、确认右（HIG alerts；确认非破坏时才可 primary）。
- 所有 `<svg><filter>/<linearGradient>` 用 `useId()`。
- 触控环境 ≥44×44；输入 ≥16px；正文对比 ≥4.5:1（占位符同样 ≥4.5:1）。
- 文案动词开头、说人话：CPW 显示为"单次成本"，首次出现处带公式提示。

### Don'ts

- 渐变横幅、毛玻璃卡片堆叠、"A · B · C"中点串、全大写 eyebrow、
  区块级 fade-in-up、全站单一圆角、`→` 后缀按钮（任务红线，全部禁止）。
- FAB、navigation rail、bottom sheet 滥用（仅 <640px 大表单/详情转 sheet）。
- 硬编码 hex（brand logo 除外——logo 三色收入 `--brand-1/2/3` token）。
- 表单/批量/筛选三处对同一枚举用三种交互模式：**≤6 项用 chips/pills，
  大集合用搜索弹层，写进组件 API 注释**。
- 移动端 `<16px` 输入字号；金额/次数出现非等宽数字。

---

## Token → CSS 变量对照表（实现映射）

| M3 token（来源 specs v42.0.1） | 值 | CSS 变量 / Tailwind | Apple 依据 |
| --- | --- | --- | --- |
| `md.sys.typescale.display-small` | 36/44 | `.text-display`（新增工具类） | Large Title（仅 KPI 用 600 加重） |
| `md.sys.typescale.headline-small` | 24/32 | `text-2xl/8`（页面标题桌面） | HIG Typography title |
| `md.sys.typescale.title-large` | 22/28 | `text-[1.375rem]/7`（移动页标题/弹窗标题） | — |
| `md.sys.typescale.title-medium` | 16/24 +0.01em | `text-base/6 font-medium tracking-[0.01em]` | body 语义 |
| `md.sys.typescale.body-large` | 16/24 | `text-base/6`（输入框/引导） | iOS 防缩放 16px 一致 |
| `md.sys.typescale.body-medium` | 14/20 | `text-sm/5`（默认正文） | — |
| `md.sys.typescale.body-small` | 12/16 | `text-xs/4` | footnote |
| `md.sys.typescale.label-large` | 14/20 500 | 按钮/导航文字 | button label |
| `md.sys.typescale.label-medium` | 12/16 500 | 徽章 | caption 2 |
| 按钮高度 default | 40dp | `Button normal min-h-10` | — |
| 按钮高度 large | 56dp | `Button large min-h-14`（登录/表单 CTA） | — |
| 触控目标 | 44×44pt（Apple） | `.touch-target/.touch-square`（<sm & coarse） | HIG Buttons 44pt（转移值） |
| 文本框高度 | 56dp | Input `h-14`（移动） | — |
| `md.sys.state.hover/focus/pressed/drag` | 8%/10%/10%/16% | `--state-*` + color-mix | — |
| `md.sys.focus-indicator` | 3dp/2dp | 2px outline + 2px offset（web 适配） | — |
| 形状标尺 | 8/12/16/28/full | `rounded-{badge,input,button,card,sheet}` | — |
| 弹窗内边距/圆角 | 24dp / 28dp | Dialog padding/rounded | — |
| `md.sys.elevation.level1/3` | 1dp / 6dp | `shadow-panel` / `shadow-float` | Apple：hairline 优先、阴影克制 |
| M3 断点 expanded | 840dp | `--breakpoint-nav: 840px`（仅 AppShell） | size classes：按宽度决策 |
| 状态容器（error） | M3 error | `--danger(-bg)` | — |
