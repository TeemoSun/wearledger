# AGENTS.md — WearLedger

个人衣物资产管理系统（**WearLedger**）：React 19 前端 + Go 1.26 (`Chi` + `jackc/pgx/v5`) 后端 + PostgreSQL 16 + 默认部署的 Python (`silueta.onnx`) 自动抠图 sidecar（GPU 优先自动回退 CPU）。

- 前端设计规范、Token 与 UI 契约见 [`DESIGN.md`](DESIGN.md)（前端改动前必读）
- 产品字段、Schema 与完整接口定义见 [`docs/DESIGN.md`](docs/DESIGN.md)
- 部署、反代、抠图与用户手册见 [`README.md`](README.md)

---

## 1. 架构与目录地图

### 运行时拓扑

```text
Browser ──(HTTPS/HTTP)──▶ [Reverse Proxy] ──▶ wearledger (Go 1.26, :8080)
                                                 ├── Static SPA (frontend/dist)
                                                 ├── /api/* (Chi + JWT/CSRF)
                                                 ├── pgx/v5 ──▶ PostgreSQL 16 (wearledger-db)
                                                 ├── Local FS ──▶ $DATA_DIR/uploads/
                                                 └── Worker (CUTOUT_URL) ──▶ cutout (:7000)
```

- 生产容器通过多阶段 `Dockerfile` 将 `frontend/dist` 与零 CGO Go 二进制打包在一起，由 Go `static.go` 直接托管静态资源并提供 SPA fallback（非 `/api`、非 `assets/` 且无扩展名路径回落至 `index.html`）。

### 代码模块职责

