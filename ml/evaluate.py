"""Scores the exported models on the hand-marked test frames in eval/real.json.

Uses onnxruntime, so this measures what the browser will run.
"""
import json
from pathlib import Path

import cv2
import numpy as np
import onnxruntime

import synth

ROOT = Path(__file__).resolve().parent.parent
LETTERS = "wygbro"


def session(name):
    return onnxruntime.InferenceSession(str(ROOT / "public" / "models" / f"{name}.onnx"), providers=["CPUExecutionProvider"])


def to_input(images):
    return np.stack([i[:, :, ::-1].transpose(2, 0, 1) for i in images]).astype(np.float32) / 255


def peak(heat):
    """Sub-pixel position of a heatmap's maximum, in model-input pixels, and its confidence."""
    probability = 1 / (1 + np.exp(-heat))
    y, x = np.unravel_index(probability.argmax(), probability.shape)
    ys, xs = slice(max(y - 2, 0), y + 3), slice(max(x - 2, 0), x + 3)
    patch = probability[ys, xs]
    gy, gx = np.mgrid[ys.start : ys.start + patch.shape[0], xs.start : xs.start + patch.shape[1]]
    return (np.array([(patch * gx).sum(), (patch * gy).sum()]) / patch.sum() + 0.5) * 4, probability[y, x]


def read_faces(net, image, quads):
    logits = net.run(None, {"image": to_input([synth.flatten(image, q) for q in quads])})[0]
    return [["wygbro-"[i] for i in face] for face in logits.argmax(2)]


def main():
    corners_net, faces_net = session("corners"), session("faces")
    truth = json.loads((ROOT / "eval" / "real.json").read_text(encoding="utf-8"))
    labels = json.loads((ROOT / "eval" / "labels.json").read_text(encoding="utf-8"))
    video = cv2.VideoCapture(str(ROOT / "eval" / "clips" / labels["video"]))

    errors, tally = [], {"model corners": [0, 0], "hand corners": [0, 0]}
    for item in truth["frames"]:
        video.set(cv2.CAP_PROP_POS_FRAMES, item["frame"])
        frame = cv2.resize(video.read()[1], tuple(truth["size"]), interpolation=cv2.INTER_AREA)
        small = cv2.resize(frame, (synth.WIDTH, synth.HEIGHT), interpolation=cv2.INTER_AREA)
        scale = truth["size"][0] / synth.WIDTH
        found = [peak(h) for h in corners_net.run(None, {"image": to_input([small])})[0][0]]
        predicted = np.array([p for p, _ in found])  # model-input pixels

        marked = item["corners"]
        edge = np.linalg.norm(np.subtract(marked[1], marked[0]))  # cube width, to judge misses by
        misses = [np.linalg.norm(predicted[i] * scale - c) / edge for i, c in enumerate(marked[:4])]
        errors += misses

        names = list(synth.FACE_CORNERS)
        quads = {"model corners": [predicted[list(synth.FACE_CORNERS[n])] for n in names]}
        if all(marked[i] is not None for i in range(4)):
            # Only the top face is fully marked on most frames.
            quads["hand corners"] = [np.array(marked[:4]) / scale]
        line = f"{item['name']}: corner miss {np.mean(misses) * 100:3.0f}% of an edge"
        for kind, quad in quads.items():
            for name, read in zip(names, read_faces(faces_net, small, quad)):
                for got, want in zip(read, item[name]):
                    if want in LETTERS:
                        tally[kind][0] += got == want
                        tally[kind][1] += 1
                if kind == "model corners":
                    line += f"  {name} {''.join(read)} (is {item[name]})"
        print(line)

    errors = np.array(errors)
    print(f"\ntop corners: median miss {np.median(errors) * 100:.0f}% of an edge, {(errors < 0.12).mean() * 100:.0f}% within 12%")
    for kind, (right, total) in tally.items():
        print(f"stickers with {kind}: {right}/{total} = {right / total * 100:.0f}%")


if __name__ == "__main__":
    main()
