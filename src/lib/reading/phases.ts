/** Turns a tracked solve into the four phases and its pauses. */
import { applyMoves, FACES, type FaceKey } from "../cube";
import { phaseProgress } from "../cubePhases";
import type { Track } from "./track";

export interface PhaseTimes {
  firstTurn: number;
  cross: number;
  f2l: number;
  oll: number;
  /** The turn that solved the cube. */
  solved: number;
  /** The side the cross was built on. */
  crossOn: FaceKey;
}

/** Turning the whole cube is part of looking at it, not of solving it. */
const isRotation = (move: string) => /^[xyz]/.test(move);

function timesFor(track: Track, crossOn: FaceKey): PhaseTimes | null {
  let state = track.start;
  let firstTurn: number | null = null;
  let cross: number | null = null;
  let f2l: number | null = null;
  let oll: number | null = null;
  for (const { ms, move } of track.turns) {
    state = applyMoves(state, move)!;
    if (!isRotation(move)) firstTurn ??= ms;
    const now = phaseProgress(state, crossOn);
    if (now.cross) cross ??= ms;
    if (now.cross && now.pairs === 4) f2l ??= ms;
    if (now.oll) oll ??= ms;
    if (now.solved && firstTurn !== null) {
      // The phases always finish in this order, so each is known by now.
      return { firstTurn, cross: cross ?? ms, f2l: f2l ?? ms, oll: oll ?? ms, solved: ms, crossOn };
    }
  }
  return null;
}

/** A solve whose first two layers finish this late wasn't solved in CFOP order. */
const LATEST_F2L = 0.92;

/** Null when the cube never got solved, or not by cross, F2L, OLL and PLL. */
export function phaseTimesOf(track: Track): PhaseTimes | null {
  // Whichever side had its first two layers done earliest is the one the cross was on.
  const best = FACES.map((face) => timesFor(track, face))
    .filter((times) => times !== null)
    .sort((a, b) => a.f2l - b.f2l || a.cross - b.cross)[0];
  if (!best) return null;
  const share = (best.f2l - best.firstTurn) / (best.solved - best.firstTurn || 1);
  return share <= LATEST_F2L ? best : null;
}

/** Gaps between turns longer than this were spent thinking or looking. */
export const PAUSE_MS = 600;

export function pausesOf(track: Track): Array<{ startMs: number; endMs: number }> {
  const turns = track.turns.filter((turn) => !isRotation(turn.move));
  return turns.slice(1).flatMap((turn, i) => {
    const startMs = turns[i]!.ms;
    return turn.ms - startMs >= PAUSE_MS ? [{ startMs, endMs: turn.ms }] : [];
  });
}
