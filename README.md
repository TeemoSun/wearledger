# WearLedger

个人衣物资产管理系统（**Personal Clothing Asset Management System**）。

用于管理与追踪个人衣橱中的所有服饰资产：明确有什么衣服、什么时候购入、适穿春/夏/秋/冬哪个季节及 15 种细分类别（含卫衣、秋衣/保暖内衣、冲锋衣、羽绒服等），并结合照片管理（内置 AI 涂抹抠图）、穿着频次、单次穿着成本（CPW）与多维统计看板全面掌握衣橱利用率。

---

## 核心特性

- **衣橱资产台账**：记录购入日期、购入金额、适穿季节（春/夏/秋/冬多选与“四季通用”）、细分类别、穿着状态（在穿 / 换季收纳 / 闲置 / 已售出含回血价 / 已送人 / 已淘汰）、颜色色卡、品牌、尺码、材质、存放位置、购买渠道与护理说明；基于乐观锁（`version`）防止多标签页编辑互相覆盖。
- **照片上传、纯 Go 缩略图与智能占位图**：支持拖拽、相册选择或移动端直接拍照上传 JPEG / PNG / WebP / GIF（禁止 SVG），自动依据 EXIF 校正方向并生成 640px 缩略图；无照片时按 16 种细分品类与衣物色值实时着色展示服饰预览图。
- **内置 AI 涂抹抠图（x86-64，默认部署）**：在衣物详情中标记保留与去除的区域，EdgeSAM ONNX 根据笔画生成预览。保存后，衣橱展示透明抠图，详情仍可查看原图。无 Intel 核显时自动使用 CPU。
- **穿着打卡与 CPW 计算**：画廊与台账列表支持一键“今天穿过 +1”，详情抽屉支持补录日期/备注及查看时间线与撤回；严格基于 `TZ`（默认 `Asia/Shanghai`）计算净投入、单次穿着成本（CPW）、持有天数与日均成本。
- **多维统计看板**：汇总总件数、在穿件数、累计净投入、综合 CPW、四季与品类分布、近 12 个月 / 年度购衣支出趋势、最值 CPW / 最高穿着排行及长期闲置提醒。
- **安全与认证设计**：单管理员账号密码同步、双 Token HttpOnly Cookie（`wearledger_access` + 轮换制 `wearledger_refresh`）、HMAC `X-CSRF-Token`、Auth 路由 `Origin` 同源校验、按 IP 登录限流与严格 CSP；支持浅色 / 深色 / 跟随系统主题与画廊/表格双视图。

---

## 架构概览与仓库结构

```text
Browser ──▶ [反向代理 Lucky/Nginx (可选)] ──▶ wearledger 容器 (Go 1.26 + React 19, :8080)
                                                 ├── 静态 SPA 托管 + /api/* 路由
                                                 ├── PostgreSQL 16 (wearledger-db)
                                                 ├── 本地挂载存储 (./data/uploads)
                                                 └── 涂抹抠图 ──▶ cutout 容器 (EdgeSAM, :7000, 默认部署)
```

- **单容器交付**：多阶段 [Dockerfile](Dockerfile) 将 `frontend/dist` 与零 CGO 的 Go 二进制（`jackc/pgx/v5` + `golang.org/x/image`）打包为极简 Alpine 运行镜像，[scripts/docker-entrypoint.sh](scripts/docker-entrypoint.sh) 自动校验上传目录权限并以非 root（UID `1000`）运行。
- **文档分工**：
  - [`DESIGN.md`](DESIGN.md)：前端设计系统与 UI 视觉规范（色板 Token、排版、响应式布局、组件与动效约束）。
  - [`docs/DESIGN.md`](docs/DESIGN.md)：数据库 Schema、15 种预置分类、成本口径与 API 接口定义。
  - [`AGENTS.md`](AGENTS.md)：面向协作开发者与 AI Agent 的代码模块地图、开发测试工作流与工程不变量。

