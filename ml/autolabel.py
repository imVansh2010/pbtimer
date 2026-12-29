"""Finds the cube's exact position in frames where its state is known from the scramble.

It guesses thousands of positions and keeps the ones where every sticker lands on its own
colour, then narrows in. Fingers only cost a sticker its vote. A frame is kept when enough
stickers agree, so wrong guesses throw themselves out.
"""
import json
import os
from pathlib import Path

import cv2
import numpy as np
import torch

REAL = Path(__file__).resolve().parent.parent / "eval" / "work" / "real"
DEVICE = "xpu" if torch.xpu.is_available() else "cpu"
W, H = 640, 360  # the size the search runs at
FOCAL = float(os.environ.get('FOCAL', 1.0)) * W
NORMALS = {"U": (0, 1, 0), "D": (0, -1, 0), "R": (1, 0, 0), "L": (-1, 0, 0), "F": (0, 0, 1), "B": (0, 0, -1)}
SOLVED = dict(U=0, D=1, F=2, B=3, R=4, L=5)  # white yellow green blue red orange, as in synth.py
# Starting colours (BGR); each setup's own are learned from its first good fits.
START = np.array([(240, 240, 240), (90, 235, 240), (90, 220, 80), (205, 110, 25), (35, 45, 215), (40, 150, 250)], np.uint8)


def state(moves):
    """54 stickers as (position, normal, colour) after some moves, starting solved."""
    stickers = []
    for face, n in NORMALS.items():
        a, b = [i for i in range(3) if n[i] == 0]
        for u in (-1, 0, 1):
            for v in (-1, 0, 1):
                p = list(n)
                p[a], p[b] = u, v
                stickers.append((np.array(p), np.array(n), SOLVED[face]))
    for move in moves.split():
        n = np.array(NORMALS[move[0]])
        turn = lambda v: n * (n @ v) - np.cross(n, v)
        for _ in range({"": 1, "2": 2, "'": 3}[move[1:]]):
            stickers = [(turn(p), turn(q), c) if p @ n == 1 else (p, q, c) for p, q, c in stickers]
    return stickers


class Model:
    def __init__(self, moves):
        stickers = state(moves)
        self.pos = np.array([p for p, _, _ in stickers], np.float32)
        self.normal = np.array([n for _, n, _ in stickers], np.float32)
        self.color = np.array([c for _, _, c in stickers])
        self.middle = self.pos + self.normal * 0.5
        u = np.roll(self.normal, 1, axis=1)
        v = np.cross(self.normal, u)
        grid = [(a, b) for a in (-0.34, 0, 0.34) for b in (-0.34, 0, 0.34)]
        self.points = np.stack([self.middle + a * u + b * v for a, b in grid], axis=1)  # 54x9x3
        # Just past each outer edge the colour should change. `beyond` holds those points.
        beyond, owner, across = [], [], []
        for i in range(54):
            for d in (u[i], -u[i], v[i], -v[i]):
                if self.pos[i] @ d > 0.5:
                    for s in (-0.25, 0.25):
                        beyond.append(self.middle[i] + d * 0.68 + np.cross(self.normal[i], d) * s)
                        owner.append(i)
                        across.append(d)
        self.beyond, self.owner, self.across = np.array(beyond, np.float32), np.array(owner), np.array(across, np.float32)


        self.tensors = [torch.tensor(np.asarray(v), device=DEVICE) for v in (
            self.points, self.middle, self.normal, self.beyond, self.across, self.color, self.owner)]


def quaternions(q):
    w, x, y, z = (q / q.norm(dim=-1, keepdim=True)).unbind(-1)
    return torch.stack([1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w),
                        1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w),
                        1 - 2 * (x * x + y * y)], dim=-1).reshape(*q.shape[:-1], 3, 3)


def place(pose):
    """pose: quaternion, centre x, centre y, cube edge in pixels. Returns rotations and centres in camera space."""
    depth = 3 * FOCAL / pose[..., 6]
    return quaternions(pose[..., :4]), torch.stack(
        [(pose[..., 4] - W / 2) * depth / FOCAL, (pose[..., 5] - H / 2) * depth / FOCAL, depth], dim=-1)


def project(R, t, points):
    """points [K,3] seen from each of N poses: [N,K,2] in search-size pixels."""
    p = points @ R.transpose(-1, -2) + t[..., None, :]
    x = p[..., 0] / p[..., 2] * FOCAL + W / 2
    return torch.stack([x, p[..., 1] / p[..., 2] * FOCAL + H / 2], dim=-1)


