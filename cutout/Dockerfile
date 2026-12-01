# syntax=docker/dockerfile:1

FROM ubuntu:24.04 AS model
ADD --checksum=sha256:75da6c8d2f8096ec743d071951be73b4a8bc7b3e51d9a6625d63644f90ffeedb https://github.com/danielgatis/rembg/releases/download/v0.0.0/silueta.onnx /silueta.onnx

FROM ubuntu:24.04
ENV PATH="/opt/venv/bin:$PATH" PYTHONUNBUFFERED=1 OPENBLAS_NUM_THREADS=1
RUN apt-get update && apt-get install -y --no-install-recommends \
        ca-certificates python3-venv intel-opencl-icd ocl-icd-libopencl1 libgomp1 \
    && rm -rf /var/lib/apt/lists/* \
    && python3 -m venv /opt/venv \
    && pip install --no-cache-dir numpy==2.5.5 pillow==13.0.0 onnxruntime==1.32.0 openvino==2026.4.1
WORKDIR /app
COPY --from=model --chmod=0444 /silueta.onnx /app/silueta.onnx
COPY --chmod=0444 U2NET-LICENSE.txt server.py /app/
USER 1000:1000
EXPOSE 7000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD ["python", "-c", "from urllib.request import urlopen; urlopen('http://127.0.0.1:7000/health', timeout=3).close()"]
CMD ["python", "server.py"]
