# WearLedger 技术架构与产品设计文档

## 1. 项目定位

**WearLedger** 是一个面向个人自托管的**个人衣物资产管理系统（Personal Clothing Asset Management System）**。
聚焦管理个人衣橱中的所有服饰资产：明确“有什么衣服、什么时候买的、属于春夏秋冬哪个季节、属于什么品类（卫衣、秋衣、冲锋衣、羽绒服等）”，并结合照片画廊、扩展属性、穿着频次与单次穿着成本（CPW）统计，直观掌握衣橱结构与资产利用率。

---

## 2. 技术栈与部署拓扑

- **源码组织**：前后端分离目录（`frontend/` + `backend/`）
- **后端**：Go 1.23+（`CGO_ENABLED=0` 纯静态编译）、`github.com/go-chi/chi/v5`、`github.com/jackc/pgx/v5`、`github.com/golang-jwt/jwt/v5`、`golang.org/x/crypto`、`golang.org/x/image`
- **数据库**：PostgreSQL 16+（通过 `DATABASE_URL` 连接，`pgx/v5/stdlib` 连接池 `MaxOpenConns(25)` / `MaxIdleConns(5)`，表结构与预置品类在启动时幂等迁移）
- **文件存储**：衣物原图与服务端生成的缩略图存放在 `$DATA_DIR/uploads/`，通过受认证保护的 `/api/uploads/{filename}` 提供访问
- **前端**：React 19 + TypeScript + Vite + Tailwind CSS v4 + `@radix-ui/react-*`（Dialog / Select / Tabs / Tooltip 等现代无障碍原语，shadcn 风格设计）+ `lucide-react` + `recharts` + `zustand`
- **交付形态**：多阶段 `Dockerfile`（Node 构建前端 -> Go 静态编译 -> Alpine 非 root 运行时），Go 后端同时服务 `/api/*` 与前端构建产物 `dist/`（SPA fallback）；通过 `compose.yaml` 编排 `db`（`postgres:16-alpine`）、`wearledger` 与内网隔离的 `cutout` 抠图服务，GitHub Actions 自动构建并推送 `ghcr.io/teemosun/wearledger`。

---

## 3. 仓库目录结构

```text
wearledger/
├── .github/
│   └── workflows/
│       └── docker-publish.yml      # test + buildx push ghcr.io/teemosun/wearledger
├── backend/
│   ├── cmd/server/main.go          # 程序入口、-healthcheck 探针、优雅退出
│   ├── internal/
│   │   ├── config/                 # 环境变量加载、秘钥与强密码校验
│   │   ├── database/               # PostgreSQL 连接池、幂等迁移、预置品类种子、仓储层
│   │   ├── media/                  # 纯 Go 图片解码、魔数校验、缩略图生成与清理
│   │   ├── security/               # JWT、CSRF、登录限流（支持 TRUST_PROXY）
│   │   ├── service/                # 成本/CPW/统计计算（严格按 TZ 本地日历）
│   │   └── api/                    # Chi 路由、Auth/Garment/Category/Stats/Upload/Static
│   ├── tests/                      # Go 集成与接口测试
│   ├── go.mod
│   └── go.sum
├── frontend/
│   ├── public/
│   │   ├── favicon.svg
│   │   └── theme-init.js           # CSP 安全的主题防闪烁初始化脚本
│   ├── src/
│   │   ├── api/                    # fetch 客户端、自动 refresh 与 CSRF 注入
│   │   ├── components/
│   │   │   ├── ui/                 # 现代极简基础 UI 组件（Button/Card/Dialog/Badge 等）
│   │   │   ├── layout/             # 桌面侧边栏 + 移动端底部导航 AppShell
│   │   │   ├── garments/           # 衣物卡片、表格视图、筛选栏、新建/编辑抽屉、详情弹窗
│   │   │   └── charts/             # 四季分布、品类花费/件数、年度趋势图
│   │   ├── lib/                    # 格式化、常量映射、颜色工具、cn
│   │   ├── pages/                  # Login / Overview / Wardrobe / Categories / Settings
│   │   ├── stores/                 # Auth / Prefs / Toast 状态管理
│   │   ├── types/                  # API TypeScript 类型定义
│   │   ├── App.tsx
│   │   ├── index.css               # Tailwind v4 主题变量与排版
│   │   └── main.tsx
│   ├── index.html
│   ├── package.json
│   └── vite.config.ts
├── docs/
│   └── DESIGN.md
├── scripts/
│   └── docker-entrypoint.sh        # 修复 /data 挂载权限并降权为 appuser
├── .dockerignore
├── .env.example
├── .gitignore
├── AGENTS.md
├── compose.yaml
├── Dockerfile
├── LICENSE
└── README.md
```