def facing(R, t, middle, normal):
    m = middle @ R.transpose(-1, -2) + t[..., None, :]
    return -(m * (normal @ R.transpose(-1, -2))).sum(-1) / m.norm(dim=-1)  # cosine of the viewing angle


def lookup(cost, xy, color):
    x, y = xy[..., 0].round().long(), xy[..., 1].round().long()
    inside = (x >= 0) & (x < W) & (y >= 0) & (y < H)
    at = (y.clamp(0, H - 1) * W + x.clamp(0, W - 1)) * 6 + color
    return torch.where(inside, cost.reshape(-1)[at], 0.8)


def loss(model, cost, pose):
    points, middle, normal, beyond, across, color, owner = model.tensors
    R, t = place(pose)
    seen = facing(R, t, middle, normal)
    seen = torch.where(seen < 0.12, 0, seen)
    each = lookup(cost, project(R, t, points.reshape(-1, 3)), color.repeat_interleave(9)).reshape(len(pose), 54, 9).mean(2)
    inside = (each * seen).sum(1) / seen.sum(1)
    # Where the neighbouring face is in view, the point past the edge is on that face, not beside the cube.
    hidden = facing(R, t, middle[owner] + across * 0.5, across) < 0
    weight = seen[:, owner] * hidden
    match = 1 - lookup(cost, project(R, t, beyond), color[owner])
    outside = (match * weight).sum(1) / (weight.sum(1) + 1e-3)
    # Without this it is happy to fit one face and ignore the other two, or call a white door a solved side.
    explained = ((1 - each) * seen).sum(1)
    sides = (((1 - each) * (seen > 0.2)).reshape(len(pose), 6, 9).mean(2) > 0.4).sum(1)
    return inside + 0.8 * outside - 0.06 * explained - 0.25 * (sides >= 2), each, seen


def lab(image):
    return cv2.cvtColor(image.astype(np.float32) / 255, cv2.COLOR_BGR2LAB) * (0.55, 1, 1)


def costs(image, colors, sigma=20.0):
    small = cv2.GaussianBlur(cv2.resize(image, (W, H), interpolation=cv2.INTER_AREA), (0, 0), 0.8)
    d = np.linalg.norm(lab(small)[:, :, None, None] - colors, axis=4).min(3)  # nearest of each colour's two shades
    return (1 - np.exp(-(d**2) / (2 * sigma**2))).astype(np.float32)