| 路径 | 职责与核心文件 |
| --- | --- |
| `backend/cmd/server/main.go` | CLI 入口、`serve()`、`-healthcheck` 探针、信号优雅停机、启动阶段 `database.Open` 与 `SyncAdmin`，有 `CUTOUT_URL` 时拉起后台抠图协程 |
| `backend/internal/config/` | `config.go` 环境变量加载与校验（凭证长度/弱口令黑名单、目录防重叠、`DATABASE_URL`/`PG*`、`TRUST_PROXY`/`TRUSTED_PROXIES`/`COOKIE_SECURE`/`CUTOUT_URL`） |
| `backend/internal/database/` | `database.go` 连接池（`MaxOpen=10`, `MaxIdle=2`, `ConnMaxLifetime=5m`, `lock_timeout=5s`, `statement_timeout=60s`）；`migrations.go` 事务 + 咨询锁幂等建表与 15 个内置分类种子；`auth.go`/`catalog.go`/`garments.go`/`wear.go`/`cutout.go`/`snapshot.go` 仓储层 |
| `backend/internal/service/` | `garments.go` 与 `stats.go` 核心业务指标计算（`net_cost`、`cpw`、`holding_days`、`daily_cost`、`days_since_last_worn` 与看板聚合，全部按 `TZ` 日历计算） |
| `backend/internal/media/` | `media.go` / `exif.go` / `webp.go`：基于文件魔数与真实解码校验图片格式（仅允许 JPEG/PNG/WebP/GIF），EXIF 方向校正，`golang.org/x/image` 生成 640px 缩略图、保存抠图结果及清理旧文件 |
| `backend/internal/cutout/` | `worker.go`：轮询租约待处理抠图任务（`ClaimCutout` / `FinishCutout`），通过 HTTP POST 流式发往 `CUTOUT_URL` 并回存透明展示图与透明缩略图 |
| `backend/internal/security/` | `tokens.go`（HS256 Access JWT + 随机 Refresh + HMAC CSRF）、`network.go`（`SameOrigin`、代理链尾解析 `X-Forwarded-*`、`ClientIP`）、`limiter.go`（按 IP 登录失败限流） |
| `backend/internal/api/` | `api.go` Chi 路由与统一响应/CSP 头；`auth.go`、`catalog.go`、`garments.go`、`uploads.go`、`export.go`、`static.go` |
| `backend/internal/testdb/` & `backend/tests/` | `testdb/postgres.go` 按测试用例动态创建独立 PostgreSQL Schema（`TEST_DATABASE_URL`），隔离并行集成测试；`tests/api_test.go`、`tests/cutout_test.go` |
| `frontend/src/api/` | `client.ts`（统一 fetch、自动加 `X-CSRF-Token`、`401` 并发锁内自动续期重试、`navigator.locks` 跨标签页防刷新冲突）；`garments.ts` |
| `frontend/src/stores/` | `useAuthStore.ts`（启动会先查 `/api/auth/me`，401 则静默走 `/api/auth/refresh`；遇到 `403` 等非 401 错误进 `phase='error'`）、`usePrefsStore.ts`（主题/偏好）、`useToastStore.ts` |
| `frontend/src/pages/` | `LoginPage.tsx`、`OverviewPage.tsx`、`WardrobePage.tsx`、`CategoriesPage.tsx`、`SettingsPage.tsx` |
| `frontend/src/components/` | `layout/`（`AppShell` / `PageHeading`）、`ui/`（Radix 无障碍原语封装）、`garments/`（画廊/台账收集视图、筛选抽屉、详情与表单弹窗、分类选择器、拍照/相册选择器 `ImagePicker`、16 品类染色预览 `GarmentSilhouette`）、`charts/`（Recharts 统计图） |
| `frontend/src/assets/garment-previews/` | 16 套去色透明 WebP 服饰预览底图，由 `GarmentSilhouette.tsx` 通过 SVG `feComponentTransfer` 实时按衣物 `color_hex` 着色 |
| `frontend/public/theme-init.js` | CSP 安全的独立脚本，在首屏渲染前读取 `localStorage['wearledger-theme']` 切换 `html.dark` 与 `<meta name="theme-color">` 防闪烁 |
| `cutout/` | AI 抠图服务（`silueta.onnx`），单镜像同时内置 ONNX Runtime 与 OpenVINO；`server.py` 暴露 `/health`（返回实际生效 mode 与 device）与 `POST /cutout`，`CUTOUT_MODE=auto`（默认，GPU 优先失败回退 CPU）/ `cpu` / `gpu`（强制，找不到核显启动失败） |
| `scripts/docker-entrypoint.sh` | 启动时探测 `/data/uploads` 可写性，若以 root 启动则修正属主并用 `su-exec appuser:appuser`（UID/GID 1000）降权运行 |

---

## 2. 开发模式与常用命令

### 模式 A：前后端分离热更新（日常功能开发）

1. **启动本地 PostgreSQL 16**（测试与开发建议建独立库 `wearledger` 与 `wearledger_test`）。
2. **启动 Go 后端**（监听 `:8080`）：

```bash
export DATABASE_URL="postgres://wearledger:wearledger@127.0.0.1:5432/wearledger?sslmode=disable"
export AUTH_USERNAME="admin"
export AUTH_PASSWORD="YourDevPassword123"
export JWT_SECRET="dev-only-jwt-secret-at-least-16-bytes"
export DATA_DIR="./data"
# 可选：联调本地抠图服务时加上 export CUTOUT_URL="http://127.0.0.1:7000/cutout"

cd backend
go run ./cmd/server
```

3. **启动 Vite 前端**（监听 `http://localhost:5173`，默认将 `/api` 代理至 `127.0.0.1:8080`，可通过 `VITE_API_TARGET` 指向局域网/远程实例）：

```bash
cd frontend
npm ci
npm run dev
```

### 模式 B：纯测试与静态校验

```bash
# 后端：TEST_DATABASE_URL 为必填环境变量，每个测试自动隔离 Schema
cd backend
go vet ./...
TEST_DATABASE_URL="postgres://wearledger:wearledger@127.0.0.1:5432/wearledger_test?sslmode=disable" go test -v -count=1 ./...
TEST_DATABASE_URL="postgres://wearledger:wearledger@127.0.0.1:5432/wearledger_test?sslmode=disable" go test -race -count=1 ./...
CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o wearledger ./cmd/server
./wearledger -healthcheck

# 前端：严格 TypeScript + Vite 构建，必须零报错
cd frontend
npm run build
```

