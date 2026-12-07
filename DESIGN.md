---
name: WearLedger Design System
description: 白架展台 × 吊牌事实——近白暖纸画布上的衣物陈列与账本数字，赤陶标识选中与焦点，炭墨和象牙强调主操作。排版与留白借鉴 Apple HIG，度量参考 Material 3。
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
    note: "桌面密集操作 32px，触控扩到 44px"
  input:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.input}"
    height: "56px"
    note: "表单默认 56px，桌面精细指针场景可用 40px，紧凑搜索触控时至少 44px"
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

# WearLedger 设计规范 · 白架展台

产品事实见 [PRODUCT.md](PRODUCT.md)，字段和统计口径见 [docs/DESIGN.md](docs/DESIGN.md)，构建和验收见 [AGENTS.md](AGENTS.md)。界面度量和颜色的实现集中在 [index.css](frontend/src/index.css)，共享控件见 [components/ui](frontend/src/components/ui/)。

## 视觉方向

照片和品类预览放在暖白展位上。衣物名称、品类、适穿季节、购入金额和日期构成台账。界面通过排版、留白和细线建立层级，赤陶用于当前导航、选中、链接反馈和键盘焦点。浅色主题的实心主按钮用炭墨，深色主题用象牙。

Apple HIG 提供导航、层级和操作组织的参考。Material 3 提供色彩角色、字号、圆角和断点的参考。下表采用 CSS px，包含 WearLedger 为网页适配过的度量。无障碍目标为 WCAG 2.2 AA，44 × 44 CSS px 是额外的产品触控目标。

## 颜色与主题

使用 `bg-canvas`、`bg-panel`、`text-dim` 等语义类。色值集中在 CSS 变量中，照片、服饰色值、固定色卡和取色器色谱属于业务图形。

| 角色 | CSS Token | 用途 |
| --- | --- | --- |
| 画布 | `--canvas` | 页面及桌面导航背景 |
| 次级表面 | `--rail`、`--subtle` | 图槽、表头、分组和交互底色 |
| 抬升表面 | `--panel` | 卡片、底部导航和弹层 |
| 边界 | `--line`、`--control` | 细线分隔与可识别的表单控件边界 |
| 正文和次要文字 | `--ink`、`--dim` | 标题、正文、金额、提示及占位符 |
| 主操作 | `--key`、`--key-hover`、`--key-ink` | 实心按钮和日历选定日期 |
| 强调和选中 | `--accent`、`--accent-ink`、`--mark`、`--focus` | 当前位置、选项、筛选标签、焦点轮廓 |
| 反馈 | `--danger`、`--positive`、`--caution` 及对应的 `-bg` | 错误和破坏性操作、成功和在穿、警示和闲置 |
| 数据图与展位 | `--series`、`--series-alt`、季节色、分类色、`--studio-*` | 图表的曲线与区分、服饰预览背景 |

- 浅色、深色、跟随系统共用一套语义。首屏由外部脚本应用用户主题，根节点的 `color-scheme` 和浏览器主题色同步。系统主题变化时即时更新。
- 常规正文、提示文字和占位符对比度至少 4.5:1，大文本至少 3:1。可识别控件边界、焦点指示和传达数据的图形应达到 3:1。分隔线用于组织内容。
- 成功、失败、选中和警示同时通过文字、图标、轮廓或原生状态表达。图表须能从相邻的标签、明细表或列表读出数据。

## 字体、间距与形状

西文和数字使用自托管的 Schibsted Grotesk Variable。中文按 PingFang SC、Microsoft YaHei、Noto Sans CJK SC 和系统字体回退。金额、件数和日期使用等宽数字。

