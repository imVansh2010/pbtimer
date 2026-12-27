"""Trains one of the two networks on rendered images, generated as it goes.

    python train.py corners --steps 20000
    python train.py faces --steps 8000
"""
import argparse
import time
from pathlib import Path

import cv2
import numpy as np
import torch
from torch.utils.data import DataLoader, IterableDataset, get_worker_info

import model
import synth

RUNS = Path(__file__).resolve().parent / "runs"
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


def loss_and_score(task, logits, target):
    if task == "corners":
        # Weighted toward the few pixels on a corner, which would otherwise be drowned out.
        weight = 1 + 30 * target
        loss = torch.nn.functional.binary_cross_entropy_with_logits(logits, target, weight=weight)
        flat_t, flat_p = target.flatten(2), logits.flatten(2)
        seen = flat_t.amax(2) > 0.5
        a, b = flat_t.argmax(2), flat_p.argmax(2)
        error = torch.hypot((a % HEAT_W - b % HEAT_W).float(), (a // HEAT_W - b // HEAT_W).float()) * 4
        return loss, ((error < 8) & seen).sum().float() / seen.sum()
    loss = torch.nn.functional.cross_entropy(logits.reshape(-1, 7), target.reshape(-1), label_smoothing=0.02)
    return loss, (logits.argmax(2) == target).float().mean()


def main():
    args = argparse.ArgumentParser()
    args.add_argument("task", choices=("corners", "faces"))
    args.add_argument("--steps", type=int, default=20000)
    args.add_argument("--batch", type=int, default=0)
    args.add_argument("--workers", type=int, default=6)
    args = args.parse_args()
    batch = args.batch or (48 if args.task == "corners" else 192)

    device = "xpu" if torch.xpu.is_available() else "cpu"
    torch.manual_seed(0)
    net = (model.CornerNet() if args.task == "corners" else model.FaceNet()).to(device)
    print(f"{args.task} on {device}: {sum(p.numel() for p in net.parameters()) / 1e6:.2f}M parameters", flush=True)
    optimiser = torch.optim.AdamW(net.parameters(), lr=2e-3, weight_decay=0.02)
    schedule = torch.optim.lr_scheduler.OneCycleLR(optimiser, 3e-3, total_steps=args.steps, pct_start=0.08)
    loader = DataLoader(Rendered(args.task, 1), batch_size=batch, num_workers=args.workers,
                        persistent_workers=True, prefetch_factor=3)
    RUNS.mkdir(exist_ok=True)

    start = mark = time.time()
    for step, (images, target) in enumerate(loader, 1):
        images = images.to(device).float() / 255
        target = target.to(device)
        logits = net(images)
        loss, score = loss_and_score(args.task, logits, target)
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
            torch.save(net.state_dict(), RUNS / f"{args.task}.pt")
        if step == args.steps:
            break
    print(f"done in {(time.time() - start) / 60:.1f} min")


if __name__ == "__main__":
    main()