### 模式 C：容器联调（自动抠图默认启用）

```bash
# 完整栈 db + wearledger + cutout（http://127.0.0.1:18090）
docker build -t wearledger:local .
docker build -t wearledger-cutout:local cutout
WEARLEDGER_IMAGE=wearledger:local WEARLEDGER_CUTOUT_IMAGE=wearledger-cutout:local docker compose up -d
# 无核显主机 cutout 自动回退 CPU（compose 日志可见 fallback 提示）；Intel 核显主机按 README 校准 CUTOUT_RENDER_GID
# 强制 CPU 推理：在 .env 设置 CUTOUT_MODE=cpu
```

### 前端视觉自检约定（禁用临时装 Playwright）

1. **禁止临时安装重型浏览器依赖**：严禁在仓库或 `/tmp` 中临时 `npm install playwright`、`playwright-core` 或 `puppeteer`，避免依赖安装、超时等待与脆弱选择器调试拖慢交付。
2. **使用本机 Chrome + Node 原生 CDP 轻量截图**：
   - 如本地无专用 E2E 套件，统一起 `vite`（可通过 `VITE_API_TARGET` 代理到已运行的后端），调用系统 Chrome（`google-chrome --headless=new --no-sandbox --no-proxy-server --remote-debugging-port=<port> --user-data-dir=/tmp/...`）+ Node 原生 `fetch` / `WebSocket` 直连 CDP，通过 `Emulation.setDeviceMetricsOverride`（桌面 `1280×900`、移动 `390×844`）与 `Page.captureScreenshot` 输出 PNG 后直接看图检查布局与对比度。
   - 若环境存在系统 `http_proxy`，启动本地 Chrome 与请求 `127.0.0.1` 时务必带 `--no-proxy-server` 或清空代理环境变量。
3. **避开脆弱的长链路点击与遮罩冲突**：
   - 校验浅/深色模式时，**不要在 `Dialog` 全屏遮罩打开期间去点底层页面的 `ThemeToggle`**；直接在评估脚本中切换 `document.documentElement.classList.toggle('dark', ...)` 或预先设置 `localStorage['wearledger-theme']` 后刷新页面。
   - 校验多状态/多组件变体时，优先使用临时预览页铺开一次截全图；操作弹窗内重名控件时必须先把作用域限定到目标 `[role="dialog"]`。
4. **验证后彻底清理**：截图确认后立即终止后台进程并删除临时预览文件、截图与 Chrome 临时 profile。

---

## 3. 关键工程约定与不变量（接手必读）

1. **仓库安全底线**：严禁提交 `.env`、`*.db`、`data/`、`uploads/`、`frontend/dist/`、`backend/wearledger` 或任何真实凭据。Docker 部署时若 `.env` 密码含 `$`，需提示用户用单引号包裹或写 `$$` 防止 Compose 展开吞字。
2. **纯 Go 零 CGO**：数据库驱动使用 `github.com/jackc/pgx/v5/stdlib`，图片处理使用标准库 + `golang.org/x/image`，任何改动不得引入 CGO 依赖，`CGO_ENABLED=0 go build` 必须通过。
3. **PostgreSQL 迁移与并发冲突**：
   - 表结构变更必须以幂等 `IF NOT EXISTS` / 迁移逻辑写入 `internal/database/migrations.go`，在事务与咨询锁（`migrationLockID`）内执行。
   - 衣物编辑采用乐观锁（`garments.version`），更新不匹配时返回 `409 Conflict`；分类删除仅在无关联衣物时允许。
   - 穿着记录（`wear_logs`）与 `garments.wear_count` / `last_worn_at` 必须保持原子一致性，`wear_count` 不得低于现存 `wear_logs` 条数。
