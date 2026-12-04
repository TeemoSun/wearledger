---
name: WearLedger Design System
description: Warm Linen & Charcoal Ink editorial lookbook combined with crisp Pro ledger typography for personal wardrobe asset management.
colors:
  canvas: "#f6f4ef"
  rail: "#edeae2"
  panel: "#ffffff"
  line: "#e4dfd5"
  control: "#9d9689"
  ink: "#1c1a17"
  dim: "#635e56"
  subtle: "#eae6dd"
  accent: "#9a4e31"
  mark: "#f5e8e1"
  key: "#1c1a17"
  key-hover: "#35312b"
  key-ink: "#faf8f4"
  danger: "#9c303d"
  danger-bg: "#fdf0f0"
  positive: "#28664f"
  positive-bg: "#eaf5ee"
  caution: "#85511d"
  caution-bg: "#fbf2e3"
  spring: "#3f6e58"
  summer: "#966428"
  autumn: "#9f523b"
  winter: "#4e5b7c"
  canvas-dark: "#111110"
  rail-dark: "#191815"
  panel-dark: "#1f1e1b"
  line-dark: "#302d28"
  ink-dark: "#f3efe7"
  dim-dark: "#aba498"
  accent-dark: "#de9879"
  mark-dark: "#2f221b"
  key-dark: "#efece4"
  key-ink-dark: "#191815"
typography:
  display:
    fontFamily: '"Inter", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, sans-serif'
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.03em"
  headline:
    fontFamily: '"Inter", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, sans-serif'
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.35
    letterSpacing: "-0.02em"
  title:
    fontFamily: '"Inter", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, sans-serif'
    fontSize: "0.95rem"
    fontWeight: 600
    lineHeight: 1.4
  body:
    fontFamily: '"Inter", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, sans-serif'
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: '"Inter", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, sans-serif'
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.33
rounded:
  badge: "6px"
  control: "8px"
  card: "12px"
  sheet: "16px"
  pill: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "20px"
  xl: "28px"
components:
  button-primary:
    backgroundColor: "{colors.key}"
    textColor: "{colors.key-ink}"
    rounded: "{rounded.control}"
    minHeight: "44px"
    padding: "8px 14px"
  button-primary-hover:
    backgroundColor: "{colors.key-hover}"
  button-secondary:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "8px 14px"
  card:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
  input:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    padding: "8px 12px"
  badge-accent:
    backgroundColor: "{colors.mark}"
    textColor: "{colors.accent}"
    rounded: "{rounded.badge}"
    padding: "2px 8px"
---

# WearLedger 设计规范（Design System）

> 本文档从 [`frontend/src/index.css`](frontend/src/index.css) 与现有 UI 组件库中沉淀而来，作为 WearLedger 前端视觉语言与交互行为的**单一权威设计契约**。所有新增页面、重构弹窗、图表与组件都应严格复用本文规定的语义 Token 与模式，避免出现局部拼接或风格漂移。
>
> - 产品字段与后端接口口径见 [`docs/DESIGN.md`](docs/DESIGN.md)
> - 工程目录、命令与前端约束见 [`AGENTS.md`](AGENTS.md)

---

## Overview

WearLedger 的核心模式是 **Operate（高效资产管理）** 与 **Lookbook Gallery（克制服饰陈列）** 的结合：**“Warm Linen & Charcoal Ink + Terracotta Accent（暖亚麻底色 + 炭墨字阶 + 赤陶点缀）”**。

- **视觉克制**：以材质与排版拉开层级（`canvas` -> `rail` -> `panel` 三层暖中性阶梯），用 `1px solid var(--line)` 分界替代沉重的盒装嵌套与弥散阴影，让服饰照片、CPW 单次成本数值与操作主线成为界面唯一主角。
- **台账精度**：全站基础文本启用 `tabular-nums` 等宽数字对齐，确保价格、件数、穿着次数与日期在画廊卡片、台账表格和 KPI 看板中严格纵向对齐。
- **桌面与移动同权**：桌面端采用固定 `220px` 侧边导航 + 高信息密度桌面筛选栏；移动端遵循“首屏先见衣物”，压缩标题与搜索/筛选高度，并将大弹窗自然转换为底部 Bottom Sheet，保留安全区（Safe Area）与 `>= 44px` 触控热区。

---

## Colors

