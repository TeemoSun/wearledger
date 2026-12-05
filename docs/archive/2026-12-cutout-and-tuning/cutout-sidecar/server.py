import ctypes
import hashlib
import io
import json
import logging
import os
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from threading import Thread
from time import monotonic, perf_counter, sleep

from PIL import Image, ImageChops, ImageFilter, ImageOps, UnidentifiedImageError

from edgesam import DECODER_NAME, ENCODER_NAME, EdgeSAM, mask_image

MAX_BYTES = 10 * 1024 * 1024
DISPLAY_EDGE = 1600
MODELS = Path(__file__).parent
# 闲置超过该秒数后卸载模型释放内存；0 表示常驻不卸载。
IDLE_UNLOAD_SECONDS = max(0, int(os.environ.get("CUTOUT_IDLE_UNLOAD", "600")))


def _load_malloc_trim():
    """Return (malloc_trim(0), available) on glibc images, or a no-op on other libcs.

    Releasing idle heap pages is only an optimisation; a musl base image must still boot.
    The flag lets __main__ log the outcome once logging is configured.
    """
    try:
        return ctypes.CDLL("libc.so.6").malloc_trim, True
    except (OSError, AttributeError):
        return (lambda _pad: 0), False


RELEASE_MEMORY, MALLOC_TRIM_AVAILABLE = _load_malloc_trim()


def _parse_float(name, default, low, high):
    """解析一个 mask 后处理参数；非法取值直接让启动失败而不是静默忽略。"""
    raw = os.environ.get(name)
    if raw is None:
        return default
    try:
        value = float(raw)
    except ValueError:
        raise SystemExit(f"{name} must be a number between {low} and {high}")
    if not low <= value <= high:
        raise SystemExit(f"{name} must be between {low} and {high}")
    return value


# 羽化半径以展示图长边为 1600px 时的像素为基准。
MASK_FEATHER = _parse_float("CUTOUT_MASK_FEATHER", 1.5, 0.0, 20.0)


def load_cpu_model():
    import onnxruntime as ort

    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    options.inter_op_num_threads = 1
    options.enable_cpu_mem_arena = False
    options.enable_mem_pattern = False

    def session(name):
        model = ort.InferenceSession(str(MODELS / name), options, providers=["CPUExecutionProvider"])
        return lambda inputs: model.run(None, inputs)

    return EdgeSAM(session(ENCODER_NAME), session(DECODER_NAME)), "ONNX Runtime CPU"


def load_gpu_model():
    import openvino as ov

    core = ov.Core()
    requested = os.environ.get("CUTOUT_GPU_DEVICE", "GPU")
    devices = core.available_devices
    logging.info("OpenVINO devices: %s", devices)
    if not any(device.startswith("GPU") for device in devices):
        raise RuntimeError("Intel GPU unavailable. Check the render device, group permissions and OpenCL driver.")
    if requested != "GPU" and not (requested.startswith("GPU.") and requested in devices):
        raise ValueError(f"CUTOUT_GPU_DEVICE does not identify an available GPU: {requested}")

    def session(name):
        model = core.compile_model(str(MODELS / name), requested, {"PERFORMANCE_HINT": "LATENCY"})
        devices = model.get_property("EXECUTION_DEVICES")
        if not devices or any(not device.startswith("GPU") for device in devices):
            raise RuntimeError(f"Expected GPU-only inference, got {devices}")
        outputs = list(model.outputs)

        def infer(inputs):
            result = model(inputs)
            return [result[port] for port in outputs]

        return infer

    return EdgeSAM(session(ENCODER_NAME), session(DECODER_NAME)), f"OpenVINO {requested}"


def load_model(mode):
    """Return an inference callable and the effective device description.

    ``auto`` prefers the Intel GPU and falls back to CPU whenever the GPU
    plugin, render device or driver is unavailable at startup.
    """
    if mode != "cpu":
        try:
            infer, device = load_gpu_model()
            return infer, device, "gpu"
        except Exception as error:
            if mode == "gpu":
                raise
            logging.warning("Intel GPU unavailable, falling back to CPU inference: %s", error)
    infer, device = load_cpu_model()
    return infer, device, "cpu"


