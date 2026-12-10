"""模拟抠图产物 -> 自动调色 -> 主色提取 -> 自动底色合成 对比 demo。

用法: python demo.py <src.jpg> <outdir>
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT = Path(sys.argv[2] if len(sys.argv) > 2 else "/tmp/imgdemo")
OUT.mkdir(parents=True, exist_ok=True)
try:
    FONT = ImageFont.truetype(str(Path.home() / ".local/share/fonts/NotoSansSC.ttf"), 26)
except OSError:
    FONT = ImageFont.load_default()

src = Image.open(sys.argv[1]).convert("RGB")
src.thumbnail((1600, 1600), Image.LANCZOS)  # 与抠图服务展示上限一致
W, H = src.size
arr = np.asarray(src).astype(np.float32)


# ---------- 第 1 步：近似抠图（正式流程用 EdgeSAM，这里用 GrabCut 近似） ----------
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


try:
    mask8 = approximate_mask(src)
except Exception as e:  # noqa: BLE001
    print("grabcut failed, ellipse fallback:", e)
    m = Image.new("L", src.size, 0)
    ImageDraw.Draw(m).ellipse((W * 0.10, H * 0.05, W * 0.90, H * 0.95), fill=255)
    mask8 = np.asarray(m)

mask_img = Image.fromarray(mask8, "L").filter(ImageFilter.GaussianBlur(2))
cut = src.copy()
cut.putalpha(mask_img)
cut.save(OUT / "step1_mask.png")

alpha = np.asarray(mask_img).astype(np.float32) / 255.0
sel = alpha > 0.5
fg = arr[sel]  # 前景像素 (N,3)，后续统计只用它


# ---------- 第 2 步：自动调色（全部基于前景统计，透明区不参与） ----------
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


def _hsv2rgb(h, s, v):
    i = (h * 6).astype(int) % 6
    f = h * 6 - np.floor(h * 6)
    p, q, t = v * (1 - s), v * (1 - f * s), v * (1 - (1 - f) * s)
    r = np.select([i == 0, i == 1, i == 2, i == 3, i == 4, i == 5], [v, q, p, p, t, v])
    g = np.select([i == 0, i == 1, i == 2, i == 3, i == 4, i == 5], [t, v, v, q, p, p])
    b = np.select([i == 0, i == 1, i == 2, i == 3, i == 4, i == 5], [p, p, t, v, v, q])
    return np.stack([r, g, b], -1) * 255


def auto_levels(a, lo_p=0.5, hi_p=99.5):
    out = np.empty_like(a)
    for c in range(3):
        lo, hi = np.percentile(a[..., c], [lo_p, hi_p])
        out[..., c] = (a[..., c] - lo) * 255.0 / max(hi - lo, 1e-3)
    return np.clip(out, 0, 255)


def gray_world(a, gain=0.35):
    means = a.reshape(-1, 3).mean(0)
    gray = means.mean()
    gains = gray / np.maximum(means, 1e-3)
    gains = 1.0 + (gains - 1.0) * gain
    return np.clip(a * gains, 0, 255)


def gamma_lift(a, target=0.46, max_gamma=1.6):
    cur = (a.mean() / 255.0) ** 0.45
    gamma = np.log(max(target, 1e-3)) / np.log(max(cur, 1e-3))
    gamma = float(np.clip(gamma, 1.0 / max_gamma, max_gamma))
    return np.clip(255.0 * (a / 255.0) ** gamma, 0, 255), gamma


def saturation(a, factor=1.12):
    hh, ss, vv = rgb2hsv_t(a)
    return np.clip(_hsv2rgb(hh, np.clip(ss * factor, 0, 1), vv), 0, 255)


def lighten(h, f):
    r, g, b = (int(h[i : i + 2], 16) for i in (1, 3, 5))
    r, g, b = (int(c + (255 - c) * f) for c in (r, g, b))
    return "#%02X%02X%02X" % (r, g, b)


def darken(h, f):
    r, g, b = (int(h[i : i + 2], 16) for i in (1, 3, 5))
    return "#%02X%02X%02X" % (int(r * (1 - f)), int(g * (1 - f)), int(b * (1 - f)))


tuned = auto_levels(arr)
tuned = gray_world(tuned, 0.35)
tuned, gamma = gamma_lift(tuned, target=0.46, max_gamma=1.6)
tuned = saturation(tuned, 1.12)
print("auto gamma =", round(gamma, 3))

tuned_img = Image.fromarray(tuned.astype(np.uint8))
tuned_cut = tuned_img.copy()
tuned_cut.putalpha(mask_img)
tuned_cut.save(OUT / "step2_tuned.png")


# ---------- 第 3 步：主色提取（HSV 网格投票，近似 HivisionIDPhotos 的 mcHsv） ----------
def dominant_color(pixels):
    hsv = np.asarray(Image.fromarray(pixels.astype(np.uint8)).convert("HSV"))
    h, s, v = hsv[..., 0].astype(int), hsv[..., 1], hsv[..., 2]
    grid = np.zeros((360 // 4, 5, 3), int)
    hi = (h // 4).clip(0, 89)
    si = np.where(s < 30, 0, np.where(s < 120, 1, 2))
    vi = np.clip(v // 51, 0, 4)
    np.add.at(grid, (hi, vi, si), 1)
    hh, vv, ss = np.unravel_index(np.argmax(grid), grid.shape)
    rgb = np.asarray(
        Image.fromarray(np.array([[[hh * 4, (0, 40, 130)[ss], int((vv + 0.5) * 51)]]], np.uint8), "HSV").convert("RGB")
    )[0, 0]
    return "#%02X%02X%02X" % tuple(rgb)


hexc = dominant_color(fg)
print("dominant:", hexc)
light, dark = lighten(hexc, 0.12), darken(hexc, 0.25)


# ---------- 第 4 步：底色合成 ----------
def composite(cut_img, hexcolor, name):
    canvas = Image.new("RGB", cut_img.size, hexcolor)
    canvas.paste(cut_img, (0, 0), cut_img)
    canvas.save(OUT / f"composite_{name}.png")
    return canvas


panels = [("原图", src)]
checker = Image.new("RGB", cut.size, "#FFFFFF")
d = ImageDraw.Draw(checker)
for y in range(0, cut.size[1], 24):
    for x in range(0, cut.size[0], 24):
        if (x // 24 + y // 24) % 2:
            d.rectangle((x, y, x + 23, y + 23), fill="#E2E8F0")
checker.paste(cut, (0, 0), cut)
panels.append(("抠图后(现状:只剩透明底)", checker))
panels.append(("自动调色 + 白底", composite(tuned_cut, "#FFFFFF", "white")))
panels.append(("调色 + 浅色底", composite(tuned_cut, light, "light")))
panels.append(("调色 + 深色底", composite(tuned_cut, dark, "dark")))
panels.append(("调色 + 同系色底", composite(tuned_cut, hexc, "dominant")))

cell_w, cell_h = 480, 640
grid = Image.new("RGB", (cell_w * 3, (cell_h + 28) * 2 + 8), "#FAFAFA")
draw = ImageDraw.Draw(grid)
for i, (label, im) in enumerate(panels):
    x, y = (i % 3) * cell_w, (i // 3) * (cell_h + 28)
    thumb = im.copy()
    thumb.thumbnail((cell_w - 16, cell_h - 24), Image.LANCZOS)
    grid.paste(thumb, (x + (cell_w - thumb.width) // 2, y + 28 + (cell_h - 24 - thumb.height) // 2))
    draw.text((x + 14, y + 4), label, fill="#111", font=FONT)
grid.save(OUT / "final_grid.jpg", quality=90)
print("done ->", OUT)
