"""Trains one of the two networks on rendered images, generated as it goes, mixed with real frames.

    python train.py corners --steps 20000
    python train.py faces --steps 8000
    python train.py corners --steps 2500 --real 0.33 --holdout 4 --start runs/corners_v1.pt --out corners_try

--holdout leaves one recording setup out of training so it can be scored fairly.
"""
import argparse
import json
import time
from pathlib import Path

import cv2
import numpy as np
import torch
from torch.utils.data import DataLoader, IterableDataset, get_worker_info

import model
import synth

RUNS = Path(__file__).resolve().parent / "runs"
REAL = Path(__file__).resolve().parent.parent / "eval" / "work" / "real"
FLIPPED = [1, 0, 3, 2, 5, 4]  # where each keypoint goes in a mirror image
HEAT_W, HEAT_H = synth.WIDTH // 4, synth.HEIGHT // 4


def tensor(image):
    """BGR uint8 HxWx3 to RGB uint8 3xHxW."""
    return torch.from_numpy(image[:, :, ::-1].transpose(2, 0, 1).copy())


def heatmaps(keypoints, visible, sigma=1.5):
    xs = np.arange(HEAT_W, dtype=np.float32)
    ys = np.arange(HEAT_H, dtype=np.float32)
    at = keypoints / 4 - 0.5
    gx = np.exp(-((xs - at[:, 0:1]) ** 2) / (2 * sigma**2))
    gy = np.exp(-((ys - at[:, 1:2]) ** 2) / (2 * sigma**2))
    return torch.from_numpy((gy[:, :, None] * gx[:, None, :] * visible[:, None, None]).astype(np.float32))


class Rendered(IterableDataset):
    def __init__(self, task, seed):
        self.task, self.seed = task, seed

    def __iter__(self):
        cv2.setNumThreads(0)
        info = get_worker_info()
        rng = np.random.default_rng((self.seed, info.id if info else 0))
        while True:
            image, keypoints, visible, stickers = synth.sample(rng)
            if self.task == "corners":
                yield tensor(image), heatmaps(keypoints, visible)
                continue
            for name, ids in stickers.items():
                quad = keypoints[list(synth.FACE_CORNERS[name])]
                size = np.linalg.norm(quad[1] - quad[0])
                if size < 24:
                    continue
                # The corner finder will be a little off, so train for that.
                jitter = rng.normal(0, size * 0.035, (4, 2))
                yield tensor(synth.flatten(image, quad + jitter)), torch.from_numpy(ids.astype(np.int64))


def shaken(rng, image, points):
    """A real 1280x720 frame with a random shift, zoom, tilt and exposure. Points move with it."""
    middle = points.mean(axis=0)
    angle, zoom = rng.normal(0, 9), 0.3 * np.exp(rng.normal(0, 0.22))
    warp = cv2.getRotationMatrix2D((float(middle[0]), float(middle[1])), float(angle), float(zoom))
    goal = np.clip(middle * 0.3 + rng.normal(0, 40, 2), (60, 45), (synth.WIDTH - 60, synth.HEIGHT - 40))
    warp[:, 2] += goal - middle
    if zoom < 0.5:  # avoid shimmer when shrinking
        image = cv2.GaussianBlur(image, (0, 0), 0.35 / zoom)
    image = cv2.warpAffine(image, warp, (synth.WIDTH, synth.HEIGHT), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)  # a mirrored edge could show a second cube
    light = image.astype(np.float32) * rng.uniform(0.94, 1.06, 3) * rng.uniform(0.7, 1.3)
    image = 255 * (np.clip(light, 0, 255) / 255) ** rng.uniform(0.75, 1.35)
    image = np.clip(image + rng.normal(0, rng.uniform(0, 5), image.shape), 0, 255).astype(np.uint8)
    if rng.random() < 0.25:
        image = cv2.filter2D(image, -1, synth.streak(rng, int(rng.integers(3, 9))))
    return image, points @ warp[:, :2].T + warp[:, 2]


class Mixed(Rendered):
    """Rendered samples with a share of real ones. Every real frame with no cube in it teaches "nothing here"."""

    def __init__(self, task, seed, share, holdout):
        super().__init__(task, seed)
        items = json.loads((REAL / "labels.json").read_text(encoding="utf-8"))
        items = [i for i in items if i["setup"] != holdout and (i["corners"] if task == "corners" else i["faces"])]
        self.items, self.share = items, share
        self.empty = [str(p) for p in sorted((REAL / "empty").glob("*.jpg")) if not p.name.startswith(f"s{holdout}_")]
        if not self.items or not self.empty:
            raise SystemExit("Real frames are missing. Run grab_frames.py, autolabel.py and real_data.py first.")
        print(f"real frames: {len(self.items)} labelled, {len(self.empty)} with no cube", flush=True)

    def real(self, rng):
        if self.task == "corners" and self.empty and rng.random() < 0.12:
            image = cv2.imread(self.empty[rng.integers(len(self.empty))])
            image, _ = shaken(rng, image, np.array([(500.0, 300.0), (780.0, 450.0)]))
            return tensor(image), heatmaps(np.zeros((6, 2)), np.zeros(6, np.float32))
        item = self.items[rng.integers(len(self.items))]
        image = cv2.imread(str(REAL / f"{item['name']}.jpg"))
        if self.task == "corners":
            image, points = shaken(rng, image, np.array(item["corners"]))
            if rng.random() < 0.5:
                image = image[:, ::-1]
                points = np.stack([synth.WIDTH - 1 - points[:, 0], points[:, 1]], axis=1)[FLIPPED]
            inside = (points >= 0).all(1) & (points[:, 0] < synth.WIDTH) & (points[:, 1] < synth.HEIGHT)
            return tensor(image), heatmaps(points, inside.astype(np.float32))
        face = item["faces"][rng.integers(len(item["faces"]))]
        image, quad = shaken(rng, image, np.array(face["quad"]))
        ids = np.array(face["ids"]).reshape(3, 3)
        turn = int(rng.integers(4))  # the same face, picked up another way round
        quad, ids = np.roll(quad, -turn, axis=0), np.rot90(ids, turn)
        size = np.linalg.norm(quad[1] - quad[0])
        return (tensor(synth.flatten(image, quad + rng.normal(0, size * 0.035, (4, 2)))),
                torch.from_numpy(ids.astype(np.int64).reshape(9).copy()))

    def __iter__(self):
        info = get_worker_info()
        rng = np.random.default_rng((self.seed + 100, info.id if info else 0))
        for sample in super().__iter__():
            # Real frames go in between, so no slow-to-draw image is thrown away.
            while rng.random() < self.share:
                yield self.real(rng)
            yield sample


