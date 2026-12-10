"""约束版方案对比：镜像增量<=50MB、内存增量<=100MB 下的几种自动调色方案。

用法: python compare.py <src.jpg> <outdir>
产出: compare_grid.jpg （六宫格对比） 与各方案单图
"""
import io
import resource
import sys
import time
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont, ImageOps

OUT = Path(sys.argv[2] if len(sys.argv) > 2 else "/tmp/imgdemo")
OUT.mkdir(parents=True, exist_ok=True)
try:
    FONT = ImageFont.truetype(str(Path.home() / ".local/share/fonts/NotoSansSC.ttf"), 22)
except OSError:
    FONT = ImageFont.load_default()

src = Image.open(sys.argv[1]).convert("RGB")
src.thumbnail((1600, 1600), Image.LANCZOS)
W, H = src.size
arr = np.asarray(src).astype(np.float32)


# ---------- 掩膜：与正式流程对齐的近似抠图 ----------
def approximate_mask(img):
    import cv2

    bgr = cv2.cvtColor(np.asarray(img), cv2.COLOR_RGB2BGR)
    mask = np.zeros(bgr.shape[:2], np.uint8)
    bgd, fgd = np.zeros((1, 65), np.float64), np.zeros((1, 65), np.float64)
    h, w = bgr.shape[:2]
    rect = (int(w * 0.08), int(h * 0.06), int(w * 0.84), int(h * 0.90))
    cv2.grabCut(bgr, mask, rect, bgd, fgd, 5, cv2.GC_INIT_WITH_RECT)
    m = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    n, labels, stats, _ = cv2.connectedComponentsWithStats(m, 8)
    if n > 1:
        keep = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        m = np.where(labels == keep, 255, 0).astype(np.uint8)
    return m


mask8 = approximate_mask(src)
mask_img = Image.fromarray(mask8, "L").filter(ImageFilter.GaussianBlur(2))
alpha = np.asarray(mask_img).astype(np.float32) / 255.0
sel = alpha > 0.5


def to_cutout(rgb_arr_or_img):
    img = Image.fromarray(np.clip(rgb_arr_or_img, 0, 255).astype(np.uint8)) if isinstance(rgb_arr_or_img, np.ndarray) else rgb_arr_or_img
    out = img.copy()
    out.putalpha(mask_img)
    return out


def on_white(cut_img):
    canvas = Image.new("RGB", cut_img.size, "#FFFFFF")
    canvas.paste(cut_img, (0, 0), cut_img)
    return canvas


# ---------- 方案 B：纯 numpy 算法（昨天的 4 步） ----------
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


def plan_b(full=True):
    a = arr.copy()
    # 自动色阶
    if full:
        out = np.empty_like(a)
        for c in range(3):
            lo, hi = np.percentile(a[..., c], [0.5, 99.5])
            out[..., c] = (a[..., c] - lo) * 255.0 / max(hi - lo, 1e-3)
        a = np.clip(out, 0, 255)
        # 轻度灰世界
        means = a[sel].mean(0)
        gray = means.mean()
        gains = 1.0 + (gray / np.maximum(means, 1e-3) - 1.0) * 0.35
        a = np.clip(a * gains, 0, 255)
    # gamma 提亮（目标亮度 0.46，上限 1.6）
    cur = (a[sel].mean() / 255.0) ** 0.45
    gamma = float(np.clip(np.log(0.46) / np.log(max(cur, 1e-3)), 1 / 1.6, 1.6))
    a = np.clip(255.0 * (a / 255.0) ** gamma, 0, 255)
    # 饱和度
    hh, ss, vv = rgb2hsv_t(a)
    a = np.clip(hsv2rgb_t(hh, np.clip(ss * (1.12 if full else 1.08), 0, 1), vv), 0, 255)
    return a, f"gamma={gamma:.2f}"


# ---------- 方案 D：纯 Pillow 官方姿势（ImageOps.autocontrast + Enhance） ----------
def plan_d():
    bbox = mask_img.getbbox()  # 裁到前景包围盒，避免大面积黑背景拉偏统计
    fg = src.crop(bbox)
    m = mask_img.crop(bbox)
    img = ImageOps.autocontrast(fg, cutoff=1, preserve_tone=True)
    img = ImageEnhance.Brightness(img).enhance(1.18)
    img = ImageEnhance.Color(img).enhance(1.12)
    out = arr.copy()
    patch = np.asarray(img).astype(np.float32)
    left, upper, right, lower = bbox
    region = out[upper:lower, left:right]
    msel = np.asarray(m)[..., None] > 127
    out[upper:lower, left:right] = np.where(msel, patch, region)
    return out