---

## 4. 数据库 Schema 与预置分类

### 4.1 表结构

1. `users`
   - `id BIGSERIAL PRIMARY KEY`
   - `username TEXT NOT NULL UNIQUE`
   - `password_hash TEXT NOT NULL`
   - `token_version BIGINT NOT NULL DEFAULT 1`
   - `created_at BIGINT NOT NULL`
   - `updated_at BIGINT NOT NULL`
2. `refresh_tokens`
   - `id TEXT PRIMARY KEY`
   - `session_id TEXT NOT NULL DEFAULT ''`
   - `user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE`
   - `token_hash TEXT NOT NULL UNIQUE`
   - `user_agent TEXT NOT NULL DEFAULT ''`
   - `ip TEXT NOT NULL DEFAULT ''`
   - `expires_at BIGINT NOT NULL`
   - `revoked_at BIGINT`
   - `created_at BIGINT NOT NULL`
3. `categories`（衣物类型）
   - `id BIGSERIAL PRIMARY KEY`
   - `name TEXT NOT NULL UNIQUE`
   - `group_name TEXT NOT NULL DEFAULT '上装'`（`上装` / `内搭` / `外套` / `下装` / `连身` / `运动` / `鞋履` / `配饰`）
   - `icon TEXT NOT NULL DEFAULT 'shirt'`
   - `sort_order BIGINT NOT NULL DEFAULT 0`
   - `is_builtin BOOLEAN NOT NULL DEFAULT FALSE`
   - `created_at BIGINT NOT NULL`
   - `updated_at BIGINT NOT NULL`
4. `garments`（衣物资产主表）
   - `id BIGSERIAL PRIMARY KEY`
   - `name TEXT NOT NULL`
   - `category_id BIGINT NOT NULL REFERENCES categories(id) ON DELETE RESTRICT`
   - `season_spring BOOLEAN NOT NULL DEFAULT FALSE`
   - `season_summer BOOLEAN NOT NULL DEFAULT FALSE`
   - `season_autumn BOOLEAN NOT NULL DEFAULT FALSE`
   - `season_winter BOOLEAN NOT NULL DEFAULT FALSE`
   - `purchase_date TEXT NOT NULL`（`YYYY-MM-DD`）
   - `purchase_price DOUBLE PRECISION NOT NULL DEFAULT 0`
   - `status TEXT NOT NULL DEFAULT 'active'`（`active` 在穿 / `stored` 换季收纳 / `idle` 闲置 / `sold` 已售出 / `donated` 已送人 / `discarded` 已淘汰）
   - `sold_date TEXT`（可空，`YYYY-MM-DD`）
   - `sold_price DOUBLE PRECISION`（可空，回血金额）
   - `wear_count BIGINT NOT NULL DEFAULT 0`
   - `last_worn_at TEXT`（可空，`YYYY-MM-DD`）
   - `brand TEXT NOT NULL DEFAULT ''`
   - `size TEXT NOT NULL DEFAULT ''`
   - `color TEXT NOT NULL DEFAULT ''`
   - `color_hex TEXT NOT NULL DEFAULT ''`
   - `material TEXT NOT NULL DEFAULT ''`
   - `storage_location TEXT NOT NULL DEFAULT ''`
   - `purchase_channel TEXT NOT NULL DEFAULT ''`
   - `care_notes TEXT NOT NULL DEFAULT ''`
   - `notes TEXT NOT NULL DEFAULT ''`
   - `image_path TEXT NOT NULL DEFAULT ''`（仅文件名，实际位于 `$DATA_DIR/uploads/`）
   - `thumb_path TEXT NOT NULL DEFAULT ''`（仅文件名，实际位于 `$DATA_DIR/uploads/`）
   - `created_at BIGINT NOT NULL`
   - `updated_at BIGINT NOT NULL`
5. `wear_logs`（穿着打卡记录）
   - `id BIGSERIAL PRIMARY KEY`
   - `garment_id BIGINT NOT NULL REFERENCES garments(id) ON DELETE CASCADE`
   - `worn_date TEXT NOT NULL`（`YYYY-MM-DD`）
   - `note TEXT NOT NULL DEFAULT ''`
   - `created_at BIGINT NOT NULL`
6. `preferences`
   - `id INTEGER PRIMARY KEY CHECK (id = 1)`
   - `default_view TEXT NOT NULL DEFAULT 'gallery'`（`gallery` | `table`）
   - `currency_symbol TEXT NOT NULL DEFAULT '¥'`
   - `idle_warn_days BIGINT NOT NULL DEFAULT 90`
   - `updated_at BIGINT NOT NULL`