```text
wearledger/
├── backend/                # Go 1.26 后端（cmd/server、config、database、service、media、cutout、security、api、tests）
├── frontend/               # React 19 + TypeScript + Tailwind CSS v4 前端 SPA 与预览图资源
├── cutout/                 # Python 涂抹抠图 sidecar 服务（GPU 优先，自动回退 CPU）
├── docs/DESIGN.md          # 产品设计与接口规格文档
├── scripts/                # 容器启动入口与权限脚本
├── compose.yaml            # 核心部署编排（db + wearledger + cutout）
├── .env.example            # 环境变量模板
├── Dockerfile              # 主应用多阶段构建文件
├── DESIGN.md               # 前端设计规范与视觉 Token 契约
├── AGENTS.md               # Agent / 开发者工程指南
└── README.md
```

---

## 快速开始（Docker Compose）

适合在服务器或 NAS 上直接拉取镜像运行，无需本地源码编译（管理 Docker 如需 root 权限请在命令前加 `sudo`）：

1. 准备目录、Compose 编排与环境变量模板：

```bash
cp .env.example .env
mkdir -p data/pgdata data/uploads
```

> [!TIP]
> 如果你仅打算在 NAS 某目录纯镜像运行而不克隆整个仓库，至少保留 [compose.yaml](compose.yaml)（去掉其中的 `build:` 段或直接拉取镜像）与 `.env`，并保证 `./data/pgdata` 与 `./data/uploads` 位于 NAS 本地磁盘，不要挂载至 SMB/NFS 网络共享目录（避免 PostgreSQL 文件锁异常）。

2. 编辑 `.env`，填写数据库密码 `POSTGRES_PASSWORD`、登录凭据 `AUTH_USERNAME` / `AUTH_PASSWORD`（**8~72 字节强密码**，禁止 `admin`、`123456`、`changeme` 等常见弱占位符）与随机 `JWT_SECRET`（建议至少 16 字节，可用 `openssl rand -hex 32` 生成）：

```env
# 仅本机访问用 127.0.0.1；若需局域网 / NAS IP 直接访问改为 0.0.0.0
HOST_BIND=0.0.0.0
HOST_PORT=18090

POSTGRES_USER=wearledger
POSTGRES_PASSWORD=请替换为随机强密码
POSTGRES_DB=wearledger

TZ=Asia/Shanghai

AUTH_USERNAME=admin
AUTH_PASSWORD=请替换为8到72位强密码
JWT_SECRET=请替换为至少16位随机密钥

# 反代 / Cookie 配置见下一节说明
TRUST_PROXY=false
COOKIE_SECURE=false
```

> [!IMPORTANT]
> **Compose `.env` 转义提示**：若密码中包含 `$` 符号，Docker Compose 会将其解析为变量插值导致密码被截断；请使用单引号包裹（如 `AUTH_PASSWORD='My$Pass'`）或写成 `$$`，或改用字母数字及其他符号。
> 请**直接修改 `.env`**，不要去改动 `compose.yaml` 中的 `${VAR:-default}` 占位符语法。

3. 拉取镜像并启动服务：

```bash
docker compose pull
docker compose up -d
docker compose ps
```

看到 `wearledger-db` 与 `wearledger` 状态均变为 `healthy` 后，浏览器访问 `http://你的IP:18090` 即可使用。若需从本地源码构建镜像，执行 `docker compose up -d --build`。

---

## 反向代理与 HTTPS 配置（NAS / Lucky / Nginx / Caddy）

WearLedger 在登录、刷新会话和退出接口上启用了严格的 `Origin` 同源校验，会比对请求来源的 **协议 + 域名 + 端口**。

如果你通过 **Lucky、Nginx、Caddy、Tailscale Serve 或 FRP** 以 `https://你的域名` 或自定义外网端口（如 `https://wear.example.com:8443`）访问，请在 `.env` 中开启代理信任：

```env
TRUST_PROXY=true
# auto：HTTPS 请求下发 Secure Cookie，同时允许局域网 HTTP 正常登录
COOKIE_SECURE=auto
TRUSTED_PROXIES=127.0.0.1/32,::1/128,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,100.64.0.0/10
```

修改后执行重建使环境变量生效：

```bash
docker compose up -d --force-recreate
```

