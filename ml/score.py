"""Scores weights in runs/ on real frames they were not trained on.

    python ml/score.py corners_try faces_try2 4     the names in runs/, then the setup that was held out
    python ml/score.py corners_v1 faces_v1 final VIDEO     the final test, never to be tuned against

Also scores the 2026-12-26 recording, which no training run uses. That one is also scored with
neighboring frames combined, which needs the video.
"""
import json
import re
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import cv2
import numpy as np
import torch

import calibrate
import combine
import evaluate
import model
import shape
import synth

ROOT = Path(__file__).resolve().parent.parent
REAL = ROOT / "eval" / "work" / "real"
DEC26 = ROOT / "eval" / "work" / "dec26"
FINAL = ROOT / "eval" / "work" / "final"
DEC26_MARKS, FINAL_MARKS = ROOT / "eval" / "mid_solve.json", ROOT / "eval" / "final_mid.json"
SCALE = 1280 / synth.WIDTH
SESSION = ROOT / "eval" / "clips" / "session1.mp4"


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


def mid_solve(marks, folder):
    for name, item in json.loads(marks.read_text(encoding="utf-8")).items():
        corners = np.array([c or (np.nan, np.nan) for c in item["corners"]])
        yield name, cv2.imread(str(folder / f"{name}.jpg")), corners, letters(item)


def december_26():
    video = cv2.VideoCapture(str(SESSION))
    for item in json.loads((ROOT / "eval" / "real.json").read_text(encoding="utf-8"))["frames"]:
        video.set(cv2.CAP_PROP_POS_FRAMES, item["frame"])
        corners = np.array([c or (np.nan, np.nan) for c in item["corners"]])
        yield item["name"], cv2.resize(video.read()[1], (1280, 720), interpolation=cv2.INTER_AREA), corners, letters(item)


def locate(small, corners_net):
    """The model's corners in a 1280x720 frame and its confidence in each."""
    with torch.no_grad():
        heat = corners_net(torch.tensor(evaluate.to_input([small])))[0].numpy()
    found = [evaluate.peak(h) for h in heat]
    return np.array([p for p, _ in found]) * SCALE, [c for _, c in found]


def read(small, quad, faces_net):
    """A face's logits, and the pixels inside its stickers."""
    face = synth.flatten(small, quad / SCALE)
    with torch.no_grad():
        return faces_net(torch.tensor(evaluate.to_input([face])))[0].numpy(), calibrate.pixels(face)


def read_cube(small, corners_net, faces_net):
    """Logits and pixels for all 18 stickers in view, top face first, using the repaired corners."""
    points, _ = shape.repair(*locate(small, corners_net), 1280)
    faces = [read(small, points[list(synth.FACE_CORNERS[name])], faces_net) for name in ("top", "front")]
    return tuple(np.concatenate(part) for part in zip(*faces))


def nearby(video, name, image, colors, nets):
    """Logits for the frames before and after a saved one, each running outward from it."""
    time = float(name.split("_")[1])
    # By time, because frame numbers land in the wrong place when the webcam's frame rate changed.
    # Even so a jump can land half a second late, so this starts well before the frame.
    video.set(cv2.CAP_PROP_POS_MSEC, max(time - 1, 0) * 1000)
    frames = []
    while len(frames) < 120 and video.get(cv2.CAP_PROP_POS_MSEC) < (time + 0.4) * 1000:
        ok, frame = video.read()
        if not ok:
            break
        # Shrunk in two steps, like the saved frames.
        frames.append(shrink(cv2.resize(frame, (1280, 720), interpolation=cv2.INTER_AREA)))
    saved = shrink(image)
    apart = [cv2.absdiff(frame, saved).mean() for frame in frames]
    middle = int(np.argmin(apart))
    if apart[middle] > 3:
        raise ValueError(f"{name} isn't where the video landed")
    near = lambda part: [calibrate.compare(*read_cube(frame, *nets), colors) for frame in part]
    return near(frames[max(middle - combine.REACH, 0) : middle][::-1]), near(frames[middle + 1 : middle + 1 + combine.REACH])


def shrink(image):
    return cv2.resize(image, (synth.WIDTH, synth.HEIGHT), interpolation=cv2.INTER_AREA)


def color_samples(folder, setup, nets):
    """What each frame with a known scramble says about the colors: (row, samples) pairs."""
    found = []
    for row in json.loads((folder / "frames.json").read_text(encoding="utf-8")):
        if row["setup"] != setup or not row["moves"]:
            continue
        logits, inside = read_cube(shrink(cv2.imread(str(folder / f"{row['name']}.jpg"))), *nets)
        found.append((row, calibrate.samples(logits, inside, calibrate.views(row["moves"]))))
    return found


def learned(found, use):
    """The colors from the frames whose row passes `use`."""
    return calibrate.learn([s for row, some in found if use(row) for s in some])


