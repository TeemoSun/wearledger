"""分进程测量各方案的峰值内存增量与耗时。

用法: memtest.py <mode> <src.jpg>
mode: baseline | plan_b | plan_c
"""
import resource
import sys
import time

import numpy as np
from PIL import Image, ImageFilter

mode = sys.argv[1]
src = Image.open(sys.argv[2]).convert("RGB")
src.thumbnail((1600, 1600), Image.LANCZOS)
W, H = src.size
arr = np.asarray(src).astype(np.float32)


def rss():
    return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024


def approximate_mask(img):
    import cv2

    bgr = cv2.cvtColor(np.asarray(img), cv2.COLOR_RGB2BGR)
    mask = np.zeros(bgr.shape[:2], np.uint8)
    bgd, fgd = np.zeros((1, 65), np.float64), np.zeros((1, 65), np.float64)
    h, w = bgr.shape[:2]
    cv2.grabCut(bgr, mask, (int(w*0.08), int(h*0.06), int(w*0.84), int(h*0.90)), bgd, fgd, 5, cv2.GC_INIT_WITH_RECT)
    return np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)


mask_path = "/tmp/imgdemo/mask.npy"
if len(sys.argv) > 3 and sys.argv[3] == "make-mask":
    mask8 = approximate_mask(src)
    np.save(mask_path, mask8)
    print("mask saved")
    sys.exit(0)
mask8 = np.load(mask_path)
mask_img = Image.fromarray(mask8, "L").filter(ImageFilter.GaussianBlur(2))
sel = np.asarray(mask_img) > 127
import gc

gc.collect()
base = rss()  # 此时仅加载了图片与掩膜，接近真实流程进入调色前的水位
t0 = time.perf_counter()


def rgb2hsv_t(a):
    r, g, b = a[..., 0] / 255, a[..., 1] / 255, a[..., 2] / 255
    mx, mn = np.max(a, -1) / 255, np.min(a, -1) / 255
    df = mx - mn
    d = df + 1e-9
    h = np.zeros_like(mx)
    h = np.where(mx == r, ((g - b) / d) % 6, h)
    h = np.where(mx == g, (b - r) / d + 2, h)
    h = np.where(mx == b, (r - g) / d + 4, h)
    return (h / 6) % 1.0, np.where(d > 1e-9, df / (mx + 1e-9), 0), mx


def hsv2rgb_t(h, s, v):
    i = (h * 6).astype(int) % 6
    f = h * 6 - np.floor(h * 6)
    p, q, t = v * (1 - s), v * (1 - f * s), v * (1 - (1 - f) * s)
    r = np.select([i == 0, i == 1, i == 2, i == 3, i == 4, i == 5], [v, q, p, p, t, v])
    g = np.select([i == 0, i == 1, i == 2, i == 3, i == 4, i == 5], [t, v, v, q, p, p])
    b = np.select([i == 0, i == 1, i == 2, i == 3, i == 4, i == 5], [p, p, t, v, v, q])
    return np.stack([r, g, b], -1) * 255


if mode == "plan_b":
    a = arr.copy()
    for c in range(3):
        lo, hi = np.percentile(a[..., c], [0.5, 99.5])
        a[..., c] = np.clip((a[..., c] - lo) * 255.0 / max(hi - lo, 1e-3), 0, 255)
    means = a[sel].mean(0)
    gains = 1.0 + (means.mean() / np.maximum(means, 1e-3) - 1.0) * 0.35
    a = np.clip(a * gains, 0, 255)
    cur = (a[sel].mean() / 255.0) ** 0.45
    gamma = float(np.clip(np.log(0.46) / np.log(max(cur, 1e-3)), 1 / 1.6, 1.6))
    a = np.clip(255.0 * (a / 255.0) ** gamma, 0, 255)
    hh, ss, vv = rgb2hsv_t(a)
    a = np.clip(hsv2rgb_t(hh, np.clip(ss * 1.12, 0, 1), vv), 0, 255)