| 角色 | 字号 / 行高 | 用途 |
| --- | --- | --- |
| 主数字 | 36 / 44，窄屏 30 / 38 | 概览累计净投入 |
| 页面标题 | 24 / 32，窄屏 22 / 28 | 每页唯一主标题 |
| 弹层标题 | 22 / 28，窄屏 18 / 28 | Dialog 与 Bottom Sheet |
| 区块标题、衣物名称 | 16 / 24 | 列表主文字与局部分组 |
| 常规表单输入 | 16 / 24 | 触控和窄屏保持 16px，桌面密集场景可用 14 / 20 |
| 正文、按钮 | 14 / 20 | 正文、表格、按钮和常规导航 |
| 元信息、表头 | 12 / 16 或 11 / 16 | 图注、时间、徽章与密集表头 |

基础间距为 4、8、12、16、24、32、48px。宽屏弹层内容通常使用 24px 边距，窄屏使用 16px，日历等密集控件可单独收紧。卡片优先用单层背景与 1px 细线分组。轻阴影用于悬浮小控件与需要独立辨认的图上徽章，较高阴影用于弹层和通知。

| 形状 | 样式 | 用途 |
| --- | --- | --- |
| 8px | `rounded-badge`、`rounded-input` | 徽章、缩略图、文本输入和选择器 |
| 12px | `rounded-button` | 普通按钮和选择框的动作项 |
| 16px | `rounded-card` | 卡片、画廊展位和台账容器 |
| 28px | `rounded-sheet` | 桌面弹层及底部抽屉上缘 |
| 胶囊 | `rounded-full` | 季节、筛选标签、圆形图标钮 |

## 布局与导航

- 页面壳层在 `52.5rem`（默认 840px）起显示 232px 侧栏。其下使用底部四项导航「概览」「衣橱」「品类」「设置」，只承载导航。页面留出顶部与底部安全区和底栏滚动间距。
- `sm`（默认 640px）用于弹层呈现、辅助图表和中等宽度布局。`md`（默认 768px）起台账使用横向可滚动的语义表格，较窄时用逐件清单。画廊按可用宽度显示 2–5 列。
- 页面标题及右侧主动作可换行。主动作随任务切换，例如衣橱进入批量选择后强调「更改状态」，详情选择新照片后强调「上传图片」。独立设置表单各自有明确的保存按钮。
- 长名称、用户备注及金额可换行或在卡片中截断。父级 Flex/Grid 容器使用 `min-w-0`，图库和表格之外保持页面竖向滚动。表格将金额右对齐，移动台账保持同样的衣物、品类、金额、状态、日期和季节信息。
- 图标使用 Lucide。纯图标按钮提供动作名称，装饰图标对辅助技术隐藏。短提示可加 Tooltip，触控和键盘仍能识别并操作控件。

## 共享控件

### 按钮与表单

- `Button` 变体为 `primary`、`secondary`、`ghost`、`danger`。普通 40px，大按钮 56px，密集按钮 32px，图标按钮 40px。触控和窄屏用 `touch-target` 或 `touch-square` 扩大点击区。月份日历同一周固定七列，窄屏日期格可窄于 44px，保持至少 24px 宽、44px 高。
- 悬停、按下、选中和键盘焦点有可辨认的反馈。中性按钮参考 Material 的 8% / 10% 状态层，实心与危险按钮使用对应的专用状态。全局焦点样式为 2px 轮廓和 2px offset，滚动容器内可改为内描边。
- `Input`、`Select`、`Textarea` 和选择器触发按钮共用输入样式。普通表单 56px，非触控桌面可 40px，紧凑搜索在窄屏至少 44px。控件绑定可见标签或可访问名称。身份表单提供标准自动填充语义。
- 保存或提交期间锁定重复动作，显示具体进行中的文案。错误用 `aria-invalid` 和关联错误文本说明字段问题，提交失败后聚焦首个无效字段或错误提示。用户可在错误后继续修改重试。
- 少量可并排的筛选项用胶囊。编辑和批量选择衣物状态使用同一套六种状态及分组语义。品类用可搜索的分组选择器，筛选时额外提供「全部品类」。日期支持当前月的方向键导航、按月/年跳转和可选的清空。
- 自定义颜色支持点按、拖动、方向键和直接输入。无效色值保留在输入框，显示修正提示。颜色和选择状态同时有文字或选中标记。

