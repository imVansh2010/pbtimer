"""Adds each solve's scramble and official time from a pbtimer backup to eval/labels.json.

    python ml/add_scrambles.py BACKUP.json "2026-12-26T17:04:46.6"

The second argument is the local time the recording started. A solve is saved when
the timer stops, so it belongs to the label whose timerStop is nearest. Only
`scramble` and `timerMs` are written, so hand corrections to the marks survive.
"""
import json
import sys
from datetime import datetime
from pathlib import Path

TOLERANCE_S = 2.0

backup_path, started = sys.argv[1], datetime.fromisoformat(sys.argv[2]).timestamp()
labels_path = Path(__file__).resolve().parent.parent / "eval" / "labels.json"
labels = json.loads(labels_path.read_text(encoding="utf-8"))
backup = json.loads(Path(backup_path).read_text(encoding="utf-8"))
saved = [(s["date"] / 1000 - started, s) for s in backup["solves"] if s["puzzle"] == "333"]

for label in labels["solves"]:
    gap, solve = min(((abs(at - label["timerStop"]), s) for at, s in saved), key=lambda x: x[0])
    if gap > TOLERANCE_S:
        label["scramble"] = label["timerMs"] = None
        print(f"solve {label['id']}: not in the backup")
        continue
    label["scramble"], label["timerMs"] = solve["scramble"], round(solve["ms"])
    marked = label["timerStop"] - label["timerStart"]
    print(f"solve {label['id']}: matched within {gap:.1f}s, marks are {marked - solve['ms'] / 1000:+.2f}s off its time")

labels_path.write_text(json.dumps(labels, indent=2) + "\n", encoding="utf-8")