所有颜色均通过 [`frontend/src/index.css`](frontend/src/index.css) 定义在 `:root` 与 `.dark`，并通过 `@theme inline` 映射为 Tailwind 工具类（如 `bg-canvas`、`text-dim`、`border-line`）。**严禁在组件中硬编码 Tailwind 默认调色板（如 `bg-gray-100`、`text-blue-600`）或冷色调纯灰。**

### Surface & Neutral Hierarchy（表面与中性层级）

| Token | Tailwind 语义 | Light (`:root`) | Dark (`.dark`) | 用途 |
| --- | --- | --- | --- | --- |
| `--canvas` | `bg-canvas` | `#f6f4ef` | `#111110` | 页面全局画布底、标签页容器底 |
| `--rail` | `bg-rail` | `#edeae2` | `#191815` | 侧边导航栏、表头行、图片未加载/展台衬底 |
| `--panel` | `bg-panel` | `#ffffff` | `#1f1e1b` | 卡片、弹窗、输入框、移动端底部导航栏 |
| `--subtle` | `bg-subtle` | `#eae6dd` | `#282622` | 次级悬停底、中性徽章底、图标悬浮反馈 |
| `--line` | `border-line` | `#e4dfd5` | `#302d28` | 所有 `1px` 分隔线、边框与图表网格线 |
| `--control` | `border-control` | `#9d9689` | `#736d63` | 控件悬停边界线、原生滚动条滑块 |
| `--ink` | `text-ink` | `#1c1a17` | `#f3efe7` | 一级标题、正文与关键数字 |
| `--dim` | `text-dim` | `#635e56` | `#aba498` | 次要说明、字段标签、占位符、图标默认色 |
| `--overlay` | `bg-overlay` | `rgb(20 18 15 / 0.52)` | `rgb(20 18 15 / 0.52)` | 对话框与抽屉遮罩层 |

### Action, Accent & Semantic Status（交互与状态色）

| Token | Light | Dark | 语义与用法 |
| --- | --- | --- | --- |
| `--key` / `--key-hover` / `--key-ink` | `#1c1a17` / `#35312b` / `#faf8f4` | `#efece4` / `#e0dcd3` / `#191815` | **主要实心动作**（Primary CTA）：高对比度炭墨/象牙键，用于保存、添加衣物等核心确定动作 |
| `--accent` / `--mark` | `#9a4e31` / `#f5e8e1` | `#de9879` / `#2f221b` | **赤陶品牌强调色**：当前导航激活、Tab/季节选中底、快速 `+1` 文字与交互焦点环 |
| `--focus` | `#9a4e31` | `#de9879` | `:focus-visible` `2px` 轮廓与输入焦点圈 |
| `--positive` / `--positive-bg` | `#28664f` / `#eaf5ee` | `#a1d4ba` / `#1b3029` | “在穿”状态、正面反馈 |
| `--caution` / `--caution-bg` | `#85511d` / `#fbf2e3` | `#f0c27d` / `#35291b` | “闲置”提示、空置预警 |
| `--danger` / `--danger-bg` | `#9c303d` / `#fdf0f0` | `#ffadb5` / `#351d26` | 删除衣物/图片/记录等破坏性操作、表单校验错误 |

### Seasons, Series & Studio Tints（季节、图表与影棚）

- **季节语义**：`--spring`（`#3f6e58` / `#84af98`）、`--summer`（`#966428` / `#d6aa65`）、`--autumn`（`#9f523b` / `#d49183`）、`--winter`（`#4e5b7c` / `#9da5e7`）。
- **图表色系**：双系列主对比色 `--series`（`#9a4e31` / `#de9879`）与 `--series-alt`（`#5c6d63` / `#8ba395`）；15 个预置分类色使用 `--category-0` 至 `--category-14`，自定义外溢分类回落 `--category-other`。
- **防闪烁主题机制**：[`frontend/public/theme-init.js`](frontend/public/theme-init.js) 在渲染首帧前读取 `localStorage['wearledger-theme']`（`light` | `dark` | `system`）切换 `html.dark` 与 `<meta name="theme-color">`，禁止向 `index.html` 写入内联 `<script>`。

---

## Typography

