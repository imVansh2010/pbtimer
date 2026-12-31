# Model work

Two small models: one finds the cube's corners, the other reads the stickers on a flattened face. They train on drawn cubes mixed with real frames.

Videos stay in `eval/clips/` and frames in `eval/work/`. Git ignores both. Trained weights are saved in `ml/runs/`, which git ignores too.

## Setup

```bash
uv venv --python 3.12 ml/.venv
uv pip install --python ml/.venv/Scripts/python.exe numpy opencv-python-headless onnx onnxscript onnxruntime
# Intel Arc build; use the PyTorch build that matches your GPU
uv pip install --python ml/.venv/Scripts/python.exe torch torchvision --index-url https://download.pytorch.org/whl/xpu
```

## Retraining

Run these with `ml/.venv/Scripts/python.exe`, in order. Each script's opening comment has its arguments.

1. `grab_frames.py` saves sharp frames where the cube's state is known, plus some with no cube.
2. `autolabel.py` finds the cube in each frame by matching the scramble's colors.
3. `real_data.py` keeps the good fits, and writes the labels and a page for checking them.
4. `train.py` trains one model on drawn cubes (`synth.py`) and real frames. `model.py` defines both models.
5. `shape.py` uses the cube's shape to fix a corner that is far off, `calibrate.py` compares stickers with the cube's own colors, `combine.py` joins neighboring frames, and `score.py` scores saved weights on recordings they weren't trained on.
6. `export.py` writes the weights you name to `public/models/` as ONNX.

## The final test (2026-12-28)

Never train on this one or tune against it. It was scored on 2026-12-30: 886 of 893 stickers right, up from 50 with the first models. The frames are mostly still ones, from the same room as the training videos.

`score.py corners_long_3000 faces_long final VIDEO` repeats the score.

- `final_frames.py` saves its frames and labels the inspection ones from the scrambles.
- `eval/final_mid.json` has the mid-solve frames, marked by eye.
- `check_final.py` builds a page for checking both.

## The first recording (2026-12-26)

Never train on this one. It is a test set.

- `cut_clips.py` cuts it into one clip per solve. Needs ffmpeg.
- `label.html` edits the times in `eval/labels.json`. Open it in a browser and pick the video and the JSON file.
- `add_scrambles.py` adds each solve's scramble from a pbtimer backup.
- `test_frames.py` saves the bigger test: inspection frames labelled from the scramble, and the mid-solve frames marked in `eval/mid_solve.json`.
- `eval_frames.py` and `mark_real.py` made the hand-marked stickers in `eval/real.json`.
- `evaluate.py` scores the exported ONNX models on them.
