# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

（从仓库 AGENTS.md 与任务 brief 推断）主要用户是**把自己衣柜当资产记账的个人**：记账习惯强、
在意"每一件衣服到底值不值"（单次穿着成本 CPW），日常在手机上快速打卡"今天穿过"、
偶尔在桌面端批量整理、录入新衣物。单人使用（单管理员账号），无多角色。

## Product Purpose

WearLedger 把个人衣物当成资产台账管理：记录购入价格与日期、穿着次数，自动计算净投入、
单次穿着成本（CPW）、持有天数与闲置提醒，并提供月度/年度支出、四季与品类分布统计。
成功 = 用户能坚持每天 10 秒内完成打卡，并从统计里真正改掉"买而少穿"的习惯。

## Positioning

不是穿搭社区，也不是通用记账软件：**衣物维度的成本核算**（按件 CPW、闲置预警、
四季/品类结构）是邻近产品（记账 App、穿搭 App）无法照抄的机制。拍照 + AI 自动录入
进一步把录入成本压到"拍一张照片"。

## Operating Context

- 全程简体中文；时区固定 Asia/Shanghai 的"今日"日历（AGENTS.md §7）。
- 移动端（iPhone 390px 级）为主要打卡场景；桌面端（1280px+）为整理与复盘场景。
- 自部署（Docker / 反向代理），本地照片存储；无社交、无分享、无外部访客。

## Capabilities and Constraints

- 功能面：登录会话（双 Token + CSRF）、衣物 CRUD（乐观锁 409）、穿着打卡（+1）、
  品类管理（内置 15 品类、分组、删除受限）、统计看板、CSV/JSON 导出、偏好设置
  （默认视图/货币符号/闲置阈值）、照片上传（JPEG/PNG/WebP/GIF，10MB）、
  AI 涂抹抠图与 AI 自动录入任务队列（轮询）。
- 硬约束（AGENTS.md）：CSP `script-src 'self'` 禁内联脚本；`npm run build` 零报错；
  每个滤镜 `useId()` 隔离；`theme-init.js` 防闪烁三态主题；未保存离开确认
  （`useUnsavedChanges`）；会话失效时 `ReauthDialog` 重认证；tabular-nums 金额对齐。
- 明确未决（记录，不擅自决定）：AI 录入的后端任务状态粒度、多币种换算、
  图片 CDN/压缩策略——后端契约本任务不改。

## Brand Commitments

- 名称 **WearLedger** 不译；界面文案用简体中文、动词开头的用户语言（"保存修改"）。
- 视觉气质延续"克制的账本"：暖中性底、低饱和强调色、1px 细线分隔、
  低阴影层级（用户认可的既有基线，重设计时保留气质但允许换具体色板/字体）。
- 不使用：渐变横幅、毛玻璃卡片堆叠、中点串、全大写 eyebrow、fade-in-up 滥用、
  单一圆角通吃、`→` 后缀按钮（任务 brief 红线）。

## Evidence on Hand

- 仓库文档：AGENTS.md（工程契约）、docs/DESIGN.md（字段与接口）、README.md（部署）。
- 真实种子数据环境：本地栈已验证（65 件衣物、46 品类、780 条穿着记录）。

## Product Principles

1. **打卡优先**：任何页面里"记录一次穿着"都是一键可达的轻动作。
2. **账本诚实**：数字（价格、CPW、天数）一等公民，等宽对齐，不装饰化。
3. **少而准**：每屏一个主操作；筛选/排序藏在清晰但克制的控件后面。
4. **照片是主角**：衣物的视觉载体是照片（或品类剪影），界面后退。

## Accessibility & Inclusion

- 目标 WCAG 2.2 AA：正文对比 ≥ 4.5:1，触控目标 ≥ 44×44 CSS px，
  完整键盘可达（焦点可见、焦点回弹、Esc 关闭弹层）。
- `prefers-reduced-motion` 下禁用装饰动画（既有约定，保留）。
