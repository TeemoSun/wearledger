# syntax=docker/dockerfile:1

ARG TARGETOS=${TARGETOS:-linux}
ARG TARGETARCH=${TARGETARCH:-amd64}

# ---- Stage 1: 前端静态资源构建 ----
FROM --platform=$BUILDPLATFORM node:22-alpine AS frontend-builder
WORKDIR /app/frontend
# patches/ 必须在 npm ci 前就位：postinstall 会执行 patch-package 应用 ntcjs 修复
COPY frontend/package.json frontend/package-lock.json ./
COPY frontend/patches ./patches
RUN --mount=type=cache,target=/root/.npm npm ci
COPY frontend/ ./
RUN npm run build

# ---- Stage 2: Go 后端纯静态编译（零 CGO） ----
FROM --platform=$BUILDPLATFORM golang:1.26-alpine AS backend-builder
ARG TARGETOS
ARG TARGETARCH
ARG GOPROXY=https://proxy.golang.org,direct
ENV GOPROXY=${GOPROXY} \
    CGO_ENABLED=0 \
    GOOS=${TARGETOS} \
    GOARCH=${TARGETARCH}
WORKDIR /app/backend
COPY backend/go.mod backend/go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod go mod download
COPY backend/ ./
RUN --mount=type=cache,target=/go/pkg/mod \
    --mount=type=cache,target=/root/.cache/go-build \
    go build -buildvcs=false -trimpath -ldflags='-s -w' -o /build/wearledger ./cmd/server

# ---- Stage 3: 极简运行时（支持默认降权与直接非 root 启动） ----
FROM alpine:3.21 AS runtime
ENV PORT=8080 \
    DATA_DIR=/data \
    UPLOADS_DIR=/data/uploads \
    STATIC_DIR=/app/static \
    TZ=Asia/Shanghai

RUN apk add --no-cache ca-certificates tzdata su-exec && \
    addgroup -g 1000 -S appuser && \
    adduser -u 1000 -S appuser -G appuser && \
    mkdir -p /data/uploads /app/static && \
    chown -R appuser:appuser /data /app

WORKDIR /app
COPY --from=backend-builder --chown=appuser:appuser /build/wearledger /app/wearledger
COPY --from=frontend-builder --chown=appuser:appuser /app/frontend/dist /app/static
COPY scripts/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

EXPOSE 8080
VOLUME ["/data/uploads"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD ["/app/wearledger", "-healthcheck"]

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["/app/wearledger"]