def refine(data, points, model, preview, guide=None):
    with Image.open(io.BytesIO(data), formats=("JPEG", "PNG", "WEBP", "GIF")) as source:
        if max(source.size) > 8000 or source.width * source.height > 25_000_000:
            raise ValueError("image dimensions exceed limit")
        if source.format == "JPEG":
            ratio = max(source.size) / DISPLAY_EDGE
            if ratio >= 2:
                source.draft("RGB", (max(1, round(source.width / ratio)), max(1, round(source.height / ratio))))
        image = ImageOps.exif_transpose(source).convert("RGBA")

    image.thumbnail((DISPLAY_EDGE, DISPLAY_EDGE), Image.Resampling.LANCZOS)
    logits, encoded = model.run(image, hashlib.sha256(data).digest(), points, guide)
    if preview:
        image.thumbnail((800, 800), Image.Resampling.LANCZOS)
    mask = mask_image(logits, encoded, image.size)
    if MASK_FEATHER > 0:
        mask = mask.filter(ImageFilter.GaussianBlur(MASK_FEATHER * max(image.size) / DISPLAY_EDGE))
    mask = ImageChops.multiply(mask, image.getchannel("A"))
    low, high = mask.getextrema()
    if high == 0 or low == 255:
        raise ValueError("model did not separate a foreground object")
    image.putalpha(mask)
    output = io.BytesIO()
    image.save(output, format="PNG", compress_level=1)
    return output.getvalue()


def parse_points(value):
    if not value or len(value) > 4096:
        raise ValueError("missing or oversized prompts")
    points = json.loads(value)
    if not isinstance(points, list) or not 1 <= len(points) <= 64:
        raise ValueError("invalid prompt count")
    for point in points:
        if (not isinstance(point, list) or len(point) != 3
                or any(type(value) not in (int, float) for value in point)
                or not 0 <= point[0] < 1 or not 0 <= point[1] < 1 or point[2] not in (0, 1)):
            raise ValueError("invalid prompt point")
    if not any(point[2] == 1 for point in points):
        raise ValueError("a foreground prompt is required")
    return points


def parse_guide(value):
    if not value or len(value) > 4096:
        raise ValueError("missing automatic guide")
    guide = json.loads(value)
    if not isinstance(guide, dict):
        raise ValueError("invalid automatic guide")
    box = guide.get("box")
    if (not isinstance(box, list) or len(box) != 4
            or any(type(value) not in (int, float) or not 0 <= value < 1 for value in box)
            or box[0] >= box[2] or box[1] >= box[3]):
        raise ValueError("invalid box")

    def points(name, label):
        values = guide.get(name, [])
        if (not isinstance(values, list) or len(values) > 16
                or any(not isinstance(p, list) or len(p) != 2
                       or any(type(v) not in (int, float) or not 0 <= v < 1 for v in p) for p in values)):
            raise ValueError("invalid automatic point")
        return [(x, y, label) for x, y in values]

    return box, points("keep", 1), points("remove", 0)


class Handler(BaseHTTPRequestHandler):
    timeout = 20

    def do_GET(self):
        if self.path != "/health":
            self.send_error(404)
            return
        mode, device = self.server.model.describe()
        data = json.dumps({"mode": mode, "device": device}).encode()
        self.respond(data, "application/json")

    def do_POST(self):
        if self.path not in ("/cutout", "/cutout/auto"):
            self.send_error(404)
            return
        guide, points = None, None
        try:
            if self.path == "/cutout/auto":
                guide = parse_guide(self.headers.get("X-Cutout-Guide"))
            else:
                points = parse_points(self.headers.get("X-Cutout-Points"))
        except ValueError:
            self.send_error(400, "Valid foreground prompts are required")
            return
        try:
            size = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self.send_error(400, "Invalid content length")
            return
        if size <= 0 or size > MAX_BYTES:
            self.send_error(413)
            return
        started = perf_counter()
        try:
            data = self.rfile.read(size)
            if len(data) != size:
                self.send_error(400, "Incomplete image")
                return
            output = refine(data, points, self.server.model, self.headers.get("X-Cutout-Preview") == "1", guide)
            self.respond(output, "image/png")
            mode, device = self.server.model.describe()
            logging.info("cutout device=%s elapsed_ms=%.0f", device, 1000 * (perf_counter() - started))
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            logging.warning("cutout request interrupted")
        except (UnidentifiedImageError, ValueError, OSError) as error:
            logging.warning("invalid cutout input: %s", error)
            self.send_error(422, "Invalid image or mask")
        except Exception:
            logging.exception("cutout failed")
            self.send_error(500, "Inference failed")

    def respond(self, data, content_type):
        self.send_response(200)
        self.send_header("X-Cutout-Model", "edgesam")
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_request(self, code="-", size="-"):
        if str(code) != "200":
            super().log_request(code, size)


