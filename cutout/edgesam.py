import numpy as np
from PIL import Image

ENCODER_SIZE = 1024
ENCODER_NAME = "edge_encoder.onnx"
DECODER_NAME = "edge_decoder.onnx"
MEAN = np.array([123.675, 116.28, 103.53], dtype=np.float32)
STD = np.array([58.395, 57.12, 57.375], dtype=np.float32)


class EdgeSAM:
    def __init__(self, encoder, decoder):
        self.encoder = encoder
        self.decoder = decoder

    def encode(self, image):
        scale = ENCODER_SIZE / max(image.size)
        width, height = (max(1, int(edge * scale + .5)) for edge in image.size)
        rgb = np.asarray(image.convert("RGB").resize((width, height), Image.Resampling.BILINEAR))
        tensor = np.zeros((ENCODER_SIZE, ENCODER_SIZE, 3), dtype=np.float32)
        tensor[:height, :width] = (rgb - MEAN) / STD
        features = self.encoder({"image": np.ascontiguousarray(tensor.transpose(2, 0, 1)[None])})[0]
        return features, width, height

    def candidates(self, encoded, points):
        features, width, height = encoded
        coords = np.array([[[x * width, y * height] for x, y, _ in points]], dtype=np.float32)
        labels = np.array([[label for _, _, label in points]], dtype=np.float32)
        scores, masks = self.decoder({"image_embeddings": features, "point_coords": coords, "point_labels": labels})
        return scores[0], masks[0]

    def prompted(self, encoded, points):
        scores, masks = self.candidates(encoded, points)
        _, width, height = encoded
        best_score, best_mask = -np.inf, None
        for confidence, logits in zip(scores, masks):
            # Prefer masks that honor the user's sampled keep/remove points.
            h, w = logits.shape
            values = [logits[min(h - 1, int(y * height * h / ENCODER_SIZE)),
                             min(w - 1, int(x * width * w / ENCODER_SIZE))] > 0
                      for x, y, _ in points]
            agreement = np.mean([value == bool(point[2]) for value, point in zip(values, points)])
            score = confidence + agreement
            if score > best_score:
                best_score, best_mask = score, logits
        if best_mask is None:
            raise ValueError("could not refine foreground")
        return best_mask


def mask_image(logits, encoded, size):
    _, width, height = encoded
    if not np.isfinite(logits).all():
        raise ValueError("model returned an invalid mask")
    mask = Image.fromarray(logits).resize((ENCODER_SIZE, ENCODER_SIZE), Image.Resampling.BILINEAR)
    mask = mask.crop((0, 0, width, height)).resize(size, Image.Resampling.BILINEAR)
    return Image.fromarray((np.asarray(mask) > 0).astype(np.uint8) * 255)