若启用后仍提示 **「加载失败：请求来源与本站不一致」**，请在反代规则（例如 Lucky Web 子规则 -> 自定义请求头）中核对：
- **必须透传 `X-Forwarded-Proto: https`**；
- **必须保留带外网端口号的 `Host` / `X-Forwarded-Host`**（例如外网带 `:8443` 时，不可只传不带端口的域名或内部地址 `127.0.0.1:18090`）；
- 反代与容器通信的来源 IP（Docker 网桥、宿主机或 Tailscale 网段 `100.64.0.0/10`）需包含在 `TRUSTED_PROXIES` 中。

> 若仅在局域网使用 `http://NAS-IP:18090` 直连，保持 `COOKIE_SECURE=false` 或 `auto` 即可；切勿在纯 HTTP 下将 `COOKIE_SECURE` 设为 `true`，否则浏览器会拒绝发送 Cookie。

---

## 涂抹抠图（默认启用，x86-64）

`docker compose up -d` 同时启动内网抠图服务。上传照片后，在衣物详情中选择「涂抹抠图」，用「保留」在衣物内部涂一笔。松手后查看预览，必要时用「去除」标记多选的区域。可以撤销或清空笔画，选「保存抠图」后画廊才会使用透明图。桌面可并排查看原图和预览，手机可切换「编辑」和「预览」。已有抠图也可以从原图重新编辑。

抠图容器默认 **GPU 优先、自动回退 CPU**：有 Intel 核显的主机自动启用 OpenVINO GPU 推理，纯 CPU 服务器探测不到核显时自动落回 ONNX Runtime CPU（低内存配置，独立进程串行处理每张图片），两种主机都用同一条 `docker compose up -d`，无需选择镜像或编排文件。

### Intel 核显校准

GPU 透传依赖 `privileged` 直通宿主机设备，并默认补充 `video`(44) 与渲染组（默认 `109`）权限，Debian/Ubuntu 系主机通常开箱即用。若 `docker compose logs cutout` 中提示无 GPU 或权限不足，按下面校准渲染组 ID 后重建：

```bash
ls -l /dev/dri                    # 确认渲染节点路径（多显卡时用 /dev/dri/by-path 核对）
export CUTOUT_RENDER_GID="$(stat -c '%g' /dev/dri/renderD128)"
docker compose up -d --force-recreate cutout
docker compose logs --tail=50 cutout
```

服务启动日志中的 `model=edgesam` 表示已配置 EdgeSAM。生成首次预览后，可在加载日志或以下健康检查中核对实际推理设备。

```bash
docker compose exec cutout python -c "from urllib.request import urlopen; print(urlopen('http://127.0.0.1:7000/health', timeout=3).read().decode())"
```

介意 `privileged` 的环境，可删除 compose 中 `cutout` 服务的 `privileged: true`，改用其下方注释的 `devices` 精确映射（需保证渲染设备存在并配置 `CUTOUT_RENDER_GID`）。

### 模式与镜像覆盖

