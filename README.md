# WearLedger

个人衣物资产管理系统（Personal Clothing Asset Management System）。

用于记录与管理个人衣橱中的服饰资产：明确有什么衣服、什么时候买的、适用春/夏/秋/冬哪个季节及细分类别（含卫衣、秋衣/保暖内衣、冲锋衣、羽绒服等），并结合衣物照片、穿着频次、单次穿着成本（CPW）与多维统计看板掌握衣橱资产结构与利用率。

## 核心特性

- **衣橱资产管理**：记录购入日期、购入价格、适穿季节（春/夏/秋/冬多选与四季通用）、细分类别、状态（在穿 / 换季收纳 / 闲置 / 已售出含回血价 / 已送人 / 已淘汰）、颜色色卡、品牌、尺码、材质、存放位置、购买渠道、护理说明与备注。
- **图片上传与纯 Go 缩略图**：支持 JPEG / PNG / WebP / GIF 上传与自动缩略图生成（无图时显示按分组定制的衣物轮廓），受认证保护访问。
- **穿着打卡与 CPW**：列表一键“今天穿过 +1”，详情支持自定义日期与备注打卡、查看时间线与撤回；自动按 `TZ`（默认 `Asia/Shanghai`）计算净投入、单次穿着成本（CPW）、持有天数与日均成本。
- **多维统计看板**：概览 KPI、近 12 个月 / 年度购衣支出趋势、四季分布、品类分布、最低 CPW / 最高穿着次数排行及闲置未穿提醒。
- **现代双视图与主题**：React 19 + Tailwind CSS v4 界面，支持画廊卡片与台账表格双视图、浅色 / 深色 / 跟随系统主题切换，桌面端与移动端响应式适配。
- **PostgreSQL + 轻量后端**：Go 1.23+ (`CGO_ENABLED=0` + `jackc/pgx/v5`) 静态二进制集成前端构建产物，配套 PostgreSQL 16 数据库与本地上传目录持久化（`./data/pgdata` 与 `./data/uploads`）。
- **认证与安全**：单管理员账号密码（由 `.env` 配置并同步）、HttpOnly 双 Token Cookie 轮换、HMAC `X-CSRF-Token`、Auth 同源校验、IP 登录限流与严格 CSP。

## 快速开始（Docker Compose）

1. 复制环境变量模板：

```bash
cp .env.example .env
```

2. 编辑 `.env`，配置数据库密码 `POSTGRES_PASSWORD`、管理员密码 `AUTH_PASSWORD` 与随机 `JWT_SECRET`（建议用以下方式生成）：

```bash
openssl rand -hex 32
```

3. 启动数据库与服务端：

```bash
docker compose up -d
```

服务默认监听 `http://127.0.0.1:18090`（可在 `.env` 中通过 `HOST_BIND` / `HOST_PORT` 调整）。

如需从源码本地构建镜像：

```bash
docker compose up -d --build
```

## GitHub Actions 自动构建

仓库内置 [`.github/workflows/docker-publish.yml`](.github/workflows/docker-publish.yml)：

- 推送到 `main`、`v*.*.*` 标签或手动触发时，自动启动 PostgreSQL 16 服务执行 Go `go vet` / `go test` 与前端 `npm run build` 检查。
- 检查通过后使用 Docker Buildx 构建 `linux/amd64` 与 `linux/arm64` 多架构镜像并推送至 `ghcr.io/teemosun/wearledger`。

## 本地开发

```bash
# 1. 启动 PostgreSQL 并设置 TEST_DATABASE_URL / DATABASE_URL
cd backend
go test -v -count=1 ./...
go run ./cmd/server

# 2. 启动前端开发服务器（另开终端，/api 自动代理到 127.0.0.1:8080）
cd frontend
npm ci
npm run dev
```

更多架构细节与接口说明见 [`docs/DESIGN.md`](docs/DESIGN.md)。