- **字体栈**：`--font-sans: "Inter", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, sans-serif`，全站中文均以简体中文撰稿。
- **数字排版**：`body` 全局继承 `tabular-nums`，所有金额、百分比、次数、天数与日期严禁出现宽度跳动。
- **层级规范**：
  - **页面主标题**（[`PageHeading.tsx`](frontend/src/components/layout/PageHeading.tsx)）：桌面端 `1.5rem`（`24px`），移动端 `1.25rem`（`20px`），`font-bold`，`tracking-[-0.02em]`，`text-wrap: balance`。标题属于页面 chrome 而非内容——它只比侧栏导航项（`14px`）高一级，把首屏让给衣物与数据。启用 `compactMobile` 时（如衣橱页），移动端自动隐藏副标题描述；标题行内的操作按钮在**所有断点**都保持 `44px` 高，标题行随按钮撑高而不是把按钮压扁。
  - **弹窗/卡片区块标题**：弹窗标题为 `1.0625rem` 移动端 / `1.25rem` 桌面端，`font-bold`、`tracking-[-0.02em]`、`line-clamp-2`、`wrap-anywhere`；列表卡片标题为 `text-sm/5` 移动端 / `0.95rem` 桌面端，`font-semibold`、`line-clamp-2`。
  - **KPI 核心指标值**：概览卡片与详情头部指标使用 `text-xl` ~ `1.65rem`，`font-semibold` 或 `font-bold`，单位使用 `text-xs font-normal text-dim` 或 `text-sm font-medium text-dim` 拉开主次。
  - **移动端防放大**：所有输入控件（[`Input.tsx`](frontend/src/components/ui/Input.tsx) `controlClass`）必须保持 **`text-base/5 sm:text-sm`**（移动端 `16px`，桌面端 `14px`），防止 iOS Safari 聚焦输入时自动缩放页面。

---

## Layout

- **壳层骨架**（[`AppShell.tsx`](frontend/src/components/layout/AppShell.tsx)）：
  - **桌面端 (`lg` / `>= 1024px`)**：左侧固定 `220px`（`w-[220px]`）`bg-rail` + 右边框侧边栏，顶部为 Brand，中部为 4 个主路由（概览 / 衣橱 / 品类 / 设置），底部固定 `ThemeToggle`；主内容区 `max-w-360` 居中，`px-8` ~ `xl:px-10`，`pt-7 lg:pb-10`。
  - **移动端 (`< 1024px`)**：精简顶部通栏 `bg-rail`（含 Brand + `ThemeToggle`，适配 `env(safe-area-inset-top)`），主内容区 `px-4 pt-3.5`，底部固定 4 栏白色导航 `bg-panel` + `safe-bottom`，主容器预留 `pb-[calc(5.5rem+env(safe-area-inset-bottom))]` 防遮挡。
- **响应式断点与网格规律**：
  - **衣橱画廊**（[`GarmentCollection.tsx`](frontend/src/components/garments/GarmentCollection.tsx)）：`grid-cols-2 min-[470px]:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5`，卡片间距移动端 `gap-2.5`、平板以上 `sm:gap-4`。卡片数据区固定为四行：**购入金额（粗体，主）+ 购入日期** → **单次成本（独占一行，`wrap-anywhere`，绝不与按钮同行）** → 分隔线 → **穿着次数 + 快捷 `+1`**。桌面端不再渲染全宽「今天穿过 +1」按钮行，快捷穿着始终是行尾的低干扰 `small`/`icon` 按钮，并带 `title` 提示初次使用者。
  - **衣橱台账**（[`GarmentCollection.tsx`](frontend/src/components/garments/GarmentCollection.tsx)）：`< 768px` 自动切换为卡片式 `MobileLedger`（单行顶栏含 `40×40` 缩略图、名称与 `44×44` `+1` 按钮，下方 3 列属性对齐栏，无横向滚动），`md:` 及以上展示语义化高密度 `<table class="min-w-[41rem]">`。
  - **衣橱筛选栏**（[`WardrobePage.tsx`](frontend/src/pages/WardrobePage.tsx)）：`sm:` 及以上为整卡合并双行筛选栏（上行搜索/视图切换/批量选择，下行季节胶囊 + 3 列下拉筛选），其下仅一行「共 N 件衣物」计数；`< 640px` 收敛为「单行搜索框 + 带已选计数的筛选抽屉按钮 [`WardrobeFilterSheet.tsx`](frontend/src/components/garments/WardrobeFilterSheet.tsx)」，紧接**一行**计数 + 视图切换 + 批量工具条。筛选抽屉内「排序方式」默认折叠（`<details>`），仅在用户选了非默认排序时展开。标题行的操作顺序为「添加衣物」（`primary`）在前、「AI 添加衣物」（`secondary`）在后；移动端后者收起为纯图标按钮。
  - **概览看板**（[`OverviewPage.tsx`](frontend/src/pages/OverviewPage.tsx)）：4 格汇总指标（移动端 2×2 内部细线分割，桌面端单行 4 列），图表面板 `space-y-5`、`xl:grid-cols-2`。