- `CUTOUT_MODE=auto|cpu|gpu`（默认 `auto`）：`gpu` 模式在探测不到核显时会直接启动失败，`cpu` 模式完全跳过 GPU 探测。
- `CUTOUT_IDLE_UNLOAD=600`（默认 600 秒）。抠图服务闲置指定秒数后清除最近一张图片的编码并卸载模型，下次抠图时重新加载。设为 `0` 则模型常驻。
- `CUTOUT_MASK_FEATHER=1.5`（0～20）控制遮罩边缘羽化，以 1600 px 长边为基准。设为 `0` 关闭羽化。
- 可通过 `WEARLEDGER_CUTOUT_IMAGE` 和 `WEARLEDGER_IMAGE` 分别指定抠图服务与主应用的镜像标签。升级到 EdgeSAM 时请一起更新两个镜像。
- 在源码目录运行 `docker build -t wearledger-cutout:local cutout` 可构建抠图镜像，再通过 `WEARLEDGER_CUTOUT_IMAGE=wearledger-cutout:local` 启动 Compose。
- 镜像构建时会下载固定版本的 EdgeSAM 3× ONNX 编码器和解码器并校验 SHA-256。上游 S-Lab 许可证允许非商业使用和分发。[EdgeSAM 项目](https://github.com/chongzhou96/EdgeSAM) · [许可证](cutout/EDGESAM-LICENSE.txt)

---

## AI 自动录入

在「设置 → AI 录入模型」填写 OpenAI 兼容的 HTTPS 基础地址、支持图片输入的模型名和 API Key，可先测试连接再保存。默认推理强度为中等（GLM-5.3-Flash 的 `high`），每次请求输出预算为 16,384 tokens，包含推理 token。录入时只把去除元数据的工作图和抠图验收图发给模型服务。原图和透明图保存在本机。

衣橱顶部的「AI 添加衣物」支持拍照和相册。上传成功后马上出现不可打开的「自动处理中」卡片，可离开页面。后台逐张识别名称、品类、颜色等，由本地 EdgeSAM 抠图，再用原图、保留像素和去除像素做视觉验收。有明确问题时允许一次自动修正和再次验收。失败后可点击卡片上的「重试」重新排队，或点击「移除」删除任务、原图和缩略图。成功录入的衣物按当前筛选和分页展示。购入日期和金额留空，在衣物详情中可补充。

后台录入和手动涂抹共用本地抠图服务。后台正在生成抠图时，手动预览或保存会提示稍后重试。模型请求的输出被截断时自动降低推理强度，服务不接受最高档时先降为中等档。结构不符合要求时调整温度并加强 JSON 提示。限流、超时和服务端错误会有限退避重试，仍失败时可在衣橱里重试整个任务。系统升级时请同时更新 WearLedger 主镜像与 `cutout` 镜像。主服务需要访问设置页填写的视觉 API，`cutout` 继续使用内部网络。

## 常用环境变量速查

| 变量名 | 默认值 / 示例 | 说明 |
| --- | --- | --- |
| `HOST_BIND` / `HOST_PORT` | `127.0.0.1` / `18090` | Compose 宿主机监听地址与端口（NAS 直连建议设 `0.0.0.0`） |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | `wearledger` / **必填** / `wearledger` | Compose 拉起的 PostgreSQL 16 连接凭据 |
| `DATABASE_URL` | `""` | 若设置则会覆盖 `PGHOST`/`PGPORT`/`PGUSER`/`PGPASSWORD`/`PGDATABASE`/`PGSSLMODE`，适合外接托管数据库并启用 TLS |
| `AUTH_USERNAME` / `AUTH_PASSWORD` | `admin` / **必填（8~72 字节）** | 管理员登录账号与密码，每次容器启动同步写入数据库并使旧刷新令牌失效 |
| `JWT_SECRET` | **必填（>=16 字节）** | JWT 与 CSRF HMAC 签名密钥，变更时会使所有旧会话失效 |
| `TZ` | `Asia/Shanghai` | 本地日历时区，决定今日打卡日期、持有天数与月/年统计边界 |
| `TRUST_PROXY` | `false` | 是否信任反代头 `X-Forwarded-*`（开启反代时设为 `true`） |
| `TRUSTED_PROXIES` | 内网与本地回环 CIDR | 仅当直连来源 IP 命中该白名单时才解析代理请求头 |
| `COOKIE_SECURE` | `false` | Cookie `Secure` 属性策略：`false` / `true` / `auto` |
| `CUTOUT_MODE` | `auto` | 抠图推理模式：`auto`（GPU 优先、自动回退 CPU）/ `cpu` / `gpu`（找不到核显时启动失败） |
| `CUTOUT_IDLE_UNLOAD` | `600` | 抠图服务闲置卸载秒数：闲置后卸载模型释放内存，`0` 表示常驻不卸载 |
| `CUTOUT_MASK_FEATHER` | `1.5` | 遮罩羽化半径，以 1600 px 长边为基准 |
| `CUTOUT_RENDER_GID` | `109` | Intel 渲染节点属组 ID（用 `stat -c '%g' /dev/dri/renderD128` 获取），GPU 权限异常时校准 |
| `CUTOUT_URL` | `http://cutout:7000/cutout` | Compose 内已固定注入主应用；本地裸跑后端时留空即禁用涂抹抠图 |
| `AI_ENCRYPTION_KEY` | 留空 | 可选的模型密钥加密种子，至少 32 字节；留空由 `JWT_SECRET` 派生。轮换所用种子后需重新保存视觉模型密钥 |
| `DATA_DIR` / `UPLOADS_DIR` / `STATIC_DIR` | `./data` / `$DATA_DIR/uploads` / `../frontend/dist` | 本地裸跑后端时的数据、图片上传目录与静态前端目录（Compose 内已固定） |

---

## 备份、恢复与版本更新

### 备份与恢复

设置页中的 CSV 与 JSON 导出仅用于账单清单与记录分析（**不包含已上传的衣物原图与抠图文件**）。完整可恢复备份需同时保留 PostgreSQL 数据与上传目录：

```bash
# 1. 导出数据库逻辑备份
docker compose exec -T db pg_dump -U "${POSTGRES_USER:-wearledger}" -Fc "${POSTGRES_DB:-wearledger}" > wearledger.dump

# 2. 打包上传图片与衍生缩略图
tar -czf wearledger-uploads.tar.gz -C data uploads
```

恢复时先启动空数据库并执行 `pg_restore` 还原 `wearledger.dump`，再解压 `uploads` 至 `./data/uploads`，最后按 `.env` 启动 `wearledger`。

### 版本更新

```bash
docker compose pull && docker compose up -d
# 主应用与抠图容器会一并更新；数据库数据保留在 ./data/pgdata，不受影响
```

---

## 本地开发与测试

推荐在开发机采用“本地 PostgreSQL 16 + Go 后端热启动 + Vite 前端热更新”模式：

```bash
# 1. 启动后端（默认监听 :8080，若不想托管编译产物可将 STATIC_DIR 置空）
export DATABASE_URL="postgres://wearledger:wearledger@127.0.0.1:5432/wearledger?sslmode=disable"
export AUTH_USERNAME="admin"
export AUTH_PASSWORD="YourDevPassword123"
export JWT_SECRET="dev-only-jwt-secret-at-least-16-bytes"
export DATA_DIR="./data"
export STATIC_DIR="../frontend/dist"

cd backend
go run ./cmd/server
```

```bash
# 2. 启动前端开发服务器（Node 20+，监听 http://localhost:5173，/api 代理到 127.0.0.1:8080）
# 如需让前端直接调试远端或另一端口后端，可设置：export VITE_API_TARGET="http://127.0.0.1:18090"
cd frontend
npm ci
npm run dev
```

```bash
# 3. 提交前检验（后端按用例自动在 TEST_DATABASE_URL 下隔离建 Schema）
cd backend
CGO_ENABLED=0 go vet ./...
TEST_DATABASE_URL="postgres://wearledger:wearledger@127.0.0.1:5432/wearledger_test?sslmode=disable" go test -v -race -count=1 ./...
CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o wearledger ./cmd/server

cd ../frontend
npm run build   # tsc -b 严格模式类型检查 + Vite 构建，必须零错误
```

更多模块职责、并发约束与前后端开发细节请参阅 [`AGENTS.md`](AGENTS.md) 与 [`docs/DESIGN.md`](docs/DESIGN.md)。

---

## GitHub Actions CI/CD

仓库工作流 [`.github/workflows/docker-publish.yml`](.github/workflows/docker-publish.yml) 在每次推送到 `main`、`v*.*.*` 标签或提 PR 时自动运行：

1. 拉起 PostgreSQL 16 测试服务，运行 `CGO_ENABLED=0 go vet ./...`、`CGO_ENABLED=0 go test`、`go test -race` 与 `npm run build`。
2. 构建主镜像与统一抠图镜像并执行容器冒烟测试（验证 `-healthcheck`、默认与非 root `--user 1000:1000` 运行、GPU 不可用时自动回退 CPU 推理以及真实图片去背输出）。
3. 推送阶段发布多架构主镜像（`linux/amd64` + `linux/arm64`）与抠图镜像（`linux/amd64`，`cutout-*` 标签）至 `ghcr.io/teemosun/wearledger`。