def score(title, frames, nets, colors_for, video=None):
    """frames: a function giving the frames, and its arguments. colors_for: each frame's colors, learned from others.

    Returns the report as text. Give `video` to also score with neighboring frames combined.
    """
    torch.set_num_threads(2)  # four of these run at once
    kinds = ("model corners", "repaired corners", "repaired corners and the cube's colors", "the same, over several frames", "true corners")
    misses, count = [], 0
    tally = {k: dict(right=0, total=0, unsure=0, wrong=0, guessed=0, hidden=0) for k in kinds}
    video = video and cv2.VideoCapture(str(video))
    get, *args = frames
    for name, image, corners, truth in get(*args):
        count += 1
        small, colors = shrink(image), colors_for[name]
        points, sure = locate(small, nets[0])
        inside = ~np.isnan(corners[:, 0]) & (corners > 0).all(1) & (corners[:, 0] < 1280) & (corners[:, 1] < 720)
        # The far edge of the top face, or the near one when a far corner is hidden.
        edge = np.linalg.norm(corners[1] - corners[0])
        if np.isnan(edge):
            edge = np.linalg.norm(corners[2] - corners[3])
        if np.isnan(edge):
            edge = np.linalg.norm(corners[1] - corners[2])
        misses += list(np.linalg.norm(points - corners, axis=1)[inside] / edge)
        repaired, _ = shape.repair(points, sure, 1280)

        reads = {k: {} for k in kinds}  # color ids per face
        compared = {}
        for face, order in synth.FACE_CORNERS.items():
            order = list(order)
            reads[kinds[0]][face] = read(small, points[order], nets[1])[0].argmax(1)
            logits, pixels = read(small, repaired[order], nets[1])
            reads[kinds[1]][face] = logits.argmax(1)
            compared[face] = calibrate.compare(logits, pixels, colors)
            reads[kinds[2]][face] = compared[face].argmax(1)
            if not np.isnan(corners[order]).any():
                reads[kinds[4]][face] = read(small, corners[order], nets[1])[0].argmax(1)
        if video:
            middle = np.concatenate([compared["top"], compared["front"]])
            both = combine.combine(middle, *nearby(video, name, image, colors, nets))
            reads[kinds[3]] = {"top": both[:9], "front": both[9:]}

        for kind, faces in reads.items():
            t = tally[kind]
            for face in truth.keys() & faces.keys():
                for got, want in zip(faces[face], truth[face]):
                    if 0 <= want < synth.COVERED:
                        t["total"] += 1
                        t["right" if got == want else "unsure" if got == synth.COVERED else "wrong"] += 1
                    elif want == synth.COVERED:
                        t["hidden"] += 1
                        t["guessed"] += got != synth.COVERED
    misses = np.array(misses)
    lines = [f"{title}: {count} frames, median miss {np.median(misses) * 100:.0f}%, {(misses < 0.12).mean() * 100:.0f}% of corners within 12%"]
    lines += [f"  {kind}: {t['right']}/{t['total']} = {t['right'] / t['total'] * 100:.0f}% right; called covered {t['unsure']}, "
              f"wrong color {t['wrong']}; guessed at {t['guessed']} of {t['hidden']} hidden stickers" for kind, t in tally.items() if t["total"]]
    return "\n".join(lines)


def by_solve(found):
    """Colors for a recording's inspection frames, and for its mid-solve frames, each as a function of the frame's name.

    Colors never come from the frame being scored. Mid-solve frames can use their own solve's inspection;
    inspection frames can't, so they use earlier solves. Solve 1 has none and borrows solve 2.
    """
    through = [learned(found, lambda row: row["solve"] <= n) for n in range(9)]  # from solves 1 to n
    through[0] = learned(found, lambda row: row["solve"] == 2)
    solve = lambda name: int(re.search(r"\d", name)[0])
    return (lambda name: through[solve(name) - 1]), (lambda name: through[solve(name)])


def recording(title, folder, setup, marks, video, nets):
    """Jobs for a recording's inspection and mid-solve frames, and the colors for its inspection frames."""
    found = color_samples(folder, setup, nets)
    earlier, own = by_solve(found)
    names = json.loads(marks.read_text(encoding="utf-8"))
    return [
        (f"{title}, inspection", (labelled, folder, setup), nets, {row["name"]: earlier(row["name"]) for row, _ in found}, video),
        (f"{title}, mid-solve", (mid_solve, marks, folder), nets, {name: own(name) for name in names}, video),
    ], earlier


def main():
    nets = []
    for kind, name in ((model.CornerNet, sys.argv[1]), (model.FaceNet, sys.argv[2])):
        net = kind()
        net.load_state_dict(torch.load(ROOT / "ml" / "runs" / f"{name}.pt", map_location="cpu"))
        nets.append(net.eval())
    if sys.argv[3] == "final":
        jobs, _ = recording("final test", FINAL, 5, FINAL_MARKS, Path(sys.argv[4]), nets)
    else:
        setup = int(sys.argv[3])
        ours = color_samples(REAL, setup, nets)
        others = {moves: learned(ours, lambda row: row["moves"] != moves) for moves in {row["moves"] for row, _ in ours}}
        jobs, earlier = recording("26 December", DEC26, 0, DEC26_MARKS, SESSION, nets)
        first = json.loads((ROOT / "eval" / "real.json").read_text(encoding="utf-8"))["frames"]
        jobs += [
            (f"held-out setup {setup}", (labelled, REAL, setup), nets, {row["name"]: others[row["moves"]] for row, _ in ours}),
            ("26 December, first 10 frames", (december_26,), nets, {item["name"]: earlier(item["name"]) for item in first}, SESSION),
        ]
    with ProcessPoolExecutor(len(jobs)) as pool:
        for report in pool.map(score, *zip(*[(*job, None)[:5] for job in jobs])):
            print(report, flush=True)


if __name__ == "__main__":
    main()
