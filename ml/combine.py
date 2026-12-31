"""Combines a frame with the ones around it, so a finger has to stay put to hide a sticker.

Only frames showing the same thing count. Walking out from the middle frame, the first one that
names any sticker differently ends the walk, since that usually means a turn has started. A turn
can also hide under the fingers, so stickers the middle frame couldn't see are checked too.
"""
import numpy as np

import synth

REACH = 8  # frames to look at on each side, about a quarter second at 30 fps
MIN_SHARED = 6  # stickers both frames must name before they can be compared
# A color needs this much of the evidence, averaged over the frames, or the sticker stays "covered".
# Going lower names more visible stickers, but wrong guesses at hidden ones climb fast.
ENOUGH = 0.2


def walk(middle, side):
    """The frames on one side that match, and every sticker named so far (18 ids)."""
    kept, named = [], middle.argmax(1)
    for logits in side:
        read = logits.argmax(1)
        both = (read != synth.COVERED) & (named != synth.COVERED)
        if both.sum() < MIN_SHARED or (read != named)[both].any():
            break
        kept.append(logits)
        named = np.where(named == synth.COVERED, read, named)
    return kept, named


def combine(middle, before, after):
    """18 color ids for the middle frame. All are logits; `before` and `after` run outward from the middle."""
    (earlier, was), (later, became) = walk(middle, before), walk(middle, after)
    logits = np.array([middle, *earlier, *later])
    odds = np.exp(logits - logits.max(2, keepdims=True))
    colors = (odds / odds.sum(2, keepdims=True))[:, :, : synth.COVERED].mean(0)
    # The two sides can only disagree where the middle frame saw nothing, and then there is no telling which is right.
    unclear = (was != became) & (was != synth.COVERED) & (became != synth.COVERED)
    return np.where((colors.max(1) >= ENOUGH) & ~unclear, colors.argmax(1), synth.COVERED)
