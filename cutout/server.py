import ctypes
import io
import json
import logging
import os
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from threading import Thread
from time import perf_counter, sleep, time

import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

MAX_BYTES = 10 * 1024 * 1024
DISPLAY_EDGE = 1600
MODEL = Path(__file__).with_name("u2netp.onnx")
MEAN = np.array([.485, .456, .406], dtype=np.float32)
STD = np.array([.229, .224, .225], dtype=np.float32)
RELEASE_MEMORY = ctypes.CDLL("libc.so.6").malloc_trim
# 闲置超过该秒数后卸载模型释放内存；0 表示常驻不卸载。
IDLE_UNLOAD_SECONDS = max(0, int(os.environ.get("CUTOUT_IDLE_UNLOAD", "600")))


def load_cpu_model():
    import onnxruntime as ort

    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    options.inter_op_num_threads = 1
    options.enable_cpu_mem_arena = False
    options.enable_mem_pattern = False
    session = ort.InferenceSession(str(MODEL), options, providers=["CPUExecutionProvider"])
    input_name = session.get_inputs()[0].name
    output_name = session.get_outputs()[0].name
    return lambda tensor: session.run([output_name], {input_name: tensor})[0], "ONNX Runtime CPU"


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
    # Let the GPU plugin select streams for its device and driver.
    model = core.compile_model(str(MODEL), requested, {"PERFORMANCE_HINT": "LATENCY"})
    executed_on = model.get_property("EXECUTION_DEVICES")
    if not executed_on or any(not device.startswith("GPU") for device in executed_on):
        raise RuntimeError(f"Expected GPU-only inference, got {executed_on}")
    name = core.get_property(executed_on[0], "FULL_DEVICE_NAME")
    return lambda tensor: model([tensor])[0], f"OpenVINO {', '.join(executed_on)} ({name})"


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


def cutout(data, infer):
    with Image.open(io.BytesIO(data), formats=("JPEG", "PNG", "WEBP", "GIF")) as source:
        if max(source.size) > 8000 or source.width * source.height > 25_000_000:
            raise ValueError("image dimensions exceed limit")
        if source.format == "JPEG":
            # Use decoder downsampling only when it still leaves enough pixels for display.
            ratio = max(source.size) / DISPLAY_EDGE
            if ratio >= 2:
                source.draft("RGB", (round(source.width / ratio), round(source.height / ratio)))
        image = ImageOps.exif_transpose(source).convert("RGBA")

    image.thumbnail((DISPLAY_EDGE, DISPLAY_EDGE), Image.Resampling.LANCZOS)
    alpha = image.getchannel("A")
    if alpha.getextrema() == (255, 255):
        small = image.convert("RGB").resize((320, 320), Image.Resampling.LANCZOS)
        tensor = np.asarray(small, dtype=np.float32)
        tensor /= max(float(tensor.max()), 1)
        tensor = np.ascontiguousarray(((tensor - MEAN) / STD).transpose(2, 0, 1)[None])
        mask = infer(tensor).squeeze()
        low, high = float(mask.min()), float(mask.max())
        if not np.isfinite([low, high]).all() or high - low < 1e-6:
            raise ValueError("model returned no foreground mask")
        result = np.clip((mask - low) * (255 / (high - low)), 0, 255).astype(np.uint8)
        image.putalpha(Image.fromarray(result).resize(image.size, Image.Resampling.LANCZOS))
    elif alpha.getextrema()[1] == 0:
        raise ValueError("image is fully transparent")

    output = io.BytesIO()
    image.save(output, format="PNG", compress_level=1)
    return output.getvalue()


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
        if self.path != "/cutout":
            self.send_error(404)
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
            output = cutout(data, self.server.model.run)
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

    Keeps the resident footprint of the rarely used cutout worker low while
    accepting a one-off cold start on the first request after each unload.
    """

    def __init__(self, mode):
        self.mode_requested = mode
        self._lock = threading.Lock()
        self._infer = None
        self._device = ""
        self._mode = ""
        self._last_used = 0.0
        self._resolved_mode = ""  # auto 模式在首次加载时才能确定实际回退结果
        if IDLE_UNLOAD_SECONDS > 0:
            Thread(target=self._idle_watch, daemon=True).start()

    def _idle_watch(self):
        while True:
            sleep(min(IDLE_UNLOAD_SECONDS, 60))
            with self._lock:
                if self._infer is None or time() - self._last_used < IDLE_UNLOAD_SECONDS:
                    continue
                self._infer = None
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

    def run(self, tensor):
        with self._lock:
            if self._infer is None:
                self._infer, self._device, self._mode = load_model(self.mode_requested)
                self._resolved_mode = self._mode
                logging.info("cutout model loaded: %s", self._device)
            infer, self._last_used = self._infer, time()
        return infer(tensor)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    requested = os.environ.get("CUTOUT_MODE", "auto")
    if requested not in ("auto", "cpu", "gpu"):
        raise SystemExit("CUTOUT_MODE must be auto, cpu or gpu")
    model = LazyModel(requested)
    with CutoutServer(("0.0.0.0", 7000), Handler) as server:
        server.model = model
        mode, device = model.describe()
        logging.info("cutout service ready: mode=%s idle_unload=%ss", mode or requested, IDLE_UNLOAD_SECONDS or "disabled")
        server.serve_forever()