### 弹层与反馈

- Radix 负责模态遮罩和焦点限制。普通弹窗在窄屏居底，大表单、详情、筛选和图片来源使用可滚动的 Bottom Sheet。短确认、日期和颜色选择器居中。面板高度随可用视口调整，长内容在内部滚动，底部操作避开安全区。
- 层级从底部导航 30、通知 40、普通弹层 50、Select 60、Tooltip 70、优先确认和子弹层 80 到跳过导航链接 85。子弹层关闭时回到触发控件，触发控件已移除时焦点回主内容。模态打开一般聚焦标题，图片来源从第一个选项开始。
- 确认框优先使用具体动作词，取消在前、确认在后。提交期间防止 Esc 或外点中断。衣物、品类、偏好和 AI 模型的未保存草稿受导航保护。会话失效时在原页重新登录，可继续编辑。
- 空态说明下一步，避免与同一区域的主按钮重复。加载和后台进度用 `role=status`，需要立即处理的错误用 `role=alert` 并提供重试或修正方式。仍需停留在弹层时，在弹层内显示反馈。
- 普通通知放在桌面右下、窄屏底栏上方。批量状态更新可从通知撤销，默认显示 8 秒，悬停或焦点进入时暂停计时。撤销采用衣物版本校验，保留后续编辑并报告恢复结果。

## 页面模式

| 页面 | 契约 |
| --- | --- |
| 登录 | 品牌、用户名、密码显隐、登录按钮及主题切换。桌面可配一张已有服饰图。登录错误与字段关联。 |
| 概览 | 累计净投入为主数字。其余 KPI 链接至对应衣橱清单。仅在所有衣物确实处于「在穿」时合并总数与在穿件数。支出图表有按期明细，分布图有文本列表。 |
| 衣橱 | 桌面同排展示搜索、视图、批量和筛选。窄屏先显示搜索与筛选，再显示结果、视图与批量。筛选即时更新，标签可逐一移除。排序和品类过滤都可从地址栏恢复。 |
| 品类管理 | 分组标题外置，行主链接进入对应衣橱筛选。行尾图标操作可编辑或删除。品类有衣物时说明原因并链接相应清单。 |
| 设置 | 主题、衣橱偏好、AI 模型、数据导出与会话各自有清晰的分组。AI 连接测试与保存分开，失败保留输入草稿。 |

- 画廊的衣物和 AI 录入卡片使用 `rounded-card`、`bg-panel` 和 1px `border-line` 包围图槽及信息。1:1 方形图槽使用居中裁切，批量选中的卡片使用强调色边框和选中底色。
- 图槽下依次展示衣物名称、品类及季节、购入金额和日期。相同的衣物名称与品类名只显示一次。无照片时用 `GarmentSilhouette`，SVG 滤镜和渐变 ID 用 `useId()` 隔离。
- 桌面表格和移动台账清单均用 1px `border-control/55` 分隔相邻衣物。台账缩略图为 40 × 40，详情主图展位为 4:5，查看原图时按原始比例展示。

AI 录入显示「识别衣物资料」与「保存到衣橱」两阶段，失败时提供重试和移除。状态措辞沿用产品字段，统计口径跟随后端时区。

## 动效与验收

浮层进场约 220ms，服饰预览约 320ms，表单步骤切换约 240ms。动效跟随状态变化，图表不自动播放入场动画。`prefers-reduced-motion` 关闭位移、入场和旋转动画，保留可辨认的状态反馈。

按 [AGENTS.md](AGENTS.md) 构建并检查桌面 1280 × 900 和移动 390 × 844 的两种主题。检查窄屏和导航断点附近的布局，覆盖长文本、空态、加载、错误及选中状态。键盘验收包括跳到主内容、控件焦点、弹层关闭和焦点恢复。滚动验收包括底部导航、表单操作和嵌套弹层。
