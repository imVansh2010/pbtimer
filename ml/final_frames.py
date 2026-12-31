"""Saves frames from the final test video for labelling. Never train on it or tune against it.

    python ml/final_frames.py "C:/Users/me/Pictures/Camera Roll" "C:/Users/me/Downloads/pbtimer-2026-12-28.txt"

Inspection frames are labelled from the scramble. Mid-solve frames are only saved, to be marked by
eye. Neither step runs the models, so their mistakes can't leak into the answers.
"""
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path

import cv2
import numpy as np

import autolabel as auto
import grab_frames
import real_data
import score
import synth

OUT = grab_frames.ROOT / "eval" / "work" / "final"
VIDEO = "WIN_20261228_16_35_26_Pro.mp4"
INSPECTION, SOLVING = 14, 9  # frames per solve
CLOCK = 1.0  # the video starts about this many seconds after the time in its name
# Two scrambles went slightly wrong. Of every one-move slip, only these match the stickers in view.
SLIPS = {
    1: ("L2 F' U2 B2", "L2 F' B2"),  # skipped U2
    2: ("R' L' F2 U", "R L' F2 U"),  # R for the first move, not R'
}
# A darker and a lighter shade of each color (BGR), sampled by hand from one still frame per solve.
SHADES = np.array([
    [(222, 236, 184), (252, 252, 254)],  # white
    [(183, 252, 253), (207, 253, 253)],  # yellow
    [(103, 204, 16), (130, 250, 19)],  # green
    [(187, 118, 22), (245, 157, 11)],  # blue
    [(34, 72, 185), (75, 110, 250)],  # red
    [(55, 149, 240), (136, 231, 253)],  # orange
], np.uint8)


# A pale fingernail passed for a white sticker here: frame, then its place on the front face.
FINGERNAILS = {"inspection1_011.98": 8, "inspection1_012.13": 8, "inspection1_012.88": 8}


def unmark(label, spot):
    """Stops one front sticker from being scored."""
    at = score.cells(np.array(label["corners"])[list(synth.FACE_CORNERS["front"])])[spot]
    for face in label["faces"]:
        away = np.linalg.norm(score.cells(face["quad"]) - at, axis=1)
        if away.min() < 6:
            face["ids"][away.argmin()] = -100


def save(job):
    """Saves the sharpest frame near each moment, named by its time.

    Always seek this video by time. The webcam slowed down in dim light, so frame numbers land seconds away.
    """
    path, solve, moves, kind, wanted = job
    video, rows = cv2.VideoCapture(str(path)), []
    for t in wanted:
        video.set(cv2.CAP_PROP_POS_MSEC, t * 1000)
        best = (-1, None, 0)
        for _ in range(6):
            ok, frame = video.read()
            if not ok:
                break
            sharp = cv2.Laplacian(cv2.cvtColor(frame[200:, 300:1700], cv2.COLOR_BGR2GRAY), cv2.CV_64F).var()
            if sharp > best[0]:
                best = (sharp, frame, video.get(cv2.CAP_PROP_POS_MSEC) / 1000)
        if best[1] is None:
            continue
        name = f"{kind}{solve}_{best[2]:06.2f}"
        cv2.imwrite(str(OUT / f"{name}.jpg"), cv2.resize(best[1], (1280, 720), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 96])
        rows.append({"name": name, "setup": 5, "solve": solve, "kind": kind, "moves": moves if kind == "inspection" else ""})
    return rows


def save_still(job):
    """Splits a solve into equal stretches and saves the stillest frame of each. Mid-turn stickers have no right answer."""
    path, solve, start, end = job
    video = cv2.VideoCapture(str(path))
    video.set(cv2.CAP_PROP_POS_MSEC, start * 1000)
    times, moved, pictures, before = [], [], [], None
    while video.get(cv2.CAP_PROP_POS_MSEC) / 1000 < end:
        ok, frame = video.read()
        if not ok:
            break
        small = cv2.GaussianBlur(cv2.resize(frame, (320, 180), interpolation=cv2.INTER_AREA), (0, 0), 1)
        times.append(video.get(cv2.CAP_PROP_POS_MSEC) / 1000)
        moved.append(255.0 if before is None else np.percentile(cv2.absdiff(small, before), 97))
        # Kept as it is, because seeking back to a time can land a few frames off.
        pictures.append(cv2.imencode(".jpg", cv2.resize(frame, (1280, 720), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 96])[1])
        before = small
    # Still on both sides, so the frame isn't the start or end of a turn.
    moved = np.maximum(moved, [*moved[1:], 255.0])
    rows = []
    for part in np.array_split(np.arange(len(times)), SOLVING):
        pick = part[moved[part].argmin()]
        name = f"mid{solve}_{times[pick]:06.2f}"
        (OUT / f"{name}.jpg").write_bytes(pictures[pick].tobytes())
        rows.append({"name": name, "setup": 5, "solve": solve, "kind": "mid", "moves": ""})
    return rows


def main():
    path, log = Path(sys.argv[1]) / VIDEO, Path(sys.argv[2]).read_text(encoding="utf-8")
    OUT.mkdir(parents=True, exist_ok=True)
    began = datetime.strptime(VIDEO[4:21], "%Y%m%d_%H_%M_%S").timestamp()
    video = cv2.VideoCapture(str(path))
    length = video.get(cv2.CAP_PROP_FRAME_COUNT) / video.get(cv2.CAP_PROP_FPS)
    solves = [s for s in grab_frames.timed_solves(log) if 0 < s[0] - began < length]
    jobs, still = [], []
    for i, (stop, took, moves) in enumerate(solves, 1):
        start = stop - began - took - CLOCK
        if i in SLIPS:
            assert SLIPS[i][0] in moves
            moves = moves.replace(*SLIPS[i])
        jobs.append((path, i, moves, "inspection", np.linspace(max(start - 7, 0), start - 0.4, INSPECTION)))
        still.append((path, i, start + 0.4, start + took - 0.8))
    with ThreadPoolExecutor(4) as pool:
        rows = [row for part in [*pool.map(save, jobs), *pool.map(save_still, still)] for row in part]
    (OUT / "frames.json").write_text(json.dumps(rows, indent=1), encoding="utf-8")

    auto.REAL = OUT
    known = [r for r in rows if r["moves"]]
    colors = np.array([auto.lab(pair[None])[0] for pair in SHADES])
    fits = auto.fit_all(known, {5: colors}, seeds=2)
    (OUT / "fits.json").write_text(json.dumps(fits), encoding="utf-8")
    labels = [x for x in map(real_data.label, fits) if x]
    for x in labels:
        if x["name"] in FINGERNAILS:
            unmark(x, FINGERNAILS[x["name"]])
    (OUT / "labels.json").write_text(json.dumps(labels), encoding="utf-8")
    print(f"{len(solves)} solves, {len(known)} inspection frames, {len(labels)} labelled, {len(rows) - len(known)} mid-solve frames")


if __name__ == "__main__":
    main()