# ---------- 方案 C：Zero-DCE ONNX（镜像内已有 onnxruntime，仅 +模型文件） ----------
def plan_c():
    model_path = OUT / "zero_dce.onnx"
    if not model_path.exists():
        return None, "model missing"
    import onnxruntime as ort

    so = ort.SessionOptions()
    so.intra_op_num_threads = 2
    so.inter_op_num_threads = 1
    so.enable_cpu_mem_arena = False
    so.enable_mem_pattern = False
    sess = ort.InferenceSession(str(model_path), so, providers=["CPUExecutionProvider"])
    inp = sess.get_inputs()[0]
    # 该导出版本对尺寸敏感（实测 504x504 稳定）；letterbox 后推理，再裁回并放大
    side = 504
    scale = side / max(W, H)
    sw, sh = max(1, round(W * scale)), max(1, round(H * scale))
    box = Image.new("RGB", (side, side), (128, 128, 128))
    box.paste(src.resize((sw, sh), Image.BILINEAR), ((side - sw) // 2, (side - sh) // 2))
    small = np.asarray(box).astype(np.float32) / 255.0
    x = small.transpose(2, 0, 1)[None]
    t0 = time.perf_counter()
    y = sess.run(None, {inp.name: x})[0]
    dt = (time.perf_counter() - t0) * 1000
    y = np.clip(y[0].transpose(1, 2, 0), 0, 1)
    # 裁掉 letterbox 边框，恢复原始宽高比
    y = y[(side - sh) // 2 : (side - sh) // 2 + sh, (side - sw) // 2 : (side - sw) // 2 + sw]
    enhanced_small = Image.fromarray((y * 255).astype(np.uint8)).resize((W, H), Image.BILINEAR)
    enh = np.asarray(enhanced_small).astype(np.float32)
    # Zero-DCE 输出偏灰，与原图低比例融合后再补饱和度
    out = arr * 0.5 + enh * 0.5
    hh, ss, vv = rgb2hsv_t(out)
    out = hsv2rgb_t(hh, np.clip(ss * 1.18, 0, 1), vv)
    return np.clip(out, 0, 255), f"infer {dt:.0f}ms @ {side}px"


plans = [("原图", src.copy(), "")]
cut = to_cutout(arr)
checker = Image.new("RGB", cut.size, "#FFFFFF")
dchk = ImageDraw.Draw(checker)
for y0 in range(0, cut.size[1], 24):
    for x0 in range(0, cut.size[0], 24):
        if (x0 // 24 + y0 // 24) % 2:
            dchk.rectangle((x0, y0, x0 + 23, y0 + 23), fill="#DDE3EA")
checker.paste(cut, (0, 0), cut)
plans.append(("方案A 现状·透明无底", checker, ""))
b, note_b = plan_b(full=True)
plans.append(("方案B numpy调色+白底", on_white(to_cutout(b)), note_b))
d = plan_d()
plans.append(("方案D Pillow调色+白底", on_white(to_cutout(d)), "autocontrast"))
c, note_c = plan_c()
if c is not None:
    plans.append(("方案C ZeroDCE+白底", on_white(to_cutout(c)), note_c))
else:
    plans.append(("方案C ZeroDCE·模型缺失", src.copy(), "n/a"))
b2, note_b2 = plan_b(full=False)
plans.append(("方案B2 轻量保色+白底", on_white(to_cutout(b2)), note_b2))

# 单图导出
for name, im, note in plans:
    key = name.split(" ")[1] if " " in name else "x"
    im.save(OUT / f"plan_{key}.png")

# 六宫格
cw, ch = 480, 620
grid = Image.new("RGB", (cw * 3, (ch + 26) * 2 + 6), "#FAFAFA")
draw = ImageDraw.Draw(grid)
for i, (label, im, note) in enumerate(plans):
    x, y = (i % 3) * cw, (i // 3) * (ch + 26)
    thumb = im.copy()
    thumb.thumbnail((cw - 14, ch - 22), Image.LANCZOS)
    grid.paste(thumb, (x + (cw - thumb.width) // 2, y + 26 + (ch - 22 - thumb.height) // 2))
    draw.text((x + 12, y + 4), label + (f"  ({note})" if note else ""), fill="#111", font=FONT)
grid.save(OUT / "compare_grid.jpg", quality=90)

peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024
print("peak RSS of this whole demo process: %.0f MB" % peak)
print("done ->", OUT)
