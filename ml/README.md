# Model work

Videos stay in `eval/clips/`, which git ignores. `eval/labels.json` holds times and scrambles.

```bash
uv venv --python 3.12 ml/.venv
uv pip install --python ml/.venv/Scripts/python.exe numpy opencv-python-headless onnx onnxscript onnxruntime
# Intel Arc build; use the PyTorch build that matches your GPU
uv pip install --python ml/.venv/Scripts/python.exe torch torchvision --index-url https://download.pytorch.org/whl/xpu
ml/.venv/Scripts/python.exe ml/cut_clips.py   # one clip per solve, needs ffmpeg
```

The marks were read by eye and checked by the owner. To correct them, open `ml/label.html` in a
browser and pick the video and `eval/labels.json`.

Clips 3, 6 and 8 are for testing only. Never train or tune on them.
