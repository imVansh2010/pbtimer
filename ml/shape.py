"""Uses the cube's shape to repair a corner the model put in the wrong place.

A cube is rigid, so any four corners say where the other two must be. This tries every group
of four or more, keeps the cube that agrees with the most corners, and moves only the ones
that don't fit it.
"""
import itertools

import cv2
import numpy as np

# The six keypoints on a cube of side 3, in synth.py's order: x right, y down, z away from the viewer.
CUBE = np.array([(-1.5, -1.5, 1.5), (1.5, -1.5, 1.5), (1.5, -1.5, -1.5), (-1.5, -1.5, -1.5), (1.5, 1.5, -1.5), (-1.5, 1.5, -1.5)])
GROUPS = [list(g) for n in (4, 5, 6) for g in itertools.combinations(range(6), n)]
TOLERANCE = 0.12  # of the cube's width, the same line score.py draws between right and wrong


def fit(points, group, camera):
    """Where all six corners would be for the cube that best matches `group`."""
    try:
        found, turn, move = cv2.solvePnP(CUBE[group], points[group], camera, None, flags=cv2.SOLVEPNP_SQPNP)
    except cv2.error:  # the points are almost on top of each other, as when no cube is in view
        return None
    if not found or move[2, 0] < 3:
        return None
    placed = CUBE @ cv2.Rodrigues(turn)[0].T + move[:, 0]
    # The top and front must face the camera, or this is the cube seen inside out.
    top, front = placed[[0, 1, 2, 3]].mean(0), placed[[3, 2, 4, 5]].mean(0)
    if top @ (top - move[:, 0]) >= 0 or front @ (front - move[:, 0]) >= 0:
        return None
    seen = placed @ camera.T
    return seen[:, :2] / seen[:, 2:]


def repair(points, sure, width):
    """points: 6x2 in an image `width` pixels wide; sure: the model's confidence in each. Returns (points, moved)."""
    points = np.asarray(points, np.float64)
    camera = np.array([[width, 0, width / 2], [0, width, width * 9 / 32], [0, 0, 1]], np.float64)
    best = None
    for group in GROUPS:
        cube = fit(points, group, camera)
        if cube is None:
            continue
        size = np.linalg.norm(cube[2] - cube[3])
        miss = np.linalg.norm(cube - points, axis=1) / max(size, 1)
        cost = (np.minimum(miss / TOLERANCE, 1) ** 2 * (0.2 + np.asarray(sure))).sum()
        if best is None or cost < best[0]:
            best = (cost, cube, miss)
    if best is None or (best[2] < TOLERANCE).sum() < 4:  # nothing agrees well enough to trust
        return points, np.zeros(6, bool)
    moved = best[2] >= TOLERANCE
    return np.where(moved[:, None], best[1], points), moved
