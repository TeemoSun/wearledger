# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

（从仓库 AGENTS.md 与任务 brief 推断）主要用户是**把自己衣柜当资产记账的个人**：在意购入
成本与持有开销，偶尔在桌面端批量整理、录入新衣物。单人使用（单管理员账号），无多角色。

## Product Purpose

WearLedger 把个人衣物当成资产台账管理：记录购入价格与日期，自动计算净投入与持有天数，
并提供月度/年度支出、四季与品类分布统计。
成功 = 用户能低成本维护一份准确的衣物资产台账。

## Positioning

不是穿搭社区，也不是通用记账软件：**衣物维度的资产台账**（购入价格、净投入、
四季/品类结构）是邻近产品（记账 App、穿搭 App）无法照抄的机制。拍照 + AI 自动录入
进一步把录入成本压到"拍一张照片"。

## Operating Context

- 全程简体中文；时区固定 Asia/Shanghai 的"今日"日历（AGENTS.md §7）。
- 移动端（iPhone 390px 级）为主要浏览场景；桌面端（1280px+）为整理与复盘场景。
- 自部署（Docker / 反向代理），本地照片存储；无社交、无分享、无外部访客。

## Capabilities and Constraints

- 功能面：登录会话（双 Token + CSRF）、衣物 CRUD（乐观锁 409）、
  品类管理（内置 15 品类、分组、删除受限）、统计看板、CSV/JSON 导出、偏好设置
  （默认视图/货币符号）、照片上传（JPEG/PNG/WebP/GIF，10MB）、
  AI 自动录入任务队列（轮询）。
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

## Product Principles

1. **账本诚实**：数字（价格、天数）一等公民，等宽对齐，不装饰化。
2. **少而准**：每屏一个主操作；筛选/排序藏在清晰但克制的控件后面。
3. **照片是主角**：衣物的视觉载体是照片（或品类剪影），界面后退。

## Accessibility & Inclusion

- 目标 WCAG 2.2 AA：正文对比 ≥ 4.5:1，触控目标 ≥ 44×44 CSS px，
  完整键盘可达（焦点可见、焦点回弹、Esc 关闭弹层）。
- `prefers-reduced-motion` 下禁用装饰动画（既有约定，保留）。
