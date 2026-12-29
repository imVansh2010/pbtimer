"""Turns the fits from autolabel.py into training labels, plus a page for checking them.

    python ml/real_data.py              writes labels.json and check.html in eval/work/real/
    python ml/real_data.py BAD.json     the same, and keeps BAD.json as the list of flagged frames

Frames listed in eval/work/real/bad-labels.json are always left out.
"""
import base64
import itertools
import json
import sys
from pathlib import Path

import cv2
import numpy as np

import autolabel as auto
import synth

# Corners of the cube in synth.py's keypoint order, then its axes (x right, y up, z to the viewer).
CORNERS = np.array([(-1.5, 1.5, -1.5), (1.5, 1.5, -1.5), (1.5, 1.5, 1.5), (-1.5, 1.5, 1.5), (1.5, -1.5, 1.5), (-1.5, -1.5, 1.5)])
TURNS = [np.array([[s[i] * (p[i] == j) for j in range(3)] for i in range(3)])
         for p in itertools.permutations(range(3)) for s in itertools.product((-1, 1), repeat=3)]
TURNS = [t for t in TURNS if np.linalg.det(t) > 0]  # the 24 ways to pick a cube up


def rotation(pose):
    return auto.place(auto.torch.tensor([pose], device=auto.DEVICE))[0][0].cpu().numpy()


def naming(R):
    """Which face counts as "top" and which as "front": the choice with the least tilt. None if it is a toss-up."""
    best = None
    for turn in TURNS:
        # Image axes are x right, y down, z away; flip to y up, z to the viewer.
        A = np.diag([1, -1, -1]) @ R @ turn
        pitch = np.degrees(np.arcsin(np.clip(A[2, 1], -1, 1)))
        roll = np.degrees(np.arctan2(-A[0, 1], A[1, 1]))
        yaw = np.degrees(np.arctan2(-A[2, 0], A[2, 2]))
        if 12 <= pitch <= 76 and abs(yaw) <= 41 and abs(roll) <= 38 and (best is None or abs(roll) < best[0]):
            best = (abs(roll), turn)
    return None if best is None else best[1]


def label(f):
    model, each = auto.Model(f["moves"]), np.array(f["each"])
    faces, solid = [], 0
    for axis in {tuple(model.normal[i]) for i in f["seen"]}:
        mine = [i for i in f["seen"] if tuple(model.normal[i]) == axis]
        agree = (each[mine] < 0.45).sum()
        solid += agree >= 4
        if agree < 5:
            continue
        # Any two directions along the face will do, as long as the stickers follow the same order.
        n = np.array(axis)
        u = np.roll(n, 1)
        v = np.cross(n, u)
        quad = auto.outline(f["pose"], [n * 1.5 + 1.5 * (a * u + b * v) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
        ids = []
        for b, a in itertools.product((-1, 0, 1), repeat=2):
            i = next(i for i in range(54) if tuple(model.normal[i]) == axis and np.allclose(model.pos[i], n + a * u + b * v))
            # Clearly its colour, clearly covered, or too close to call (-100 is skipped in training).
            ids.append(int(model.color[i]) if each[i] < 0.45 else synth.COVERED if each[i] > 0.8 else -100)
        faces.append({"quad": quad.tolist(), "ids": ids})
    # One matching face can sit at the wrong slant. Two pin the cube down.
    if solid < 2 or f["match"] < 0.6 or f["loss"] > -0.1:
        return None
    turn = naming(rotation(f["pose"]))
    points = None if turn is None else auto.outline(f["pose"], CORNERS @ turn.T).tolist()
    return {"name": f["name"], "setup": f["setup"], "kind": f["kind"], "corners": points, "faces": faces}


PAGE = """<!doctype html><meta charset="utf-8"><title>Check cube labels</title><style>
body{margin:0;background:#000;color:#ddd;font:15px system-ui}header{position:sticky;top:0;background:#000;padding:12px 16px;border-bottom:1px solid #333;display:flex;gap:16px;align-items:center;flex-wrap:wrap}
button{font:inherit;background:#eee;color:#000;border:0;border-radius:6px;padding:10px 16px;cursor:pointer}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:6px;padding:6px}
main button{padding:0;border-radius:0;border:3px solid transparent;background:none;position:relative}main button[aria-pressed=true]{border-color:#f33}main button[aria-pressed=true] img{opacity:.35}main button:focus-visible{outline:3px solid #fff}img{width:100%;display:block}</style>
<header><button id="save">Download my marks</button><span id="count"></span><span>Click any picture where the pink lines don't follow the cube's edges. Fingers over the cube are fine.</span></header><main></main><script>
const items=ITEMS,bad=new Set(JSON.parse(localStorage.getItem("bad")||"[]")),main=document.querySelector("main");
function show(){document.querySelector("#count").textContent=bad.size+" of "+items.length+" marked bad"}
for(const [name,data] of items){const b=document.createElement("button");b.setAttribute("aria-pressed",bad.has(name));b.innerHTML='<img alt="'+name+'" src="data:image/jpeg;base64,'+data+'">';
b.onclick=()=>{bad.has(name)?bad.delete(name):bad.add(name);b.setAttribute("aria-pressed",bad.has(name));localStorage.setItem("bad",JSON.stringify([...bad]));show()};main.append(b)}
document.querySelector("#save").onclick=()=>{const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify([...bad])]));a.download="bad-labels.json";a.click()};show()</script>"""


def picture(item):
    image = cv2.imread(str(auto.REAL / f"{item['name']}.jpg"))
    for face in item["faces"]:
        cv2.polylines(image, [np.int32(face["quad"])], True, (255, 0, 255), 2, cv2.LINE_AA)
    if item["corners"]:
        p = np.int32(item["corners"])
        for quad in synth.FACE_CORNERS.values():
            cv2.polylines(image, [p[list(quad)]], True, (255, 0, 255), 2, cv2.LINE_AA)
    points = np.concatenate([np.array(f["quad"]) for f in item["faces"]] + ([np.array(item["corners"])] if item["corners"] else []))
    x, y = points.mean(0)
    x, y = int(np.clip(x - 240, 0, 800)), int(np.clip(y - 180, 0, 360))
    return cv2.resize(image[y : y + 360, x : x + 480], (400, 300), interpolation=cv2.INTER_AREA)


def main():
    kept = auto.REAL / "bad-labels.json"
    if len(sys.argv) > 1:
        kept.write_text(Path(sys.argv[1]).read_text(encoding="utf-8"), encoding="utf-8")
    flagged = set(json.loads(kept.read_text(encoding="utf-8"))) if kept.exists() else set()
    fits = json.loads((auto.REAL / "fits.json").read_text(encoding="utf-8"))
    items = [i for i in map(label, fits) if i and i["name"] not in flagged]
    print(f"leaving out {len(flagged)} flagged frames")
    (auto.REAL / "labels.json").write_text(json.dumps(items), encoding="utf-8")
    jpgs = [[i["name"], base64.b64encode(cv2.imencode(".jpg", picture(i), [cv2.IMWRITE_JPEG_QUALITY, 80])[1]).decode()] for i in items]
    (auto.REAL / "check.html").write_text(PAGE.replace("ITEMS", json.dumps(jpgs)), encoding="utf-8")
    for s in sorted({i["setup"] for i in items}):
        mine = [i for i in items if i["setup"] == s]
        print(f"setup {s}: {len(mine)} frames, {sum(i['corners'] is not None for i in mine)} with corners, {sum(len(i['faces']) for i in mine)} faces")


if __name__ == "__main__":
    main()
