"""Builds a bigger test set from the 2026-12-26 recording. Never train on it.

Saves two groups of frames to eval/work/dec26/: inspection frames, labelled from the scramble
like the training frames, and the mid-solve frames marked by hand in eval/mid_solve.json.
"""
import json
from pathlib import Path

import cv2
import numpy as np

import autolabel as auto
import real_data
import score
import synth

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "eval" / "work" / "dec26"


def sharpest(video, fps, start, span=0.2):
    video.set(cv2.CAP_PROP_POS_FRAMES, round(start * fps))
    best = (-1, None, 0)
    for i in range(round(span * fps)):
        ok, frame = video.read()
        if not ok:
            break
        sharp = cv2.Laplacian(cv2.cvtColor(frame[200:, 300:1700], cv2.COLOR_BGR2GRAY), cv2.CV_64F).var()
        if sharp > best[0]:
            best = (sharp, frame, round(start * fps) + i)
    return best[1], best[2]


def hand_colors():
    """This video is so washed out that the usual starting colours fail, so use the hand-marked stickers."""
    found = [[] for _ in range(6)]
    for _, image, corners, truth in score.december_26():
        small = auto.lab(cv2.resize(image, (auto.W, auto.H), interpolation=cv2.INTER_AREA))
        for face, ids in truth.items():
            quad = corners[list(synth.FACE_CORNERS[face])]
            if np.isnan(quad).any():
                continue
            for (x, y), i in zip(score.cells(quad) / 2, ids):
                if 0 <= i < 6 and 0 <= x < auto.W and 0 <= y < auto.H:
                    found[i].append(small[int(y), int(x)])
    # Two shades each, from the darker and lighter halves.
    return np.array([[np.median(half, axis=0) for half in np.array_split(sorted(f, key=lambda c: c[0]), 2)] for f in found])


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    video = cv2.VideoCapture(str(ROOT / "eval" / "clips" / "session1.mp4"))
    fps, rows = video.get(cv2.CAP_PROP_FPS), []
    for solve in json.loads((ROOT / "eval" / "labels.json").read_text(encoding="utf-8"))["solves"]:
        if not solve["scramble"]:
            continue
        for k in range(14):
            t = solve["timerStart"] - 4.9 + 0.35 * k
            frame, number = sharpest(video, fps, t)
            name = f"inspection{solve['id']}_{number / fps:06.2f}"
            cv2.imwrite(str(OUT / f"{name}.jpg"), cv2.resize(frame, (1280, 720), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 96])
            rows.append({"name": name, "setup": 0, "solve": solve["id"], "kind": "inspection", "moves": solve["scramble"]})
    (OUT / "frames.json").write_text(json.dumps(rows, indent=1), encoding="utf-8")
    for name in json.loads((ROOT / "eval" / "mid_solve.json").read_text(encoding="utf-8")):
        video.set(cv2.CAP_PROP_POS_FRAMES, round(float(name.split("_")[1]) * fps))
        cv2.imwrite(str(OUT / f"{name}.jpg"), cv2.resize(video.read()[1], (1280, 720), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 96])
    auto.REAL = OUT
    fits = auto.fit_all(rows, {0: hand_colors()}, seeds=2)
    (OUT / "fits.json").write_text(json.dumps(fits), encoding="utf-8")
    labels = [x for x in map(real_data.label, fits) if x]
    (OUT / "labels.json").write_text(json.dumps(labels), encoding="utf-8")
    print(len(rows), "inspection frames,", len(labels), "labelled")


if __name__ == "__main__":
    main()