elif mode == "plan_b_mem":
    # 省内存版：直方图统计 + 256 项 LUT + 原地操作，不构造全图 HSV
    a = arr.astype(np.float32).copy()
    fgpx = a[sel]
    # 1) 自动色阶：按前景直方图分位生成每通道 LUT
    for c in range(3):
        hist, _ = np.histogram(fgpx[:, c], bins=256, range=(0, 256))
        cum = np.cumsum(hist)
        total = cum[-1]
        lo = int(np.searchsorted(cum, total * 0.005))
        hi = int(np.searchsorted(cum, total * 0.995))
        lut = np.clip((np.arange(256) - lo) * 255.0 / max(hi - lo, 1), 0, 255)
        a[..., c] = lut[a[..., c].astype(np.uint8)]  # 每通道临时数组仅 ~7MB
    # 2) 灰世界（标量增益，原地）
    means = a[sel].mean(0)
    gains = 1.0 + (means.mean() / np.maximum(means, 1e-3) - 1.0) * 0.35
    np.multiply(a, gains, out=a)
    np.clip(a, 0, 255, out=a)
    # 3) gamma：单张全通道 LUT
    cur = (a[sel].mean() / 255.0) ** 0.45
    gamma = float(np.clip(np.log(0.46) / np.log(max(cur, 1e-3)), 1 / 1.6, 1.6))
    lutg = 255.0 * (np.arange(256) / 255.0) ** gamma
    lutg = np.clip(lutg, 0, 255)
    idx = a.astype(np.uint8)
    a[:] = lutg[idx]
    # 4) 饱和度：亮度混合公式（等价 HSV 缩放的近似），原地
    gray = a.mean(-1, keepdims=True)
    a -= gray
    a *= 1.12
    a += gray
    np.clip(a, 0, 255, out=a)
elif mode == "plan_b_u8":
    # 生产向写法：全程 uint8 + 256 项 LUT，逐通道 int16 中转，不构造 float 全图
    a = np.asarray(src).copy()  # uint8 HWC
    fgpx = a[sel]
    # 1) 自动色阶 LUT（uint8）
    for c in range(3):
        hist, _ = np.histogram(fgpx[:, c], bins=256, range=(0, 256))
        cum = np.cumsum(hist)
        total = cum[-1]
        lo = int(np.searchsorted(cum, total * 0.005))
        hi = int(np.searchsorted(cum, total * 0.995))
        lut = np.clip((np.arange(256) - lo) * 255.0 / max(hi - lo, 1), 0, 255).astype(np.uint8)
        a[..., c] = lut[a[..., c]]
    # 2) 灰世界：每通道一个 256 项 uint8 LUT
    means = a[sel].mean(0)
    gains = 1.0 + (means.mean() / np.maximum(means, 1e-3) - 1.0) * 0.35
    for c in range(3):
        lut = np.clip(np.arange(256) * gains[c], 0, 255).astype(np.uint8)
        a[..., c] = lut[a[..., c]]
    # 3) gamma LUT（uint8）
    cur = (a[sel].mean() / 255.0) ** 0.45
    gamma = float(np.clip(np.log(0.46) / np.log(max(cur, 1e-3)), 1 / 1.6, 1.6))
    lutg = np.clip(255.0 * (np.arange(256) / 255.0) ** gamma, 0, 255).astype(np.uint8)
    for c in range(3):
        a[..., c] = lutg[a[..., c]]
    # 4) 饱和度：逐通道 int16 中转（峰值仅 ~7.5MB 临时）
    gray = a.mean(-1).astype(np.int16)
    for c in range(3):
        ch = a[..., c].astype(np.int16)
        ch -= gray
        ch *= 112  # 1.12 放大到整数乘
        ch //= 100
        ch += gray
        a[..., c] = np.clip(ch, 0, 255).astype(np.uint8)
elif mode == "plan_c":
    import onnxruntime as ort

    so = ort.SessionOptions()
    so.intra_op_num_threads = 2
    so.inter_op_num_threads = 1
    so.enable_cpu_mem_arena = False
    so.enable_mem_pattern = False
    sess = ort.InferenceSession("/tmp/imgdemo/zero_dce.onnx", so, providers=["CPUExecutionProvider"])
    side = 504
    scale = side / max(W, H)
    sw, sh = max(1, round(W * scale)), max(1, round(H * scale))
    box = Image.new("RGB", (side, side), (128, 128, 128))
    box.paste(src.resize((sw, sh), Image.BILINEAR), ((side - sw) // 2, (side - sh) // 2))
    x = (np.asarray(box).astype(np.float32) / 255.0).transpose(2, 0, 1)[None]
    t0 = time.perf_counter()
    y = sess.run(None, {"input": x})[0]
    a = np.clip(y[0].transpose(1, 2, 0), 0, 1) * 255
else:
    a = None

dt = (time.perf_counter() - t0) * 1000
peak = rss()
print(f"{mode:9s} peak={peak:6.0f}MB  delta_over_baseline={peak - base:6.1f}MB  step_time={dt:6.0f}ms")
