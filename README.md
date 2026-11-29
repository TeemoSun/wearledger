# WearLedger

个人衣物资产管理系统（Personal Clothing Asset Management System）。

用于记录与管理个人衣橱中的服饰资产：明确有什么衣服、什么时候买的、适用春/夏/秋/冬哪个季节及细分类别（含卫衣、秋衣/保暖内衣、冲锋衣、羽绒服等），并结合衣物照片、穿着频次、单次穿着成本（CPW）与多维统计看板掌握衣橱资产结构与利用率。

## 核心特性

- **衣橱资产管理**：记录购入日期、购入价格、适穿季节（春/夏/秋/冬多选与四季通用）、细分类别、状态（在穿 / 换季收纳 / 闲置 / 已售出含回血价 / 已送人 / 已淘汰）、颜色色卡、品牌、尺码、材质、存放位置、购买渠道、护理说明与备注；内置乐观并发版本控制，防止多标签页覆盖编辑。
- **图片上传与纯 Go 缩略图**：支持 JPEG / PNG / WebP / GIF 上传与 EXIF 方向自适应缩略图生成（无图时显示随品类与颜色更新的女装占位图），受认证保护访问。
- **穿着打卡与 CPW**：列表一键“今天穿过 +1”，详情支持自定义日期与备注打卡、查看时间线与撤回；自动按 `TZ`（默认 `Asia/Shanghai`）计算净投入、单次穿着成本（CPW）、持有天数与日均成本。
- **多维统计看板**：概览 KPI、近 12 个月 / 年度购衣支出趋势、四季分布、品类分布、最低 CPW / 最高穿着次数排行及闲置未穿提醒。
- **现代双视图与主题**：React 19 + Tailwind CSS v4 界面，支持画廊卡片与台账表格双视图、浅色 / 深色 / 跟随系统主题切换，桌面端与移动端响应式适配。
- **PostgreSQL + 轻量后端**：Go 1.26 (`CGO_ENABLED=0` + `jackc/pgx/v5`) 静态二进制集成前端构建产物，配套 PostgreSQL 16 数据库与本地上传目录持久化（`./data/pgdata` 与 `./data/uploads`）。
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

> 说明：Compose 通过 `PGHOST`、`PGUSER`、`PGPASSWORD`、`PGDATABASE` 结构化传递连接参数，密码中包含 `%`、`@` 等特殊字符也可正常使用；如需改接外部 PostgreSQL，建议启用 TLS 后直接设置 `DATABASE_URL`。

3. 拉取镜像并启动数据库与服务端：

```bash
docker compose up -d
```

服务默认监听 `http://127.0.0.1:18090`（可在 `.env` 中通过 `HOST_BIND` / `HOST_PORT` 调整）。

如需从源码本地构建镜像：

```bash
docker compose up -d --build
```

## 自动抠图（可选，x86-64）

启用后，新上传的衣物图片会在后台用 U²-NetP 抠图。原图始终可以在衣物详情里查看。画廊使用透明缩略图，失败时会保留原来的显示并在详情里提供重试。已有照片可以重新上传来触发抠图。

### CPU

使用发布版时，确保当前目录有同一版本的 Compose 文件，然后运行。

```bash
docker compose -f compose.yaml -f compose.cutout.yaml pull wearledger cutout
docker compose -f compose.yaml -f compose.cutout.yaml up -d --no-build
```

CPU 模式使用 ONNX Runtime 的低内存配置，独立进程同时处理一张图片。开发时可运行 `docker build -t wearledger-cutout:local cutout`，再设置 `WEARLEDGER_CUTOUT_IMAGE=wearledger-cutout:local`。

### Intel 核显

在 部署主机 上确认实际 Intel 渲染设备路径。有多个渲染设备时，可以先用 `ls -l /dev/dri/by-path` 核对关联的 PCI 设备，再修改下面的路径。GPU 支持取决于 部署主机 内核和镜像里的 Intel OpenCL 驱动。