4. **认证、CSRF 与反向代理边界**：
   - 凭据在启动时通过 `SyncAdmin` 校验并同步至 `users` 表；用户名、密码或 `JWT_SECRET` 变更会自增 `token_version` 并吊销历史刷新令牌。
   - 双 Token Cookie（`wearledger_access` 30 分钟、`wearledger_refresh` 30 天随 `/api/auth/refresh` 轮换）+ HMAC `X-CSRF-Token` + `/api/auth/*` 同源校验（`network.SameOrigin`）+ IP 限流 + `bcryptSlot`/`uploadSlot` 并发限制。
   - **反代逻辑注意**：`TRUST_PROXY=true` 且直连 peer IP 命中 `TRUSTED_PROXIES` 时，才会读取 `X-Forwarded-Proto` 与 `X-Forwarded-Host` 链尾值，并在 `SameOrigin` 中严格校对 **协议 + Hostname + 有效端口**。`COOKIE_SECURE` 支持 `false` / `true` / `auto`（反代推荐 `auto`）。
5. **图片上传与异步抠图机制**：
   - 上传仅允许 JPEG / PNG / WebP / GIF（严禁 SVG），10 MB 上限；真实存储使用随机文件名并由受 `requireAuth` 保护的 `/api/uploads/{filename}` 分发（`X-Content-Type-Options: nosniff`、`Content-Security-Policy: default-src 'none'`）。
   - `cutout` 队列使用 `cutout_status`（`'' | pending | ready | failed`）与租约时间戳 `cutout_claim_until`，任务回写通过上传版本号原子匹配，防止用户更换或删除原图后被旧抠图结果覆盖。`cutout/server.py` 单线程顺序推理并调用 `malloc_trim(0)` 控制堆内存水位；GPU 探测失败时 auto 模式必须回退 CPU 启动（仅显式 `CUTOUT_MODE=gpu` 才允许启动失败），compose 侧以 `privileged` + `group_add` 直通核显、内网隔离 network 通信。
6. **CSP 与前端规范**：
   - 后端统一返回严格 CSP（`script-src 'self'`），**禁止**在 `frontend/index.html` 写入内联 `<script>`；允许 `img-src 'self' data: blob:` 以支持本地预览。
   - 全站界面使用简体中文，色彩/排版/圆角/弹层层级/响应式细节严格遵循 [`DESIGN.md`](DESIGN.md)；维护好 `index.css` 浅色/深色/系统三态变量（由 `theme-init.js` 零闪烁初始化）；画廊/表格双视图与桌面端/移动端交互一致。
   - `GarmentSilhouette.tsx` 中每个 `<svg>` `<filter>` 必须通过 React `useId()` 隔离 ID，防止多卡片同屏渲染时滤镜 ID 冲突。
   - 涉及表单编辑路由守卫时保持与 `useUnsavedChanges.ts` 和会话失效重认证 `ReauthDialog` 的协同（避免切走/失效时丢失表单状态）。
7. **时区一致性**：所有“今日”、穿衣打卡默认日期、持有天数、CPW 及月度/年度统计一律以 `TZ`（默认 `Asia/Shanghai`）本地日历计算，禁止混用 UTC。

---

## 4. 变更验收清单

提交代码前确保满足：
1. 涉及后端改动：`cd backend && CGO_ENABLED=0 go vet ./... && TEST_DATABASE_URL=... go test -race -count=1 ./...` 全部通过。
2. 涉及前端改动：`cd frontend && npm run build`（`tsc -b` + Vite）零报错，并按上方「前端视觉自检约定」在真实桌面/移动端尺寸（含浅色/深色主题）确认无布局错位、遮罩冲突或类型警告。
3. 涉及路由、字段、环境变量或容器入口变更：同步更新 [`README.md`](README.md)、[`.env.example`](.env.example) 与 [`docs/DESIGN.md`](docs/DESIGN.md)，确认与 [`.github/workflows/docker-publish.yml`](.github/workflows/docker-publish.yml) 的 CI 流程兼容。