- **文本防溢出守则**：所有嵌套 Flex/Grid 容器必须声明 `min-w-0`；长名称与长价格优先配合 `truncate`、`line-clamp-2` 或 `wrap-anywhere` 使用。

---

## Elevation & Depth

WearLedger 采用**低海拔色调分层**，避免多余投影堆叠：

1. **Level 0 — 语义表面分层**：页面底（`canvas`）承载表头/导航/图槽（`rail`）与内容卡片（`panel`）。
2. **Level 1 — `shadow-panel` (`0 1px 2px rgb(28 25 23 / 0.04)`)**：配合 `border border-line` 应用于 [`Card.tsx`](frontend/src/components/ui/Card.tsx)、画廊卡片、输入框与次级按钮（`secondary`）。
3. **Level 2 — `shadow-float` (`0 16px 44px rgb(15 15 25 / 0.18)`)**：仅用于脱离页面流的高层级浮层——[`Dialog.tsx`](frontend/src/components/ui/Dialog.tsx)、弹窗 [`Select.tsx`](frontend/src/components/ui/Select.tsx) 与图片源选择弹出层（[`ImagePicker.tsx`](frontend/src/components/garments/ImagePicker.tsx)），且必须使用固定层序：`普通 Dialog z-50`、`Select 下拉 z-[60]`、`高优确认/子选择弹窗 (priority) z-[80]`、`跳过导航链路 z-[85]`。

---

## Shapes

| 维度 | 规范 | 应用场景 |
| --- | --- | --- |
| 图片容器比例 | `aspect-[4/5] sm:aspect-[3/4]` | 画廊卡片封面、详情页主图、表单预览图块；列表紧凑缩略图固定 `size-10`（`40×40`） |
| 徽章与小图 | `rounded-md`（`6px`） | [`Badge.tsx`](frontend/src/components/ui/Badge.tsx)、列表 `40×40` 缩略图、详情内小控件 |
| 按钮与控件组 | `rounded-lg`（`8px`） | [`Button.tsx`](frontend/src/components/ui/Button.tsx)、`.choice` 切换胶囊、`Select` 浮层、侧边导航项 |
| 卡片与输入框 | `rounded-xl`（`12px`） | [`Card.tsx`](frontend/src/components/ui/Card.tsx)、画廊卡片、[`Input.tsx`](frontend/src/components/ui/Input.tsx)、桌面详情图框 |
| 弹窗与照片图块 | `rounded-2xl`（`16px`） | 桌面弹窗、`ImagePicker` 交互图块；移动端 Bottom Sheet 为 `rounded-t-2xl rounded-b-none` |
| 全圆角 | `rounded-full` | 季节筛选胶囊、图标浮动小按钮（放大镜/加图角标）、Sheet 顶部拖拽把手（`h-1 w-9`） |

---

## Components

### Core Primitives（[`frontend/src/components/ui/`](frontend/src/components/ui/)）

- **Button**：提供 4 种语义变体（`primary` / `secondary` / `ghost` / `danger`）与 3 种尺寸（`normal min-h-11`（`44px`，桌面与移动统一）、`small min-h-9`、`icon 40×40`——`icon` 在粗指针或 `< 640px` 下由 `.touch-square` 兜底到 `44×44`）。默认 `type="button"` 防止表单误提交；`busy` 时禁用交互并展示平滑旋转的 `LoaderCircle`。
- **Dialog / Bottom Sheet**：基于 `@radix-ui/react-dialog`；`size !== 'small'` 时在 `< 640px` 视口自动转化为底部抽屉（`max-h-[92dvh]`、顶部抓手指示条、`safe-area` 底部留白）；支持 `priority` 叠层防止主表单与确认窗/品类选择器冲突；`busy` 时锁死 Esc 与外点关闭；开启时锁定焦点至标题，关闭时焦点自动回落原触发按钮或 `#main`。
- **Input & Select**：共用 `controlClass` 保证高度、圆角、`aria-invalid` 红框警告态与高对比度模式一致性。所有可触达控件在粗指针或 `< 640px` 下由 CSS 统一兜底 `min-height: 44px`（`.touch-target` / `.choice` / `.touch-square`）。

