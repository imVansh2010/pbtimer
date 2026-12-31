"""Builds a page for checking the final test's labels: eval/work/final/check.html.

Each picture has the cube's outline and, beside it, the colors marked for its top and front.
"""
import base64
import json

import cv2
import numpy as np

import evaluate
import real_data
import score
import synth
from final_frames import OUT

FILL = {"w": (255, 255, 255), "y": (60, 235, 250), "g": (70, 190, 60), "b": (220, 110, 20), "r": (40, 40, 210), "o": (30, 140, 255), "-": (70, 70, 70), "x": (170, 120, 170)}
PAGE = (
    real_data.PAGE.replace('"bad"', '"final-bad"')  # keeps these marks apart from the training frames'
    .replace("bad-labels.json", "final-bad-labels.json")
    .replace("minmax(300px,1fr)", "minmax(520px,1fr)")
    .replace(
        "Click any picture where the pink lines don't follow the cube's edges. Fingers over the cube are fine.",
        "Click a picture if the pink outline is off or a letter is wrong. Gray - isn't scored. Purple x means a finger covers most of that sticker, so click if you can see its color.",
    )
)


def picture(image, corners, truth):
    image = image.copy()
    for order in synth.FACE_CORNERS.values():
        for a, b in zip(order, (*order[1:], order[0])):
            if not np.isnan(corners[[a, b]]).any():
                cv2.line(image, *(tuple(map(int, corners[i])) for i in (a, b)), (255, 0, 255), 2, cv2.LINE_AA)
    x, y = np.nanmean(corners[:4], axis=0)
    x, y = int(np.clip(x - 240, 0, 800)), int(np.clip(y - 150, 0, 360))
    side = np.zeros((360, 160, 3), np.uint8)
    for down, face in ((30, "top"), (205, "front")):
        cv2.putText(side, face, (12, down - 8), 0, 0.5, (220, 220, 220), 1, cv2.LINE_AA)
        for i in range(9):
            id = truth.get(face, [-100] * 9)[i]
            letter = evaluate.LETTERS[id] if 0 <= id < synth.COVERED else "x" if id == synth.COVERED else "-"
            left, top = 12 + i % 3 * 46, down + i // 3 * 46
            cv2.rectangle(side, (left, top), (left + 42, top + 42), FILL[letter], -1)
            cv2.putText(side, letter, (left + 13, top + 28), 0, 0.7, (0, 0, 0), 2, cv2.LINE_AA)
    return np.hstack([image[y : y + 360, x : x + 480], side])


def mid_solve():
    for name, item in json.loads((score.ROOT / "eval" / "final_mid.json").read_text(encoding="utf-8")).items():
        corners = np.array([c or (np.nan, np.nan) for c in item["corners"]], float)
        yield name, cv2.imread(str(OUT / f"{name}.jpg")), corners, score.letters(item)


def main():
    items = [
        [name, base64.b64encode(cv2.imencode(".jpg", picture(*rest), [cv2.IMWRITE_JPEG_QUALITY, 88])[1]).decode()]
        for name, *rest in [*mid_solve(), *score.labelled(OUT, 5)]
    ]
    (OUT / "check.html").write_text(PAGE.replace("ITEMS", json.dumps(items)), encoding="utf-8")
    print(len(items), "pictures")


if __name__ == "__main__":
    main()