### 4.2 预置衣物分类（首次启动幂等写入）

- **上装**：`T恤`、`衬衫`、`卫衣`、`针织衫/毛衣`
- **内搭**：`秋衣/保暖内衣`
- **外套**：`冲锋衣`、`羽绒服`、`夹克/风衣`、`大衣`
- **下装**：`牛仔裤`、`休闲裤/运动裤`
- **连身**：`连衣裙/半身裙`
- **运动**：`运动装`
- **鞋履**：`鞋履`
- **配饰**：`包袋/配饰`

用户可在分类管理页面自由新增自定义品类、修改排序/分组，删除仅在无关联衣物时允许（有关联衣物返回 `409 Conflict` 并提示先迁移分类）。

---

## 5. 核心业务规则与计算口径

1. **时区一致性**：全站加载 `TZ`（默认 `Asia/Shanghai`），所有“今日”、`+1` 穿衣日期、持有天数、月/年购衣统计均以 `TZ` 本地日历计算，禁止使用 UTC 导致跨日偏差。
2. **季节校验**：创建或编辑衣物时，`seasons` 数组只允许 `spring`、`summer`、`autumn`、`winter`，且至少选择 1 个季节。
3. **状态与售出校验**：
   - `status` 枚举：`active`、`stored`、`idle`、`sold`、`donated`、`discarded`。
   - 当 `status != 'sold'` 时，忽略或清空 `sold_date` 与 `sold_price`；当 `status == 'sold'` 时允许填写 `sold_date`（默认今日）与 `sold_price`（>= 0）。
4. **成本指标计算**：
   - `net_cost`：若 `status == 'sold'` 且 `sold_price != nil`，则 `max(0, purchase_price - *sold_price)`；否则 `purchase_price`。
   - `cpw`（单次穿着成本）：若 `wear_count > 0`，`round2(net_cost / wear_count)`；否则 `null`。
   - `holding_days`：若 `status == 'sold'` 且存在 `sold_date`，计算 `purchase_date` 到 `sold_date` 的天数；否则计算 `purchase_date` 到 `today` 的天数（最小为 1）。
   - `daily_cost`：`round2(net_cost / holding_days)`。
   - `days_since_last_worn`：若有 `last_worn_at`，为 `last_worn_at` 至 `today` 天数；否则为 `purchase_date` 至 `today` 天数。
5. **穿着次数与打卡**：
   - 支持一键“穿一次 +1”接口（写入 `wear_logs` 并原子更新 `wear_count = wear_count + 1`、更新 `last_worn_at`），也支持在详情弹窗中查看/撤回（删除）最近穿着记录（撤回时同步递减 `wear_count` 并重算 `last_worn_at`）。
   - 在编辑表单中也允许直接录入/校准初始 `wear_count`（例如录入历史已穿过的旧衣服）。

---

## 6. 图片上传与缩略图处理

- 接口：`POST /api/garments/{id}/image`（`multipart/form-data`，字段名 `file`）与 `DELETE /api/garments/{id}/image`。
- 单文件上限：10 MB（`http.MaxBytesReader` 限制）。
- 内容安全校验：读取文件头通过 `http.DetectContentType` 与实际图片解码验证，仅接受 `image/jpeg`、`image/png`、`image/webp`、`image/gif`（禁止 SVG，防范脚本执行）。
- 存储与缩略图：
  - 使用 `crypto/rand` 生成随机文件名（如 `<uuid>.<ext>` 与 `<uuid>_thumb.jpg`），存放于 `$DATA_DIR/uploads/`，数据库仅存文件名。
  - 若解码成功，自动依据 EXIF 方向或直接等比缩放生成最长边不超过 `640px` 的 JPEG 缩略图（采用 `golang.org/x/image/draw` 的 `CatmullRom`），确保画廊页面高速加载。
  - 替换或删除衣物时同步清理旧的图片文件。
