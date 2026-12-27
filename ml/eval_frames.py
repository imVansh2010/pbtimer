"""Picks sharp frames from the recording and draws them with a grid, for hand marking.

Takes the sharpest frame of each window, saves it to eval/work/frames/ and builds
sheets two frames high with 1280x720 pixel coordinates.
"""
import json
from pathlib import Path

import cv2
import numpy as np

EVAL = Path(__file__).resolve().parent.parent / "eval"
OUT = EVAL / "work" / "frames"
PER_CLIP = {"test": 8, "tune": 2}

labels = json.loads((EVAL / "labels.json").read_text(encoding="utf-8"))
video = cv2.VideoCapture(str(EVAL / "clips" / labels["video"]))
fps = video.get(cv2.CAP_PROP_FPS)
OUT.mkdir(parents=True, exist_ok=True)

names, shown = [], []
for solve in labels["solves"]:
    count = PER_CLIP[solve["set"]]
    # Spread over inspection and the solve.
    for t in np.linspace(solve["timerStart"] - 3, solve["lastTurn"], count):
        best = (-1, None, 0)
        video.set(cv2.CAP_PROP_POS_MSEC, t * 1000)
        for i in range(15):
            ok, frame = video.read()
            middle = cv2.cvtColor(frame[200:800, 500:1400], cv2.COLOR_BGR2GRAY)
            sharp = cv2.Laplacian(middle, cv2.CV_64F).var()
            if sharp > best[0]:
                best = (sharp, frame, t + i / fps)
        name = f"{solve['set']}{solve['id']}_{best[2]:.2f}"
        frame = cv2.resize(best[1], (1280, 720), interpolation=cv2.INTER_AREA)
        cv2.imwrite(str(OUT / f"{name}.png"), frame)
        names.append(name)
        view = frame.copy()
        for x in range(0, 1280, 80):
            cv2.line(view, (x, 0), (x, 8), (0, 0, 0), 1)
            cv2.putText(view, str(x), (x + 2, 18), 0, 0.4, (0, 0, 0), 1)
        for y in range(80, 720, 80):
            cv2.line(view, (0, y), (8, y), (0, 0, 0), 1)
            cv2.putText(view, str(y), (10, y + 4), 0, 0.4, (0, 0, 0), 1)
        cv2.putText(view, name, (900, 30), 0, 0.7, (255, 0, 255), 2)
        shown.append(view[0:640, 240:1200])

for i in range(0, len(shown), 4):
    rows = shown[i : i + 4] + [np.zeros_like(shown[0])] * (4 - len(shown[i : i + 4]))
    cv2.imwrite(str(OUT / f"sheet{i // 4}.jpg"), np.vstack([np.hstack(rows[:2]), np.hstack(rows[2:])]))
print(len(names), "frames,", (len(names) + 3) // 4, "sheets")
