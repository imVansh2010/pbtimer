"""Cuts one clip per solve from the source video, using eval/labels.json.

Each clip runs from a few seconds before the start (inspection) to just after
the stop. Needs ffmpeg on PATH.
"""
import json
import subprocess
from pathlib import Path

LEAD_S = 8.0
TAIL_S = 1.5

clips = Path(__file__).resolve().parent.parent / "eval" / "clips"
labels = json.loads((clips.parent / "labels.json").read_text(encoding="utf-8"))

for solve in labels["solves"]:
    begin = solve["timerStart"] - LEAD_S
    length = solve["timerStop"] + TAIL_S - begin
    out = clips / f"solve{solve['id']}_{solve['set']}.mp4"
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-ss", f"{begin:.3f}", "-i", clips / labels["video"],
         "-t", f"{length:.3f}", "-an", "-vf", "scale=1280:720", "-crf", "20", out],
        check=True,
    )
    print(out.name, f"{length:.1f}s")
