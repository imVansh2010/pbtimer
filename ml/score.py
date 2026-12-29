"""Scores weights in runs/ on real frames they were not trained on.

    python ml/score.py corners_try faces_try2 4     the names in runs/, then the setup that was held out

Also scores the 2026-12-26 recording, which no training run uses.
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np
import torch

import evaluate
import model
import shape
import synth

ROOT = Path(__file__).resolve().parent.parent
REAL = ROOT / "eval" / "work" / "real"
DEC26 = ROOT / "eval" / "work" / "dec26"
SCALE = 1280 / synth.WIDTH


def cells(quad):
    """Image positions of a face's nine stickers, row by row."""
    unit = np.array([(0, 0), (1, 0), (1, 1), (0, 1)], np.float32)
    grid = np.array([[((c + 0.5) / 3, (r + 0.5) / 3) for r in range(3) for c in range(3)]], np.float32)
    return cv2.perspectiveTransform(grid, cv2.getPerspectiveTransform(unit, np.asarray(quad, np.float32)))[0]


def labelled(folder, setup):
    for item in json.loads((folder / "labels.json").read_text(encoding="utf-8")):
        if item["setup"] != setup or not item["corners"]:
            continue
        corners = np.array(item["corners"])
        truth = {}
        for name, order in synth.FACE_CORNERS.items():
            at = cells(corners[list(order)])
            for face in item["faces"]:
                own = cells(face["quad"])
                near = np.linalg.norm(at[:, None] - own[None], axis=2)
                if near.min(1).max() < 6:  # the same face, perhaps listed another way round
                    truth[name] = [face["ids"][i] for i in near.argmin(1)]
        yield item["name"], cv2.imread(str(folder / f"{item['name']}.jpg")), corners, truth


def letters(item):
    return {n: [evaluate.LETTERS.find(l) if l != "-" else -100 for l in item[n]] for n in ("top", "front")}


def mid_solve():
    for name, item in json.loads((ROOT / "eval" / "mid_solve.json").read_text(encoding="utf-8")).items():
        corners = np.array([c or (np.nan, np.nan) for c in item["corners"]])
        yield name, cv2.imread(str(DEC26 / f"{name}.jpg")), corners, letters(item)


def december_26():
    video = cv2.VideoCapture(str(ROOT / "eval" / "clips" / "session1.mp4"))
    for item in json.loads((ROOT / "eval" / "real.json").read_text(encoding="utf-8"))["frames"]:
        video.set(cv2.CAP_PROP_POS_FRAMES, item["frame"])
        corners = np.array([c or (np.nan, np.nan) for c in item["corners"]])
        yield item["name"], cv2.resize(video.read()[1], (1280, 720), interpolation=cv2.INTER_AREA), corners, letters(item)


def score(title, frames, corners_net, faces_net):
    misses, tally, sure = [], {"model corners": [0, 0], "repaired corners": [0, 0], "true corners": [0, 0]}, []
    unsure = wrong = guessed = hidden = 0  # with the model's own corners
    for _, image, corners, truth in frames:
        small = cv2.resize(image, (synth.WIDTH, synth.HEIGHT), interpolation=cv2.INTER_AREA)
        with torch.no_grad():
            heat = corners_net(torch.tensor(evaluate.to_input([small])))[0].numpy()
        found = [evaluate.peak(h) for h in heat]
        points = np.array([p for p, _ in found]) * SCALE
        inside = ~np.isnan(corners[:, 0]) & (corners > 0).all(1) & (corners[:, 0] < 1280) & (corners[:, 1] < 720)
        # The far edge of the top face, or the near one when a far corner is hidden.
        edge = np.linalg.norm(corners[1] - corners[0])
        if np.isnan(edge):
            edge = np.linalg.norm(corners[2] - corners[3])
        if np.isnan(edge):
            edge = np.linalg.norm(corners[1] - corners[2])
        misses += list(np.linalg.norm(points - corners, axis=1)[inside] / edge)
        sure += [c for _, c in found]
        repaired, _ = shape.repair(points, [c for _, c in found], 1280)
        for kind, use in (("model corners", points), ("repaired corners", repaired), ("true corners", corners)):
            for name, ids in truth.items():
                quad = use[list(synth.FACE_CORNERS[name])]
                if np.isnan(quad).any():
                    continue
                with torch.no_grad():
                    read = faces_net(torch.tensor(evaluate.to_input([synth.flatten(small, quad / SCALE)])))[0].argmax(1).numpy()
                for got, want in zip(read, ids):
                    if 0 <= want < synth.COVERED:
                        tally[kind][0] += got == want
                        tally[kind][1] += 1
                    if kind == "model corners":
                        unsure += 0 <= want < synth.COVERED and got == synth.COVERED
                        wrong += 0 <= want < synth.COVERED and got not in (want, synth.COVERED)
                        hidden += want == synth.COVERED
                        guessed += want == synth.COVERED and got != synth.COVERED
    misses = np.array(misses)
    print(f"{title}: {len(sure) // 6} frames, median miss {np.median(misses) * 100:.0f}%, {(misses < 0.12).mean() * 100:.0f}% of corners within 12%; "
          + "; ".join(f"stickers with {k} {a}/{b} = {a / max(b, 1) * 100:.0f}%" for k, (a, b) in tally.items())
          + f"; called covered {unsure}, wrong colour {wrong}; guessed at {guessed} of {hidden} hidden stickers")


def main():
    nets = []
    for kind, name in ((model.CornerNet, sys.argv[1]), (model.FaceNet, sys.argv[2])):
        net = kind()
        net.load_state_dict(torch.load(ROOT / "ml" / "runs" / f"{name}.pt", map_location="cpu"))
        nets.append(net.eval())
    score(f"held-out setup {sys.argv[3]}", labelled(REAL, int(sys.argv[3])), *nets)
    score("26 December, first 10 frames", december_26(), *nets)
    score("26 December, inspection", labelled(DEC26, 0), *nets)
    score("26 December, mid-solve", mid_solve(), *nets)


if __name__ == "__main__":
    main()
