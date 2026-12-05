# 历史归档：涂抹抠图功能与抠图后自动调色方案（2026-12）

本目录归档 WearLedger 已移除的 EdgeSAM 涂抹抠图功能，以及当时调研并验证过的
"抠图后自动调色 + 自动底色" 方案。代码保留仅作历史参考，不再维护，与主线无关。

## 背景

- 2026-12-05 前后，为解决"抠图后只剩透明底、观感暗淡"的问题，调研并实测了多种调色方案。
- 最终决定整体下线抠图能力：衣物照片保留原图，AI 录入只负责识别
  名称 / 品类 / 颜色 / `color_hex` / 季节 等元数据（视觉模型直接输出 `color_hex`）。

## 目录内容

| 目录 | 内容 |
| --- | --- |
| `cutout-sidecar/` | EdgeSAM ONNX 抠图 sidecar（Python：`server.py`、`edgesam.py`、`Dockerfile`、许可证）。`/cutout` 与 `/cutout/auto` 两个端点，GPU 优先自动回退 CPU，闲置卸载模型 |
| `go-backend-snapshot/` | 被删除的 Go 侧代码快照：`internal/cutout`（sidecar 客户端）、`internal/api/cutout.go`（预览/保存端点）、`internal/database/cutout.go`（仓储）、`internal/aiintake`（含抠图的旧流水线）、`internal/tests/cutout_test.go`（集成测试） |
| `tuning-research/` | 抠图后自动调色调研与实测：`demo.py`（自动色阶+灰世界+gamma+饱和度 → 主色提取 → 四种底色合成）、`compare.py` 与 `memtest.py`（四方案效果/内存对比）、效果拼图 `final_grid.jpg`、`compare_grid.jpg` |

## 调色方案结论（供将来重启该功能时参考）

| 方案 | 镜像增量 | 内存增量 | 耗时 | 结论 |
| --- | --- | --- | --- | --- |
| numpy 四步调色（uint8+LUT 写法） | 0 | ≈29MB | 235ms | 推荐路线；朴素 float32 写法会到 ≈177MB，不可取 |
| Zero-DCE ONNX（onnxruntime 已在镜像内） | ≈0.1MB | ≈50MB | 31ms | 备选升级；模型源 bihanikeshav/selects-onnx（Apache-2.0），输入需 letterbox 到 504×504 |
| Pillow autocontrast | 0 | 最小 | ~100ms | 可控性差，不推荐 |
| 深度模型（Afifi Exposure Correction 等） | 大 | 大 | — | 许可证限研究用途，放弃 |

关键实现要点：所有统计只取前景像素（α>0.5）；uint8 + 256 项 LUT + 逐通道 int16 中转
可把内存增量压进 100MB 预算；底色默认白色最稳，浅色/深色/同系色可由主色派生。

## 从主线移除的内容清单

- 后端：`/api/garments/{id}/image/cutout*` 端点、`CUTOUT_URL` 配置、`garments` 表的
  `cutout_path` / `cutout_thumb_path` / `cutout_status` / `cutout_claim_until` 列
  （迁移中改为 `DROP COLUMN IF EXISTS`，旧数据列会被直接删除）
- AI 流水线：segmenting / reviewing / repairing 阶段与三格验收图、修复提示词
- 前端：涂抹抠图入口与弹窗、抠图图片优先展示逻辑、AI 阶段文案
- 部署：`cutout` 容器与 `cutout` 网络、CI 中的 cutout 镜像构建与冒烟测试