- 衣物详情返回 `cutout_available`，表示后端是否已配置抠图服务。用户在「涂抹抠图」中标记保留和去除，再预览或保存结果。
- `POST /api/garments/{id}/image/cutout/preview` 生成长边最多 800 px 的透明 PNG 预览。`PUT /api/garments/{id}/image/cutout` 保存长边最多 1600 px 的透明展示图和 640 px 缩略图，返回更新后的衣物数据。
- 两个接口都接收 `image_path`、`cutout_path`（缺省或空字符串表示尚无抠图）和 `points`。提示点为 `[x, y, label]`，其中坐标相对于应用 EXIF 朝向后的图片归一化到 `[0, 1)`，标签 `1` 表示保留、`0` 表示去除。最多 64 个点，至少一个保留点。原图或已保存的抠图被替换后返回 `409`，需重新打开编辑器。
- sidecar 通过 EdgeSAM ONNX 生成遮罩，重复编辑时复用最近一张图的编码。预览不入库，保存后清理上次抠图文件。旧版已保存的透明图片继续可用。
- 容器按需加载 ONNX Runtime CPU 或 OpenVINO GPU。默认空闲 600 秒后释放模型及缓存，`CUTOUT_IDLE_UNLOAD=0` 表示常驻。遮罩边缘由 `CUTOUT_MASK_FEATHER` 控制。
- 访问：`GET /api/uploads/{filename}` 受 `requireAuth` 保护，严格校验文件名格式 `^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp|gif)$` 且 `filepath.Clean` 防穿越，返回 `X-Content-Type-Options: nosniff` 与 `Content-Security-Policy: default-src 'none'`。

---

### AI 自动录入

- `ai_settings` 保存 HTTPS Base URL、模型、思考等级和 AES-GCM 加密的 API Key。API 响应与数据导出不包含密钥。更改模型服务地址时需填写该地址的密钥。
- `ai_intake_jobs` 保存上传原图和缩略图、任务阶段、尝试次数、失败原因、租约及衣物关联。前端上传使用 `Idempotency-Key`。一个后台 worker 顺序处理，租约到期可恢复。创建衣物和任务成功状态在同一 PostgreSQL 事务提交。
- 模型以实际品类 ID 和归一化框、提示点作为输出。内部 `POST /cutout/auto` 接收 `X-Cutout-Guide`（`box`、`keep`、`remove`），复用 EdgeSAM 的图像编码。本地候选从框、正点和负点中计算。模型核对原图、保留与去除像素，最多请求一次自动修正，独立再次验收合格后入库。无法确定唯一主体、抠图质量或结构化资料时任务失败。
- 请求默认 `reasoning_effort=high` 与 `max_tokens=16384`，优先流式读取。输出达到限制时降思考级别，结构错误时调整温度并重申格式。暂时性网络或服务错误有有限次数的退避重试。任务重试复用原图。
- AI 录入的购入日期为空，购入金额在 PostgreSQL 中为 NULL。响应以 `purchase_price_unknown` 标记未知金额，CSV 留空，未知金额不计入成本和 CPW，未知日期不计入按购入日期统计。默认购入日期排序只为未知日期使用当地录入日排序。

## 7. 安全与认证设计

- **启动校验**：要求 `AUTH_USERNAME` 非空、`AUTH_PASSWORD` 长度为 8-72 字节且非弱占位符、`JWT_SECRET` >= 16 字节且非弱占位符；每次启动调用 `SyncAdmin`，若 `.env` 凭据变化则自动更新哈希、自增 `token_version` 并吊销旧 Refresh Token。
- **双 Token Cookie**：
  - `wearledger_access`：HS256 JWT，有效期 30 分钟，`HttpOnly`，`SameSite=Lax`，Path `/`
  - `wearledger_refresh`：32 字节随机令牌，SHA-256 存库，有效期 30 天，`HttpOnly`，`SameSite=Lax`，Path `/api/auth`，每次 `/api/auth/refresh` 轮换（Rotation）
- **CSRF 防护**：登录/刷新返回的 `csrfToken` 为基于 `JWT_SECRET` 对 `userID:tokenVersion` 计算的 HMAC-SHA256；除 GET/HEAD/OPTIONS 外，所有受保护请求必须携带匹配请求头 `X-CSRF-Token`。
- **同源与限流**：`/api/auth/login`、`/api/auth/refresh`、`/api/auth/logout` 校验 `Origin/Referer` 同源；登录端点实现按客户端 IP 的滑动窗口限流（5 分钟内最多 5 次失败）与 bcrypt 并发槽限制，且用户不存在时使用伪哈希避免计时枚举。
- **响应头**：`Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'`，搭配 `X-Content-Type-Options: nosniff`、`X-Frame-Options: DENY`、`Referrer-Policy: no-referrer`。

---

## 8. API 接口清单

AI 录入的认证接口包括 `GET/PUT /api/ai/settings`、`POST /api/ai/settings/test`、`GET/POST /api/ai/jobs`、`POST /api/ai/jobs/{id}/retry` 与 `DELETE /api/ai/jobs/{id}`。上传使用单张图片的 multipart `file` 字段并返回 `202`。列表返回待处理、处理中、失败及最近完成的任务，完成任务带已入库衣物。衣橱仅使用当前衣物页中的数据展示已入库衣物。删除接口仅接受调用者自己的失败任务，成功时返回 `204` 并清理原图和缩略图，其余任务返回 `409`。

