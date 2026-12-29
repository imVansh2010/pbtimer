"""Saves sharp frames from the 2026-12-28 recordings where the cube's state is known.

The state is known while the cube is solved, while a scramble is being shown, during
inspection, and just after a solve. The windows are loose on purpose: autolabel.py
drops frames whose stickers don't match. The final test video is left out.

    python ml/grab_frames.py "C:/Users/me/Pictures/Camera Roll" "C:/Users/me/Downloads/pbtimer-2026-12-28.txt"
"""
import json
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path

import cv2

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "eval" / "work" / "real"
# setup, video, {state: seconds}
VIDEOS = [
    (1, "WIN_20261228_15_25_24_Pro.mp4", {"solved": [(0, 41), (106, 121)], "A": [(59, 88)], "B": [(136, 172)]}),
    (1, "WIN_20261228_15_41_31_Pro.mp4", {"solved": [(0, 5), (100, 122)]}),
    (2, "WIN_20261228_15_50_18_Pro.mp4", {"solved": [(1, 33), (81, 83)], "A": [(44, 57)], "B": [(91, 98)]}),
    (3, "WIN_20261228_16_09_51_Pro.mp4", {"solved": [(0, 33)], "A": [(41, 58)], "B": [(86, 115)]}),
    (4, "WIN_20261228_16_23_07_Pro.mp4", {"solved": [(0, 8), (56, 64), (113, 122)], "A": [(19, 41)], "B": [(71, 83)]}),
]
EVERY = 0.6  # seconds
# Hands moving with no cube, so the model learns to find nothing: setup, video, start, length, frames a second.
EMPTY = [
    (1, "WIN_20261228_15_46_49_Pro.mp4", 0.3, 24, 2),
    (2, "WIN_20261228_15_50_18_Pro.mp4", 287, 26, 2),
    (3, "WIN_20261228_16_09_51_Pro.mp4", 364.5, 21, 2),
    (4, "WIN_20261228_16_23_07_Pro.mp4", 284, 7, 4),
]


def shown_scrambles():
    """{(setup, 'A'): moves}, including a missed last move found by matching the video."""
    found, setup = {}, 0
    for line in (ROOT / "eval" / "SCRAMBLES.md").read_text(encoding="utf-8").splitlines():
        if head := re.match(r"## (\d)", line):
            setup = int(head[1])
        elif (m := re.match(r"- Scramble ([AB]):(.+)", line)) and m[2].strip():
            found[setup, m[1]] = m[2].strip()
    found[4, "B"] += " F'"
    return found


def timed_solves(log):
    """(seconds since the epoch at the stop, duration, scramble) for each solve in a pbtimer log."""
    for m in re.finditer(r"^\s+\d+\s+([\d:.]+)\s+\S+\s+(\S+Z)\s+(.+?)\s*$", log, re.M):
        minutes, _, seconds = m[1].rpartition(":")
        yield datetime.fromisoformat(m[2]).timestamp(), int(minutes or 0) * 60 + float(seconds), m[3]


def grab(job):
    path, setup, windows = job
    video = cv2.VideoCapture(str(path))
    fps, rows = video.get(cv2.CAP_PROP_FPS), []
    for state, kind, start, end in windows:
        t = max(start, 0)
        while t < end:
            video.set(cv2.CAP_PROP_POS_MSEC, t * 1000)
            best = (-1, None, 0)
            for i in range(6):
                ok, frame = video.read()
                if not ok:
                    break
                sharp = cv2.Laplacian(cv2.cvtColor(frame[200:, 300:1700], cv2.COLOR_BGR2GRAY), cv2.CV_64F).var()
                if sharp > best[0]:
                    best = (sharp, frame, t + i / fps)
            if best[1] is not None:
                name = f"s{setup}_{path.stem[13:21]}_{best[2]:06.2f}"
                cv2.imwrite(str(OUT / f"{name}.jpg"), cv2.resize(best[1], (1280, 720), interpolation=cv2.INTER_AREA),
                            [cv2.IMWRITE_JPEG_QUALITY, 96])
                rows.append({"name": name, "setup": setup, "kind": kind, "moves": state})
            t += EVERY
    return rows


def grab_empty(job):
    path, setup, start, length, rate = job
    video = cv2.VideoCapture(str(path))
    for i in range(int(length * rate)):
        video.set(cv2.CAP_PROP_POS_MSEC, (start + i / rate) * 1000)
        ok, frame = video.read()
        if ok:
            cv2.imwrite(str(OUT / "empty" / f"s{setup}_{i + 1:03d}.jpg"), cv2.resize(frame, (1280, 720), interpolation=cv2.INTER_AREA),
                        [cv2.IMWRITE_JPEG_QUALITY, 96])


def main():
    folder, log = Path(sys.argv[1]), Path(sys.argv[2]).read_text(encoding="utf-8")
    (OUT / "empty").mkdir(parents=True, exist_ok=True)
    shown, solves, jobs = shown_scrambles(), list(timed_solves(log)), []
    for setup, name, states in VIDEOS:
        began = datetime.strptime(name[4:21], "%Y%m%d_%H_%M_%S").timestamp()
        length = cv2.VideoCapture(str(folder / name))
        length = length.get(cv2.CAP_PROP_FRAME_COUNT) / length.get(cv2.CAP_PROP_FPS)
        windows = [("" if state == "solved" else shown[setup, state], "show", *span) for state, spans in states.items() for span in spans]
        for stop, took, moves in solves:
            if 0 < stop - began < length:
                windows.append((moves, "inspection", stop - began - took - 9, stop - began - took - 0.2))
                windows.append(("", "finished", stop - began + 0.3, stop - began + 2.5))
        jobs.append((folder / name, setup, windows))
    with ThreadPoolExecutor(5) as pool:
        rows = [row for part in pool.map(grab, jobs) for row in part]
        list(pool.map(grab_empty, [(folder / name, setup, *rest) for setup, name, *rest in EMPTY]))
    (OUT / "frames.json").write_text(json.dumps(rows, indent=1), encoding="utf-8")
    print(len(rows), "frames")


if __name__ == "__main__":
    main()
