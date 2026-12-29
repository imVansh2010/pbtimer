"""Exports trained networks to public/models/ for the browser.

    python ml/export.py corners_long_3000 faces_long     the names in runs/

Both take RGB in 0..1, NCHW. `corners` returns logit heatmaps (6, 54, 96) for a
384x216 frame; `faces` returns logits (9, 7) for a flattened 96x96 face.
"""
import sys
from pathlib import Path

import torch

import model
import synth

ML = Path(__file__).resolve().parent
OUT = ML.parent / "public" / "models"
OUT.mkdir(parents=True, exist_ok=True)
if len(sys.argv) != 3:  # no defaults, so old weights can't be shipped by accident
    sys.exit("Say which weights to export, for example: python ml/export.py corners_long_3000 faces_long")

for name, run, net, shape in (
    ("corners", sys.argv[1], model.CornerNet(), (1, 3, synth.HEIGHT, synth.WIDTH)),
    ("faces", sys.argv[2], model.FaceNet(), (1, 3, synth.FACE_SIZE, synth.FACE_SIZE)),
):
    net.load_state_dict(torch.load(ML / "runs" / f"{run}.pt", map_location="cpu", weights_only=True))
    net.eval()
    path = OUT / f"{name}.onnx"
    torch.onnx.export(net, torch.zeros(shape), path, input_names=["image"], output_names=["logits"],
                      dynamic_axes={"image": {0: "batch"}, "logits": {0: "batch"}}, opset_version=17, dynamo=False)
    print(f"runs/{run}.pt -> {path.name}: {path.stat().st_size / 1e6:.1f} MB")