- `GET /api/health`：公开健康检查（执行 PostgreSQL `SELECT 1` 与 uploads 目录可写探测）
- `POST /api/auth/login` / `POST /api/auth/refresh` / `POST /api/auth/logout` / `GET /api/auth/me`
- `GET /api/preferences` / `PUT /api/preferences`
- `GET /api/categories` / `POST /api/categories` / `PUT /api/categories/{id}` / `DELETE /api/categories/{id}`
- `GET /api/garments`：支持分页/全量筛选参数 `q`（名称/品牌/颜色/存放位置/备注）、`season`（可多值）、`category_id`、`status`、`sort`（`purchase_date_desc` / `purchase_date_asc` / `price_desc` / `price_asc` / `wear_desc` / `cpw_asc` / `updated_desc`）
- `POST /api/garments` / `GET /api/garments/{id}` / `PUT /api/garments/{id}` / `DELETE /api/garments/{id}`
- `PATCH /api/garments/batch-status`：批量更新状态（换季批量改 `stored` / `active`）
- `POST /api/garments/{id}/wear`：穿衣打卡 +1（可选 `{ worn_date, note }`）
- `DELETE /api/garments/{id}/wear/{logId}`：撤回单条穿着记录
- `POST /api/garments/{id}/image` / `DELETE /api/garments/{id}/image`
- `GET /api/uploads/{filename}`：受保护的图片静态服务
- `GET /api/stats/overview`：衣橱概览指标、春夏秋冬四季分布（件数/总价）、品类分布（件数/总价/均价）、年度及近 12 个月购衣支出趋势、最值回票价（CPW 最低）Top 10、穿着最多 Top 10、长期未穿闲置提醒列表
- `GET /api/export/csv` / `GET /api/export/json`：数据导出备份（CSV 带 UTF-8 BOM 方便 Excel 打开）

---

## 9. 前端页面与视觉设计规范

> 完整色彩 Token、字体层级、圆角/海拔、弹窗与响应式组件契约见仓库根目录 [`DESIGN.md`](../DESIGN.md)。

- **设计风格**：Warm Linen（暖亚麻底 `#f6f4ef`）& Charcoal Ink（炭墨字 `#1c1a17`）+ Terracotta Accent（赤陶点缀 `#9a4e31` / 深色 `#de9879`），克制融合 Lookbook 陈列感与 Pro 台账等宽精度（全站启用 `tabular-nums`），支持浅色 / 深色 / 跟随系统三态无缝切换。
- **响应式布局**：
  - 桌面端：左侧固定精简导航栏（`220px`）+ 右侧内容区（`max-w-360`）
  - 移动端：顶部精简标题栏 + 底部固定 Tab 导航栏 + 大弹窗自动转 Bottom Sheet
- **核心页面**：
  1. `/login`：简洁单用户登录页（密码显隐切换、错误反馈、深浅色同步）
  2. `/`（概览看板）：4 格 KPI 指标 + 四季分布（标签与柱状图）+ 品类分布环形图与明细 + 近 12 月/年度购衣走势 + 最值 CPW / 穿着排行与“长期未穿”提示
  3. `/wardrobe`（我的衣橱）：
     - 桌面端合卡双行筛选栏（搜索 / 视图切换 / 批量选择 + 季节胶囊 / 品类 / 状态 / 排序）；移动端收敛为“单行搜索 + 筛选抽屉（Filter Sheet）”，优先在首屏露出衣物
     - 画廊卡片：4:5（移动端）/ 3:4（桌面端）服饰图（无图时显示按 16 品类动态渲染且随 `color_hex` 实时着色的服饰预览图）、非在穿状态徽标、品类与季节、购入日期与价格、穿着次数、CPW、一键“今天穿过 +1”按钮
     - 新增/编辑表单 & 详情弹窗：采用去箱体化头部排版；支持图片交互块（支持拖拽、从相册选择或拍照上传）、“四季通用”快捷按钮、分类搜索选择器、颜色快捷面板及穿着记录时间线/撤回
  4. `/categories`（品类管理）：展示预置与自定义分类，按大类分组统计当前各品类件数与金额，支持新增/编辑/调整排序/删除空分类
  5. `/settings`（偏好与备份）：默认视图、空置天数阈值设置、JSON/CSV 全量导出备份、当前系统信息与版本说明
