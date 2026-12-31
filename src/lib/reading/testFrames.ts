/** Builders for tests only: a made-up solve, and what a perfect reader would see of it. */
import { applyMoves, solvedState, type CubeState } from "../cube";
import { CLASSES, COLOR_OF_FACE, COVERED, STICKERS, type Lab } from "./colors";
import type { CubeSight } from "./readCube";
import type { Look } from "./track";

const CROSS = "F R D";
const PAIRS = "U R U' R' L' U' L U' L U L'";
/** Sune, then a T perm. */
const OLL = "R U R' U R U2 R'";
const PLL = "R U R' U' R' F R2 U' R' U' R U R' F'";

const list = (moves: string) => moves.split(" ");
const inverse = (move: string) =>
  move.endsWith("2") ? move : move.endsWith("'") ? move[0]! : `${move}'`;

export const SOLUTION = [CROSS, PAIRS, OLL, PLL].flatMap(list);
/** Undoing the solution is a scramble that the solution solves. */
export const SCRAMBLE = [...SOLUTION].reverse().map(inverse).join(" ");

/** When each turn ends. Every phase after the cross starts with a pause. */
export const PAUSE = 800;
const FIRST = 500;
const GAP = 200;
export const TURNS = (() => {
  const starts = new Set([
    list(CROSS).length,
    list(CROSS + " " + PAIRS).length,
    list(CROSS + " " + PAIRS + " " + OLL).length,
  ]);
  let ms = FIRST - GAP;
  return SOLUTION.map((move, i) => {
    ms += starts.has(i) ? PAUSE : GAP;
    return { ms, move };
  });
})();

const timeAfter = (...parts: string[]) => TURNS[list(parts.join(" ")).length - 1]!.ms;
export const TIMES = {
  firstTurn: FIRST,
  cross: timeAfter(CROSS),
  f2l: timeAfter(CROSS, PAIRS),
  oll: timeAfter(CROSS, PAIRS, OLL),
  solved: TURNS.at(-1)!.ms,
};

export const scrambled = () => applyMoves(solvedState(3), SCRAMBLE)!;

/** The color ids in view: the top, then the front. */
export const inView = (state: CubeState) =>
  Array.from({ length: STICKERS }, (_, i) => COLOR_OF_FACE[state[i < 9 ? i : i + 9]!]!);

/** Logits that are sure of each of these ids. */
export function logitsFor(ids: readonly number[], sureness = 8): Float32Array {
  const out = new Float32Array(ids.length * CLASSES);
  ids.forEach((id, i) => (out[i * CLASSES + id] = sureness));
  return out;
}

/** The solve filmed at 15 fps, as a dim webcam does. Different stickers are under a finger in each frame. */
export function filmed(start = scrambled(), untilMs = TIMES.solved + 100): Look[] {
  const looks: Look[] = [];
  for (let k = 0; k * 66 <= untilMs; k += 1) {
    const ms = k * 66;
    const done = TURNS.filter((turn) => turn.ms <= ms).map((turn) => turn.move);
    const ids = inView(applyMoves(start, done.join(" "))!);
    for (const hidden of [k, k + 5, k + 11]) ids[hidden % STICKERS] = COVERED;
    looks.push({ ms, logits: logitsFor(ids) });
  }
  return looks;
}

/** Six Lab colors, far enough apart to tell. */
export const PAINT: Lab[] = Array.from({ length: COVERED }, (_, id) => [id * 40, id * 20, 0]);

const sticker = (id: number) => Float32Array.from([...(PAINT[id] ?? [500, 500, 500])]);

/** What the models would report for these stickers. */
export function sightOf(ids: readonly number[], extra: Partial<CubeSight> = {}): CubeSight {
  return {
    points: [],
    found: { points: [], sure: [] },
    agreeing: 6,
    sure: 0.9,
    logits: logitsFor(ids),
    pixels: ids.map(sticker),
    ...extra,
  };
}
