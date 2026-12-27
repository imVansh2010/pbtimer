"""Writes eval/real.json: hand marks on frames of the three test clips.

Corners are read off 2x zoomed crops (sheet coordinates, then converted to
1280x720 frame pixels), in the order the corner model predicts them. None means
hidden. Stickers are read row by row: w y g b r o, or - where the colour can't
be told. Needs the frames written by eval_frames.py.
"""
import json
from pathlib import Path

import cv2
import numpy as np

EVAL = Path(__file__).resolve().parent.parent / "eval"

# name: (crop centre, crop cell, 6 corners in sheet pixels, top stickers, front stickers)
MARKS = {
    "test3_81.53": ((720, 290), (1, 0), [(848, 36), (1297, 64), (1368, 278), (793, 240), None, (780, 665)],
                    "w--rygyyb", "ggobb-yr-"),
    "test3_87.10": ((770, 370), (1, 1), [(915, 738), (1412, 905), (1397, 1345), (750, 1222), None, None],
                    "woggyybgy", "orr------"),
    "test3_92.37": ((790, 340), (1, 0), [(805, 10), (1322, 40), (1440, 328), (775, 290), None, None],
                    "yby-yyb-r", "oggggg---"),
    "test3_94.97": ((730, 330), (0, 1), [(82, 738), (597, 757), (683, 1083), (36, 1072), None, None],
                    "yyyyyyyyy", "ogbggg---"),
    "test6_178.59": ((890, 490), (1, 0), [(785, 172), (1135, 95), (1435, 185), (1090, 305), (1105, 715), (820, 575)],
                     "yorwbgogo", "gbyorrbgo"),
    "test6_187.47": ((750, 400), (1, 0), [(840, 68), (1340, 90), (1430, 440), (815, 430), None, None],
                     "-gyryygyy", "robggg---"),
    "test6_192.08": ((750, 390), (1, 1), [(800, 835), (1222, 778), (1385, 1110), (815, 1160), None, None],
                     "yyyyyyyyy", "ggg------"),
    "test8_225.60": ((760, 460), (0, 0), [(70, 45), (478, 27), (690, 222), (178, 268), None, (158, 685)],
                     "w--bwwbwr", "rrwob-br-"),
    "test8_230.11": ((720, 480), (0, 1), [(100, 885), (520, 818), (615, 1075), (100, 1115), None, (160, 1385)],
                     "ggroyrbgg", "yro-grb--"),
    "test8_234.04": ((765, 330), (0, 0), [(185, 38), (645, 95), (635, 460), (95, 320), None, None],
                     "-gygyyrby", "yrbggg---"),
}

labels = json.loads((EVAL / "labels.json").read_text(encoding="utf-8"))
video = cv2.VideoCapture(str(EVAL / "clips" / labels["video"]))
fps = video.get(cv2.CAP_PROP_FPS)


def frame_number(name):
    """The exact source frame, so later label edits can't move the yardstick."""
    saved = cv2.imread(str(EVAL / "work" / "frames" / f"{name}.png")).astype(np.float32)
    near = round(float(name.split("_")[1]) * fps)
    video.set(cv2.CAP_PROP_POS_FRAMES, near - 20)
    errors = {}
    for index in range(near - 20, near + 21):
        frame = cv2.resize(video.read()[1], (1280, 720), interpolation=cv2.INTER_AREA)
        errors[index] = np.abs(frame - saved).mean()
    best = min(errors, key=errors.get)
    assert errors[best] < 1, f"{name}: no matching frame ({errors[best]:.1f})"
    return best


frames = []
for name, ((cx, cy), (col, row), corners, top, front) in MARKS.items():
    x0, y0 = min(max(cx - 180, 0), 1280 - 360), min(max(cy - 180, 0), 720 - 360)
    assert len(top) == len(front) == 9, name
    frames.append(
        {
            "name": name,
            "frame": frame_number(name),
            "corners": [None if c is None else [x0 + (c[0] - col * 720) / 2, y0 + (c[1] - row * 720) / 2] for c in corners],
            "top": top,
            "front": front,
        }
    )

(EVAL / "real.json").write_text(json.dumps({"size": [1280, 720], "frames": frames}, indent=1) + "\n", encoding="utf-8")
print(len(frames), "frames,", sum((f["top"] + f["front"]).count(c) for f in frames for c in "wygbro"), "readable stickers")
