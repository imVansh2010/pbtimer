/**
 * Combines a frame with the ones around it, so a finger has to stay put to hide
 * a sticker. Only frames showing the same thing count. Walking out from the
 * middle frame, the first one that names any sticker differently ends the walk,
 * since that usually means a turn has started. A turn can also hide under the
 * fingers, so stickers the middle frame couldn't see are checked too.
 */
import { CLASSES, COVERED, idsOf, STICKERS } from "./colors";

/** Frames to look at on each side, about a quarter second at 30 fps. */
const REACH = 8;
/** Stickers both frames must name before they can be compared. */
const MIN_SHARED = 6;
/** The share of the evidence a color needs, or the sticker stays covered. */
const ENOUGH = 0.2;

/** The matching frames on one side, and every sticker named so far. */
function walk(
  frames: readonly Float32Array[],
  reads: readonly number[][],
  from: number,
  step: 1 | -1,
) {
  const kept: number[] = [];
  const named = reads[from]!.slice();
  for (let i = from + step; i >= 0 && i < frames.length && kept.length < REACH; i += step) {
    const read = reads[i]!;
    let shared = 0;
    let clash = false;
    for (let s = 0; s < STICKERS; s += 1) {
      if (read[s] === COVERED || named[s] === COVERED) continue;
      shared += 1;
      if (read[s] !== named[s]) clash = true;
    }
    if (shared < MIN_SHARED || clash) break;
    kept.push(i);
    for (let s = 0; s < STICKERS; s += 1) if (named[s] === COVERED) named[s] = read[s]!;
  }
  return { kept, named };
}

/** What each frame shows, as 18 color ids, once its neighbors have had their say. */
export function combineFrames(frames: readonly Float32Array[]): number[][] {
  const reads = frames.map(idsOf);
  const odds = frames.map((logits) => {
    const out = new Float32Array(logits.length);
    for (let s = 0; s < logits.length; s += CLASSES) {
      const row = logits.subarray(s, s + CLASSES);
      const top = Math.max(...row);
      const parts = Array.from(row, (v) => Math.exp(v - top));
      const total = parts.reduce((a, b) => a + b, 0);
      parts.forEach((v, c) => (out[s + c] = v / total));
    }
    return out;
  });

  return frames.map((_, middle) => {
    const earlier = walk(frames, reads, middle, -1);
    const later = walk(frames, reads, middle, 1);
    const used = [middle, ...earlier.kept, ...later.kept];
    return Array.from({ length: STICKERS }, (_, s) => {
      const was = earlier.named[s]!;
      const became = later.named[s]!;
      // Only possible where the middle frame saw nothing, and then there is no telling which is right.
      if (was !== became && was !== COVERED && became !== COVERED) return COVERED;
      let best = COVERED;
      let most = 0;
      for (let c = 0; c < COVERED; c += 1) {
        const share = used.reduce((sum, i) => sum + odds[i]![s * CLASSES + c]!, 0) / used.length;
        if (share >= ENOUGH && share > most) [best, most] = [c, share];
      }
      return best;
    });
  });
}