class CutoutServer(HTTPServer):
    # Handle a single image at a time and release idle heap pages after its buffers are gone.
    def finish_request(self, request, client_address):
        try:
            super().finish_request(request, client_address)
        finally:
            RELEASE_MEMORY(0)


class LazyModel:
    """Load the model on first use and drop it again after an idle period.

    Keeps the resident footprint of the cutout service low while
    accepting a one-off cold start on the first request after each unload.
    """

    def __init__(self, mode):
        self.mode_requested = mode
        self._lock = threading.Lock()
        self._model = None
        self._encoded = None
        self._image_key = None
        self._device = ""
        self._mode = ""
        self._last_used = 0.0
        if mode == "gpu":
            self._model, self._device, self._mode = load_model(mode)
            self._last_used = monotonic()
        if IDLE_UNLOAD_SECONDS > 0:
            Thread(target=self._idle_watch, daemon=True).start()

    def _idle_watch(self):
        while True:
            sleep(min(IDLE_UNLOAD_SECONDS, 60))
            with self._lock:
                if self._model is None or monotonic() - self._last_used < IDLE_UNLOAD_SECONDS:
                    continue
                self._model = None
                self._encoded = None
                self._image_key = None
                self._device = ""
                self._mode = ""
            RELEASE_MEMORY(0)
            logging.info("cutout model unloaded after %ss idle", IDLE_UNLOAD_SECONDS)

    def describe(self):
        with self._lock:
            # 未加载时返回请求的模式；auto 需实际加载后才知道回退到 cpu 还是 gpu。
            mode = self._mode or self.mode_requested
            device = self._device or f"model unloaded (loads on demand, idle limit {IDLE_UNLOAD_SECONDS or '∞'}s)"
            return mode, device

    def run(self, image, key, points, guide=None):
        with self._lock:
            if self._model is None:
                self._model, self._device, self._mode = load_model(self.mode_requested)
                logging.info("cutout model loaded: %s", self._device)
            try:
                return self._predict(image, key, points, guide)
            except (RuntimeError, TypeError) as error:
                if self.mode_requested != "auto" or self._mode != "gpu":
                    raise
                logging.warning("Intel GPU inference failed, falling back to CPU: %s", error)
                self._model, self._device = load_cpu_model()
                self._mode = "cpu"
                self._encoded = None
                return self._predict(image, key, points, guide)
            finally:
                self._last_used = monotonic()

    def _predict(self, image, key, points, guide):
        if key != self._image_key or self._encoded is None:
            self._encoded = self._model.encode(image)
            self._image_key = key
        if guide is not None:
            return self._model.automatic(self._encoded, *guide), self._encoded
        return self._model.prompted(self._encoded, points), self._encoded


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    if not MALLOC_TRIM_AVAILABLE:
        logging.info("malloc_trim unavailable on this libc; idle heap pages stay resident")
    requested = os.environ.get("CUTOUT_MODE", "auto")
    if requested not in ("auto", "cpu", "gpu"):
        raise SystemExit("CUTOUT_MODE must be auto, cpu or gpu")
    model = LazyModel(requested)
    with CutoutServer(("0.0.0.0", 7000), Handler) as server:
        server.model = model
        mode, _ = model.describe()
        logging.info("cutout service ready: model=edgesam mode=%s idle_unload=%ss feather=%.1f",
                     mode, IDLE_UNLOAD_SECONDS or "disabled", MASK_FEATHER)
        server.serve_forever()
