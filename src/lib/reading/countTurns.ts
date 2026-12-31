/**
 * Counts turns the way a cuber would. The search explains what the camera saw,
 * which isn't the same thing: it splits a half turn it catches midway into two
 * quarters, wobbles when a frame is unclear, and sees U and D' done together as
 * the middle layer moving.
 */
import { applyMoves, solvedState } from "../cube";
import type { Turn } from "./track";

/** Two turns of a layer the same way, this close together, are one half turn. */
const HALF_TURN_MS = 250;
/** Nobody turns a layer and takes it back this fast, so that was the search wobbling. */
const WOBBLE_MS = 100;

/** Positions of the faces in a state. The opposite face is three further on. */
const FACE_ORDER = "URFDLB";
const opposite = (face: number) => (face + 3) % 6;
const FOLLOWS: Record<string, string> = { M: "L", E: "D", S: "F" };

/** A layer that was turned, named by its center so that rotating the cube doesn't change it. */
interface Layer {
  face: number;
  /** Clockwise quarters. */
  quarters: number;
  ms: number;
  lastMs: number;
  /** The other half of an M or S turn, which counts as one turn together with this. */
  slice: number | null;
}

/** The outer layers a move turns against the centers, as the camera sees the cube. */
function outerTurns(move: string): Array<[face: number, quarters: number]> {
  const name = move[0]!;
  const quarters = move.endsWith("2") ? 2 : move.endsWith("'") ? 3 : 1;
  if (/[xyz]/.test(name)) return [];
  const face = FACE_ORDER.indexOf(FOLLOWS[name] ?? name.toUpperCase());
  // The centers go along with a slice, so it is both outer layers going the other way.
  if (FOLLOWS[name]) {
    return [
      [face, 4 - quarters],
      [opposite(face), quarters],
    ];
  }
  // A wide turn takes the centers along too, which leaves only the far layer behind.
  return name === name.toUpperCase() ? [[face, quarters]] : [[opposite(face), quarters]];
}

/** When each turn began. Turning the whole cube doesn't count, and a half turn or an M slice counts as one. */
export function realTurns(turns: readonly Turn[]): number[] {
  let state = solvedState(3);
  let slices = 0;
  const layers: Layer[] = [];

  for (const { ms, move } of turns) {
    const slice = /[MS]/.test(move) ? (slices += 1) : null;
    for (const [seen, quarters] of outerTurns(move)) {
      const face = state[seen * 9 + 4]!;
      // Opposite layers don't affect each other, so look past one to an earlier turn of this layer.
      let at = layers.length - 1;
      if (layers[at]?.face === opposite(face)) at -= 1;
      const last = layers[at];
      const gap = last?.face === face ? ms - last.lastMs : Infinity;
      const sameWay = last?.quarters === quarters || last?.quarters === 2 || quarters === 2;
      if (last && gap <= (sameWay ? HALF_TURN_MS : WOBBLE_MS)) {
        last.quarters = (last.quarters + quarters) % 4;
        last.lastMs = ms;
        if (last.quarters === 0) layers.splice(at, 1);
      } else {
        layers.push({ face, quarters, ms, lastMs: ms, slice });
      }
    }
    state = applyMoves(state, move)!;
  }

  return layers
    .filter(({ slice }, i) => slice === null || layers[i - 1]?.slice !== slice)
    .map((layer) => layer.ms);
}
