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

    def automatic(self, encoded, box, keep, remove):
        x1, y1, x2, y2 = box
        corners = [(x1, y1, 2), (x2, y2, 3)]
        variants = [corners]
        if keep:
            variants.append(corners + keep)
        if remove:
            variants.append(corners + keep + remove)
        _, width, height = encoded
        ranked = []
        for prompts in variants:
            _, masks = self.candidates(encoded, prompts)
            for logits in masks:
                if not np.isfinite(logits).all():
                    continue
                h, w = logits.shape
                valid_h, valid_w = max(1, round(height * h / ENCODER_SIZE)), max(1, round(width * w / ENCODER_SIZE))
                visible = logits[:valid_h, :valid_w]
                mask = visible > 0
                ys, xs = np.nonzero(mask)
                if not len(xs) or not .005 <= mask.mean() <= .96:
                    continue
                expected = np.array(box)
                extent = np.array([xs.min() / valid_w, ys.min() / valid_h,
                                   (xs.max() + 1) / valid_w, (ys.max() + 1) / valid_h])
                slack = .06
                outside = ((xs / valid_w < x1 - slack) | (xs / valid_w > x2 + slack)
                           | (ys / valid_h < y1 - slack) | (ys / valid_h > y2 + slack))
                stability = np.count_nonzero(visible > 1) / max(1, np.count_nonzero(visible > -1))

                def agree(points, wanted):
                    if not points:
                        return 1.0
                    return np.mean([mask[min(valid_h - 1, int(y * valid_h)),
                                         min(valid_w - 1, int(x * valid_w))] == wanted for x, y, _ in points])

                # Rank masks by hint agreement and geometry. Weights were tuned empirically on
                # the 2026-11 phone-photo sample set (foreground hints dominate; box slack and
                # spill outside the predicted box are penalised). Change them only with that set.
                score = (1.8 * agree(keep, True) + .45 * agree(remove, False) + .45 * stability
                         - .9 * np.abs(extent - expected).sum() - 1.3 * outside.mean())
                ranked.append((score, logits))
        if not ranked:
            raise ValueError("could not find an automatic foreground")
        return max(ranked, key=lambda candidate: candidate[0])[1]


def mask_image(logits, encoded, size):
    _, width, height = encoded
    if not np.isfinite(logits).all():
        raise ValueError("model returned an invalid mask")
    mask = Image.fromarray(logits).resize((ENCODER_SIZE, ENCODER_SIZE), Image.Resampling.BILINEAR)
    mask = mask.crop((0, 0, width, height)).resize(size, Image.Resampling.BILINEAR)
    return Image.fromarray((np.asarray(mask) > 0).astype(np.uint8) * 255)