def fit(cost, model, seed=0, start=None):
    """Searches one frame. `start` narrows it to the neighbourhood of a known pose."""
    make = torch.Generator(DEVICE).manual_seed(seed)
    normal = lambda *n: torch.randn(*n, device=DEVICE, generator=make)
    uniform = lambda *n: torch.rand(*n, device=DEVICE, generator=make)
    first, children, islands = 40000, 1500, 6
    if start is None:
        # The strong colours give the cube away; white and yellow turn up in shirts and walls.
        heat = cv2.GaussianBlur((1 - cost[:, :, 2:]).max(2), (0, 0), 22) + 0.35 * cv2.GaussianBlur((1 - cost[:, :, :2]).max(2), (0, 0), 22)
        spots = heat.astype(np.float64).ravel() ** 4
        where = torch.tensor(np.random.default_rng(seed).choice(W * H, first, p=spots / spots.sum()), device=DEVICE)
        pose = torch.cat([normal(first, 4), torch.stack([where % W, where // W], 1).float(),
                          torch.exp(np.log(65) + uniform(first, 1) * np.log(230 / 65))], dim=1)
    else:
        pose = torch.tensor(start, device=DEVICE, dtype=torch.float32)[None].repeat(first // 8, 1)
        pose[:, :4] = pose[:, :4] / pose[:, :4].norm(dim=1, keepdim=True)
    cost = torch.tensor(cost, device=DEVICE)
    value = torch.cat([loss(model, cost, p)[0] for p in pose.split(5000)])
    # Several separate searches, so one early lucky guess can't take over.
    order = value.argsort()[: islands * 100]
    pose, value = pose[order].reshape(100, islands, 7).transpose(0, 1), value[order].reshape(100, islands).T
    for step in range(44):
        scale = 0.9**step * (1 if start is None else 0.3)
        n = max(60 - step, 10)
        keep = value.topk(n, largest=False).indices
        pose, value = pose.gather(1, keep[..., None].expand(-1, -1, 7)), value.gather(1, keep)
        pick = (uniform(islands, children // islands) * n).long()
        parent = pose.gather(1, pick[..., None].expand(-1, -1, 7))
        spread = scale * torch.where(uniform(*parent.shape[:2], 1) < 0.5, 0.3, 1.0)
        q = parent[..., :4] / parent[..., :4].norm(dim=-1, keepdim=True) + normal(*parent.shape[:2], 4) * 0.22 * spread
        at = parent[..., 4:6] + normal(*parent.shape[:2], 2) * 0.22 * spread * parent[..., 6:]
        size = (parent[..., 6:] * torch.exp(normal(*parent.shape[:2], 1) * 0.16 * spread)).clamp(55, 300)
        child = torch.cat([q, at, size], dim=-1)
        got = loss(model, cost, child.reshape(-1, 7))[0].reshape(islands, -1)
        pose, value = torch.cat([pose, child], 1), torch.cat([value, got], 1)
    best = pose.reshape(-1, 7)[value.argmin()][None]
    total, each, seen = loss(model, cost, best)
    each, seen = each[0].cpu().numpy(), seen[0].cpu().numpy()
    shown = seen > 0.2
    return {"loss": float(total), "match": float((each[shown] < 0.45).mean()), "agree": int((each[shown] < 0.45).sum()),
            "pose": best[0].tolist(), "seen": np.flatnonzero(shown).tolist(), "each": np.round(each, 2).tolist()}


def outline(pose, points):
    """Where cube points land in a 1280x720 frame."""
    R, t = place(torch.tensor([pose], device=DEVICE))
    return (project(R, t, torch.tensor(np.asarray(points, np.float32), device=DEVICE))[0] * 2).cpu().numpy()


def learned(images, models, fits, colors):
    """This setup's own colours, from the middles of stickers that already agree."""
    found = [[] for _ in range(6)]
    for image, model, f in zip(images, models, fits):
        if f["agree"] < 9 or f["loss"] > 0.3:
            continue
        small = lab(cv2.resize(image, (W, H), interpolation=cv2.INTER_AREA))
        xy = np.round(outline(f["pose"], model.middle) / 2).astype(int)
        for i in f["seen"]:
            x, y = xy[i]
            if f["each"][i] < 0.8 and 0 <= x < W and 0 <= y < H:
                found[model.color[i]].append(small[y, x])
    shades = []
    for seen, old in zip(found, colors):
        if len(seen) < 8:
            shades.append(old)
            continue
        seen = np.array(seen)
        order = np.argsort(seen[:, 0])  # split into the darker and lighter half
        shades.append([np.median(half, axis=0) for half in np.array_split(seen[order], 2)])
    return np.array(shades)


def start_colors():
    return np.repeat(lab(START[None])[0][:, None], 2, axis=1)


def read(row):
    return cv2.imread(str(REAL / f"{row['name']}.jpg"))


def fit_all(rows, colors, seeds=1):
    done = []
    for row in rows:
        cost, model = costs(read(row), colors[row["setup"]]), Model(row["moves"])
        done.append({**row, **min((fit(cost, model, seed) for seed in range(seeds)), key=lambda f: f["loss"])})
    return done


def learn_colors(rows, rounds=3):
    """Each setup's colours, from a few frames showing a scramble."""
    colors = {}
    for s in sorted({r["setup"] for r in rows}):
        colors[s] = start_colors()
        picks = [r for r in rows if r["setup"] == s and r["kind"] == "show" and r["moves"]][2::6][:9]
        for _ in range(rounds):
            fits = fit_all(picks, colors)
            colors[s] = learned([read(f) for f in fits], [Model(f["moves"]) for f in fits], fits, colors[s])
    return colors


def main():
    rows = json.loads((REAL / "frames.json").read_text(encoding="utf-8"))
    # A solved side is one flat colour, so a cube half the size fits inside it just as well. Skip those.
    rows = [r for r in rows if r["moves"]]
    saved = REAL / "colors.json"
    if not saved.exists():
        saved.write_text(json.dumps({s: c.tolist() for s, c in learn_colors(rows).items()}), encoding="utf-8")
    colors = {int(s): np.array(c) for s, c in json.loads(saved.read_text(encoding="utf-8")).items()}
    done = []
    for i, row in enumerate(rows):
        done += fit_all([row], colors, seeds=2)
        if i % 50 == 49:
            print(i + 1, "frames,", sum(f["match"] >= 0.8 for f in done), "good", flush=True)
            (REAL / "fits.json").write_text(json.dumps(done), encoding="utf-8")
    (REAL / "fits.json").write_text(json.dumps(done), encoding="utf-8")


if __name__ == "__main__":
    main()
