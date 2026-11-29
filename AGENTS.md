# AGENTS.md — WearLedger

个人衣物资产管理系统（WearLedger）：React 19 前端 + Go 1.23+ (Chi + `jackc/pgx/v5`) 后端 + PostgreSQL 16，Docker Compose 部署。
完整架构与字段口径见 [`docs/DESIGN.md`](docs/DESIGN.md)。

## 常用命令

```bash
# 后端（Go >= 1.23，CGO_ENABLED=0 纯静态）
cd backend
go vet ./...
TEST_DATABASE_URL="postgres://wearledger:wearledger@127.0.0.1:5432/wearledger_test?sslmode=disable" go test -v -count=1 ./...
CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o wearledger ./cmd/server
./wearledger -healthcheck

# 前端（Node 20+）
cd frontend
npm ci
npm run dev       # http://localhost:5173，/api 代理到 127.0.0.1:8080
npm run build     # tsc -b && vite build（严格模式，必须零错误）

# Docker 构建与运行
docker build -t wearledger:local .
docker compose up -d --build
```

## 关键工程约定

1. **公开仓库安全底线**：严禁提交 `.env`、`*.db`、`data/`、`uploads/`、`frontend/dist/`、`backend/wearledger` 或任何真实密码与密钥。
2. **纯 Go 零 CGO**：PostgreSQL 驱动使用 `github.com/jackc/pgx/v5/stdlib`（纯 Go，零 CGO），图片缩略图处理使用标准库 + `golang.org/x/image`，确保 `CGO_ENABLED=0` 静态编译通过。
3. **PostgreSQL 连接与迁移**：通过 `DATABASE_URL` 连接 PostgreSQL 16+，配置合理连接池（`SetMaxOpenConns(25)` / `SetMaxIdleConns(5)` / `SetConnMaxLifetime`）；表结构与预置种子分类在 `internal/database/migrations.go` 中通过事务与咨询锁幂等维护。
4. **认证与安全**：
   - `AUTH_USERNAME`、`AUTH_PASSWORD`（8-72 字节，禁止弱占位符）、`JWT_SECRET`（>=16 字节，禁止弱占位符）必须在启动时校验并同步到 `users` 表；凭据或 `JWT_SECRET` 指纹变更时自增 `token_version` 并吊销历史刷新令牌。
   - 双 Token HttpOnly Cookie + HMAC `X-CSRF-Token` + Auth 路由 `Origin` 同源校验 + IP 登录限流。
   - 上传图片仅允许 JPEG / PNG / WebP / GIF（禁止 SVG），随机文件名存储于 `$DATA_DIR/uploads/`，且通过受 `requireAuth` 保护的 `/api/uploads/{filename}` 提供服务。
   - 保持严格 CSP（`script-src 'self'`，禁止在 `index.html` 写入内联 `<script>`；允许 `img-src 'self' data: blob:` 以支持本地预览与加密加载）。
5. **时区一致性**：所有“今天”、穿衣打卡默认日期、持有天数、CPW 与月/年统计均基于 `TZ`（默认 `Asia/Shanghai`）本地日历。
6. **UI 语言与规范**：全站界面使用简体中文，支持浅色/深色/跟随系统主题切换，支持画廊卡片与表格双视图，响应桌面与移动端屏幕。