```bash
export CUTOUT_RENDER_DEVICE=/dev/dri/renderD128
export CUTOUT_RENDER_GID="$(stat -c '%g' "$CUTOUT_RENDER_DEVICE")"
docker compose -f compose.yaml -f compose.cutout.yaml -f compose.cutout.gpu.yaml pull wearledger cutout
docker compose -f compose.yaml -f compose.cutout.yaml -f compose.cutout.gpu.yaml up -d --no-build
docker compose -f compose.yaml -f compose.cutout.yaml logs --tail=50 cutout
```

日志应出现 `cutout service ready: OpenVINO GPU` 和 Intel 设备名称。GPU 初始化失败时查看该容器的日志。测试时用同一批照片分别跑 CPU 和 GPU，记录日志里的 `elapsed_ms`、部署主机 报告的内存和功耗。耗时包含抠图服务读取输入、推理、PNG 编码和响应写入。要切回 CPU，用 CPU 小节的命令重建抠图容器。

抠图镜像和主应用可以通过 `WEARLEDGER_CUTOUT_IMAGE` 和 `WEARLEDGER_IMAGE` 指定同一版本的镜像标签。抠图镜像内置按校验和固定的 [U²-NetP ONNX 权重](https://github.com/danielgatis/rembg/releases/tag/v0.0.0) 和 [模型许可证](cutout/U2NET-LICENSE.txt)。

## 备份与恢复

设置页中的 CSV 与 JSON 导出仅用于数据清单与文本记录导出（**不包含已上传的衣物图片文件**）。完整可恢复备份需同时保留 PostgreSQL 数据与上传图片目录：

```bash
# 1. 导出数据库逻辑备份
docker compose exec -T db pg_dump -U "${POSTGRES_USER:-wearledger}" -Fc "${POSTGRES_DB:-wearledger}" > wearledger.dump

# 2. 备份图片目录
tar -czf wearledger-uploads.tar.gz -C data uploads
```

恢复时先启动数据库服务、使用 `pg_restore` 还原 `wearledger.dump` 并解压 `uploads` 至 `./data/uploads`，再按当前 `.env` 凭据启动 `wearledger` 容器。

## GitHub Actions 自动构建

仓库内置 [`.github/workflows/docker-publish.yml`](.github/workflows/docker-publish.yml)：

- 推送到 `main`、`v*.*.*` 标签或手动触发时，自动启动 PostgreSQL 16 服务执行 Go `go vet` / `go test`（含 `-race`）、前端 `npm run build` 及容器冒烟检查（覆盖默认入口与 `--user 1000:1000` 非 root 启动）。
- 检查通过后使用 Docker Buildx 构建 `linux/amd64` 与 `linux/arm64` 多架构镜像并推送至 `ghcr.io/teemosun/wearledger`，同时以 `cutout-` 标签前缀发布独立的 `linux/amd64` 抠图镜像。

## 本地开发

```bash
# 1. 准备 PostgreSQL 16 并设置必需环境变量（以下端口按本地实例调整）
export DATABASE_URL="postgres://wearledger:your_db_pass@127.0.0.1:5432/wearledger?sslmode=disable"
export AUTH_USERNAME="admin"
export AUTH_PASSWORD="YourStrongPassword123"
export JWT_SECRET="$(openssl rand -hex 32)"
export DATA_DIR="./data"
export STATIC_DIR="../frontend/dist"

cd backend
TEST_DATABASE_URL="$DATABASE_URL" go test -v -count=1 ./...
go run ./cmd/server

# 2. 启动前端开发服务器（Node 20+，/api 默认代理到 127.0.0.1:8080，可通过 VITE_API_TARGET 覆盖）
cd frontend
npm ci
npm run dev
```

更多架构细节与接口说明见 [`docs/DESIGN.md`](docs/DESIGN.md)。
