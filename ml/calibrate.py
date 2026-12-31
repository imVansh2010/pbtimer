"""Learns what each color looks like on this cube in this light, then uses that to help the model.

During inspection the scramble says what every sticker should be, but not how the cube is held.
So the model's own reading is matched against all 24 ways to hold it, and when one clearly fits,
the stickers it got right become samples of each color.

Later stickers are compared pixel by pixel. Averaging a sticker first made things worse: when a
finger covers part of it, the average is part skin and looks white.
"""
from functools import lru_cache

import numpy as np

import autolabel as auto
import real_data
import synth

MIN_AGREE = 13  # of the 18 stickers in view, before a frame is trusted
MIN_LEAD = 3  # how many more must agree than for the next best way to hold it
MIN_SAMPLES = 6  # of every color, before any comparing is done
# The 2026-12-26 recording guided these two. Nearby values score about the same.
SPREAD = 12.0  # how far a pixel may sit from a color and still mostly match it
WEIGHT = 4.0  # what a perfect match adds to the model's score for that color


def pixels(face):
    """The colors inside each of a flattened face's nine stickers, leaving out the edges: 9 x pixels x 3."""
    lab, n = auto.lab(face), len(face) // 3
    edge = round(n * 0.14)
    inner = [slice(i * n + edge, (i + 1) * n - edge) for i in range(3)]
    return np.array([lab[r, c].reshape(-1, 3) for r in inner for c in inner])


@lru_cache
def views(moves):
    """The top and front, as 18 color ids, for each of the 24 ways to hold a cube after some moves."""
    at = {(*map(int, p), *map(int, n)): color for p, n, color in auto.state(moves)}
    top = [((c - 1, 1, r - 1), (0, 1, 0)) for r in range(3) for c in range(3)]
    front = [((c - 1, 1 - r, 1), (0, 0, 1)) for r in range(3) for c in range(3)]
    return np.array([[at[(*map(int, t @ p), *map(int, t @ n))] for p, n in top + front] for t in real_data.TURNS])


def held(read, options):
    """The one of `options` that clearly fits what the model read, or None."""
    agree = (options == read).sum(1)
    second, first = np.sort(agree)[-2:]
    return options[agree.argmax()] if first >= MIN_AGREE and first - second >= MIN_LEAD else None


def samples(logits, inside, options):
    """(color id, Lab) pairs from one inspection frame. logits: 18x7 and inside: 18 x pixels x 3, top face first."""
    read = logits.argmax(1)
    truth = held(read, options)
    return [] if truth is None else [(read[i], np.median(inside[i], axis=0)) for i in np.flatnonzero(read == truth)]


def learn(found):
    """The typical Lab of each color, or None until every color has been seen enough."""
    each = [[lab for color, lab in found if color == i] for i in range(synth.COVERED)]
    return None if min(map(len, each)) < MIN_SAMPLES else np.array([np.median(e, axis=0) for e in each])


def compare(logits, inside, colors):
    """The model's logits, with each color raised by how much of the sticker matches it."""
    if colors is None:
        return logits
    away = np.linalg.norm(inside[:, :, None] - colors, axis=3)
    match = np.exp(-(away**2) / (2 * SPREAD**2)) * (away == away.min(2, keepdims=True))
    raised = logits.copy()
    raised[:, : synth.COVERED] += WEIGHT * match.mean(1)  # skin matches nothing, so it adds little
    return raised
