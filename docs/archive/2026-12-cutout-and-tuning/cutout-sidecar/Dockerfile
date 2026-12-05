# syntax=docker/dockerfile:1

FROM ubuntu:24.04 AS model
ADD --checksum=sha256:719a498cf5b3fe9be9f01ee513e13d3915f9028aa4f23dfd30eaaa0a17143159 https://huggingface.co/spaces/chongzhou/EdgeSAM/resolve/32266dda3cf1d5ea1cdccd386de1eb3355d0f0b9/weights/edge_sam_3x_encoder.onnx /edge_encoder.onnx
ADD --checksum=sha256:83a2174d54571596913dcb7455d021e713623c3dca30a31c8c41ab98c9fb0863 https://huggingface.co/spaces/chongzhou/EdgeSAM/resolve/32266dda3cf1d5ea1cdccd386de1eb3355d0f0b9/weights/edge_sam_3x_decoder.onnx /edge_decoder.onnx

FROM ubuntu:24.04
ENV PATH="/opt/venv/bin:$PATH" PYTHONUNBUFFERED=1 OPENBLAS_NUM_THREADS=1
RUN apt-get update && apt-get install -y --no-install-recommends \
        ca-certificates python3-venv intel-opencl-icd ocl-icd-libopencl1 libgomp1 \
    && rm -rf /var/lib/apt/lists/* \
    && python3 -m venv /opt/venv \
    && pip install --no-cache-dir numpy==2.5.5 pillow==13.0.0 onnxruntime==1.32.0 openvino==2026.4.1
WORKDIR /app
COPY --from=model --chmod=0444 /edge_encoder.onnx /edge_decoder.onnx /app/
COPY --chmod=0444 EDGESAM-LICENSE.txt server.py edgesam.py /app/
USER 1000:1000
EXPOSE 7000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD ["python", "-c", "from urllib.request import urlopen; urlopen('http://127.0.0.1:7000/health', timeout=3).close()"]
CMD ["python", "server.py"]
