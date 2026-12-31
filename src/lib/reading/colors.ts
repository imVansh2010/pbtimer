/**
 * Learns what each color looks like on this cube in this light, then uses that
 * to help the model. During inspection the scramble says what every sticker
 * should be, but not how the cube is held, so a frame's reading is matched
 * against all 24 ways to hold it.
 */
import { applyMoves, solvedState } from "../cube";

/** Color ids as the model gives them. */
export const WHITE = 0;
export const YELLOW = 1;
export const COVERED = 6;
export const CLASSES = 7;
/** Stickers in view: nine on top, then nine on the front, each row by row. */
export const STICKERS = 18;

/** The model's color id for each face of `cube.ts`, on a cube with white on top and green in front. */
export const COLOR_OF_FACE: readonly number[] = [WHITE, 4, 2, YELLOW, 5, 3];

/** Of the 18 stickers in view, how many must agree before a frame is trusted. */
export const MIN_AGREE = 13;
/** How many more must agree than for the next best way to hold it. */
const MIN_LEAD = 3;
/** Of every color, before any comparing is done. */
const MIN_SAMPLES = 6;
/** How far a pixel may sit from a color and still mostly match it. */
const SPREAD = 12;
/** What a perfect match adds to the model's score for that color. */
const WEIGHT = 4;

export type Lab = [number, number, number];

/** One color id per sticker. */
export type Read = ArrayLike<number>;

const TILTS = ["", "x", "x2", "x'", "z", "z'"];
const SPINS = ["", "y", "y2", "y'"];

/** The top and front for each of the 24 ways to hold a cube after some moves. Null for unknown notation. */
export function viewsOf(moves: string): number[][] | null {
  const state = applyMoves(solvedState(3), moves);
  if (!state) return null;
  return TILTS.flatMap((tilt) =>
    SPINS.map((spin) => {
      const held = applyMoves(state, `${tilt} ${spin}`)!;
      return [...held.subarray(0, 9), ...held.subarray(18, 27)].map((face) => COLOR_OF_FACE[face]!);
    }),
  );
}

/** Logits for 18 stickers to the most likely id of each. */
export function idsOf(logits: Float32Array): number[] {
  return Array.from({ length: logits.length / CLASSES }, (_, sticker) => {
    let best = 0;
    for (let c = 1; c < CLASSES; c += 1) {
      if (logits[sticker * CLASSES + c]! > logits[sticker * CLASSES + best]!) best = c;
    }
    return best;
  });
}

/** The way of holding the cube that clearly fits what was read, and how many stickers agree. */
export function heldAs(read: Read, views: readonly number[][]) {
  let view: number[] | null = null;
  let first = -1;
  let second = -1;
  for (const option of views) {
    const agree = option.reduce((sum, id, i) => sum + (id === read[i] ? 1 : 0), 0);
    if (agree > first) {
      [second, first, view] = [first, agree, option];
    } else if (agree > second) second = agree;
  }
  return view && first >= MIN_AGREE && first - second >= MIN_LEAD ? { view, agree: first } : null;
}

const median = (values: number[]) => {
  values.sort((a, b) => a - b);
  const half = values.length >> 1;
  return values.length % 2 ? values[half]! : (values[half - 1]! + values[half]!) / 2;
};

const labMedian = (pixels: ArrayLike<number>): Lab =>
  [0, 1, 2].map((c) =>
    median(Array.from({ length: pixels.length / 3 }, (_, i) => pixels[i * 3 + c]!)),
  ) as Lab;

/** Collects samples of each color from frames whose stickers are known. */
export class ColorSamples {
  private readonly found: Lab[][] = Array.from({ length: COVERED }, () => []);

  /** Adds the stickers a frame got right, if the scramble explains it. Says whether it did. */
  add(read: Read, pixels: Float32Array[], views: readonly number[][]): boolean {
    const held = heldAs(read, views);
    if (!held) return false;
    held.view.forEach((id, i) => {
      if (read[i] === id) this.found[id]!.push(labMedian(pixels[i]!));
    });
    return true;
  }

  /** The typical Lab of each color, or null until every color has been seen enough. */
  learned(): Lab[] | null {
    if (this.found.some((samples) => samples.length < MIN_SAMPLES)) return null;
    return this.found.map((samples) => labMedian(samples.flat()));
  }
}

/**
 * The model's logits, with each color raised by how much of the sticker matches
 * it. Compared pixel by pixel: a half-covered sticker averages out to part skin,
 * which looks white, but skin itself matches nothing.
 */
export function compareColors(
  logits: Float32Array,
  pixels: Float32Array[],
  colors: readonly Lab[] | null,
): Float32Array {
  if (!colors) return logits;
  const raised = logits.slice();
  pixels.forEach((inside, sticker) => {
    const count = inside.length / 3;
    for (let p = 0; p < inside.length; p += 3) {
      let nearest = 0;
      let least = Infinity;
      colors.forEach(([l, a, b], id) => {
        const away = (inside[p]! - l) ** 2 + (inside[p + 1]! - a) ** 2 + (inside[p + 2]! - b) ** 2;
        if (away < least) [nearest, least] = [id, away];
      });
      raised[sticker * CLASSES + nearest]! +=
        (WEIGHT * Math.exp(-least / (2 * SPREAD ** 2))) / count;
    }
  });
  return raised;
}