def loss_and_score(task, logits, target):
    if task == "corners":
        # Weighted toward the few pixels on a corner, which would otherwise be drowned out.
        weight = 1 + 30 * target
        loss = torch.nn.functional.binary_cross_entropy_with_logits(logits, target, weight=weight)
        flat_t, flat_p = target.flatten(2), logits.flatten(2)
        seen = flat_t.amax(2) > 0.5
        a, b = flat_t.argmax(2), flat_p.argmax(2)
        error = torch.hypot((a % HEAT_W - b % HEAT_W).float(), (a // HEAT_W - b // HEAT_W).float()) * 4
        return loss, ((error < 8) & seen).sum().float() / seen.sum().clamp(min=1)
    loss = torch.nn.functional.cross_entropy(logits.reshape(-1, 7), target.reshape(-1), label_smoothing=0.02)
    # Not `hits[known]`: picking by a mask crashes or miscounts on the Intel GPU build.
    known = target >= 0
    return loss, ((logits.argmax(2) == target) & known).sum().float() / known.sum().clamp(min=1)


def main():
    args = argparse.ArgumentParser()
    args.add_argument("task", choices=("corners", "faces"))
    args.add_argument("--steps", type=int, default=20000)
    args.add_argument("--batch", type=int, default=0)
    args.add_argument("--workers", type=int, default=6)
    args.add_argument("--real", type=float, default=0, help="share of each batch that is real frames")
    args.add_argument("--holdout", type=int, default=0, help="a setup to keep out of training")
    args.add_argument("--start", help="weights to carry on from")
    args.add_argument("--seed", type=int, default=1, help="change it when carrying on, or the same images come round again")
    args.add_argument("--out", help="name to save under in runs/ (default: the task)")
    args = args.parse_args()
    batch = args.batch or (48 if args.task == "corners" else 192)

    device = "xpu" if torch.xpu.is_available() else "cpu"
    torch.manual_seed(0)
    net = (model.CornerNet() if args.task == "corners" else model.FaceNet()).to(device)
    if args.start:
        net.load_state_dict(torch.load(args.start, map_location=device))
    # This memory layout with half-size numbers is 2.7x faster on the Intel GPU, for the same loss.
    net = net.to(memory_format=torch.channels_last)
    out = args.out or args.task
    print(f"{args.task} on {device}: {sum(p.numel() for p in net.parameters()) / 1e6:.2f}M parameters", flush=True)
    optimiser = torch.optim.AdamW(net.parameters(), lr=2e-3, weight_decay=0.02)
    schedule = torch.optim.lr_scheduler.OneCycleLR(optimiser, 1e-3 if args.start else 3e-3, total_steps=args.steps, pct_start=0.08)
    data = Mixed(args.task, args.seed, args.real, args.holdout) if args.real else Rendered(args.task, args.seed)
    loader = DataLoader(data, batch_size=batch, num_workers=args.workers,
                        persistent_workers=True, prefetch_factor=3)
    RUNS.mkdir(exist_ok=True)

    start = mark = time.time()
    for step, (images, target) in enumerate(loader, 1):
        images = images.to(device, memory_format=torch.channels_last).float() / 255
        target = target.to(device)
        with torch.autocast(device, torch.bfloat16):
            logits = net(images)
        loss, score = loss_and_score(args.task, logits.float(), target)
        optimiser.zero_grad(set_to_none=True)
        loss.backward()
        optimiser.step()
        schedule.step()
        if step == 20:
            mark = time.time()  # skip warm-up when measuring speed
        if step % 100 == 0 or step == args.steps:
            rate = (step - 20) / (time.time() - mark)
            print(f"step {step}/{args.steps} loss {loss.item():.4f} score {score.item():.3f} "
                  f"{rate:.1f} steps/s, {(args.steps - step) / rate / 60:.0f} min left", flush=True)
        if step % 1000 == 0 or step == args.steps:
            torch.save(net.state_dict(), RUNS / f"{out}.pt")
        if step % 2000 == 0 and step < args.steps:  # copies to score while it runs
            torch.save(net.state_dict(), RUNS / f"{out}_{step}.pt")
        if step == args.steps:
            break
    print(f"done in {(time.time() - start) / 60:.1f} min")


if __name__ == "__main__":
    main()