### Domain Patterns（[`frontend/src/components/garments/`](frontend/src/components/garments/)）

- **去箱体化的详情与表单排版**：
  - 详情页（[`GarmentDetailDialog.tsx`](frontend/src/components/garments/GarmentDetailDialog.tsx)）顶部将图片缩略图与状态/品类徽章、CPW 指标（竖线分隔）紧凑横排，而非将摘要指标重包进额外灰底卡片；底部用极简 `Tabs` 切换「记录穿着」与「衣物资料」。
  - 新增/编辑表单（[`GarmentFormDialog.tsx`](frontend/src/components/garments/GarmentFormDialog.tsx) + [`ImagePicker.tsx`](frontend/src/components/garments/ImagePicker.tsx)）顶部采用「交互式圆角写真块 + 右侧衣物名称并排」布局，省去冗余上传提示卡片；点击图片块弹出包含「拍照上传 / 从相册选择」的操作表单。
- **动态着色衣物预览**（[`GarmentSilhouette.tsx`](frontend/src/components/garments/GarmentSilhouette.tsx)）：
  - 未上传图片时，由 `resolveKind` 匹配 16 套去色 WebP 底图（[`frontend/src/assets/garment-previews/`](frontend/src/assets/garment-previews/)），并放置在带辐射光斑的 `.garment-studio` 展台上；
  - 必须通过 React `useId()` 为每个 `<svg><filter>` 分配唯一 ID，配合 `fabricRamp` 对 `feComponentTransfer` 三通道重映射，兼顾纯白亮色面料的高光余量与深色面料的轮廓反光。
- **动效收敛原则**：仅在 `@media (prefers-reduced-motion: no-preference)` 下触发轻微位移动画（`220ms` 弹窗/抽屉、`320ms` 预览入场），统一使用 `cubic-bezier(0.16, 1, 0.3, 1)`，图表禁用冗余入场动画（`isAnimationActive={false}`）。

---

## Do's and Don'ts

### Do（应当遵循）

- 始终优先使用语义工具类（`bg-canvas`、`bg-panel`、`bg-rail`、`text-ink`、`text-dim`、`text-accent`、`border-line`、`bg-mark`）。
- 确保所有 `<Dialog>`、`<Select>`、Popover 的弹层层级遵循 `z-50 -> z-[60] -> z-[80]` 秩序，防止确认弹窗被表单遮挡。
- 为每个 `<svg><filter>` / `<linearGradient>` 使用 `useId()` 隔离 ID，避免多卡片同屏时因首张卡片移除或浅暗切换导致全页图形空白。
- 所有移动端交互控件保证至少 `44×44px` 实际命中区域，所有列表标题/金额容器加 `min-w-0` + `wrap-anywhere` / `line-clamp-2`。
- 使用标准简体中文文案，对空状态/错误态/加载态明确给出图标与操作引导（`EmptyState` / `ErrorState` / `LoadingState`）。

### Don'ts（明确禁止）

- **禁止恢复厚重边框与嵌套盒装卡片**：不要在弹窗/抽屉内部再套多层 `Card` 边框，优先用留白和单层 `border-t`/`border-b` 分隔。
- **禁止出现未受 `prefers-reduced-motion` 保护的装饰性弹跳/闪烁动画**，以及与 WearLedger 静谧质感违背的霓虹/高饱和蓝紫渐变或玻璃拟态泛滥。
- **禁止对 `<input>` 设置小于 `16px` 的移动端字号**（保持 `text-base/5 sm:text-sm`），否则移动端 Safari 聚焦会自动缩放视口。
- **禁止在 `frontend/index.html` 中添加内联脚本**或内联事件处理器（受后端 `script-src 'self'` CSP 策略拦截）。
- **禁止在桌面表头/移动端列表用缩写破坏可扫描性**，以及在金额/次数指标上遗漏 `tabular-nums`。
