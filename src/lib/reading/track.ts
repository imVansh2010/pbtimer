/**
 * Works out the turns of a solve from what the camera saw.
 *
 * Any single frame can be blurred or covered, but the whole solve is pinned at
 * both ends: it starts from the scramble and finishes solved. So this looks for
 * the sequence of turns whose stickers best match every frame. It mostly runs
 * backward from solved, which doesn't need the scramble. Arriving at the
 * scramble anyway is then strong proof that the turns are right.
 */
import { applyMoves, solvedState, type CubeState } from "../cube";
import { CLASSES, COLOR_OF_FACE, COVERED, STICKERS } from "./colors";

/** One frame: when it was taken, and the model's logits for its 18 stickers. */
export interface Look {
  ms: number;
  logits: Float32Array;
}

export interface Turn {
  ms: number;
  move: string;
}

/** One move of the scramble that went differently. */
export interface Slip {
  kind: "skipped" | "changed" | "added";
  /** The move as written, or the extra move. */
  move: string;
  /** For a changed move, what was turned instead. */
  done?: string;
  /** Which move of the scramble, counting from 1. An added move comes after it. */
  at: number;
}

export interface Track {
  turns: Turn[];
  /** The cube before the first turn, as the camera saw it held. */
  start: CubeState;
  /** Whether the turns lead back to the scramble, to one move off it, or to neither. */
  from: "scramble" | "slip" | "unknown";
  slip: Slip | null;
  /** How well the frames match, per frame. Under about 12 it is mostly guessing. */
  fit: number;
}

const FACE_TURNS = [..."URFDLB"].flatMap((face) => ["", "'", "2"].map((s) => face + s));
const MOVES = [
  ...FACE_TURNS,
  ...[..."urfdlbMESxyz"].flatMap((name) => ["", "'", "2"].map((s) => name + s)),
];
/** What a turn has to earn in matching stickers before it is believed. */
const COSTS = MOVES.map(
  (move) => 6 + (move.endsWith("2") ? 1 : 0) + (FACE_TURNS.includes(move) ? 0 : 1),
);

const inverse = (move: string) =>
  move.endsWith("2") ? move : move.endsWith("'") ? move[0]! : `${move}'`;

const places = Uint8Array.from({ length: 54 }, (_, i) => i);
/** `after[i] = before[FORWARD[move][i]]`. */
const FORWARD = MOVES.map((move) => applyMoves(places, move)!);
const BACKWARD = MOVES.map((move) => applyMoves(places, inverse(move))!);
/** The stickers a frame shows: the top, then the front. */
const IN_VIEW = Array.from({ length: STICKERS }, (_, i) => (i < 9 ? i : i + 9));

const HOLDS = ["", "x", "x2", "x'", "z", "z'"].flatMap((tilt) =>
  ["", "y", "y2", "y'"].map((spin) => `${tilt} ${spin}`),
);
const everyHold = (state: CubeState) => HOLDS.map((hold) => applyMoves(state, hold)!);
const keyOf = (state: CubeState) => String.fromCharCode(...state);

/** The chance that a sticker is misread however sure the model is. */
const MISREAD = 0.12;

/** For each sticker and color, how much better than a blind guess that color explains the frame. */
function evidence(logits: Float32Array): Float32Array {
  const out = new Float32Array(STICKERS * 6);
  for (let s = 0; s < STICKERS; s += 1) {
    const row = logits.subarray(s * CLASSES, (s + 1) * CLASSES);
    const top = Math.max(...row);
    const odds = Array.from(row, (v) => Math.exp(v - top));
    const total = odds.reduce((a, b) => a + b, 0);
    for (let face = 0; face < 6; face += 1) {
      // A covered sticker says nothing, so it counts the same for every color.
      const chance = (odds[COLOR_OF_FACE[face]!]! + odds[COVERED]! / 6) / total;
      out[s * 6 + face] = Math.log(MISREAD + 6 * (1 - MISREAD) * chance);
    }
  }
  return out;
}

/** Random numbers per sticker and color, so a state can be told apart by adding up 54 of them. */
const MARKS = (() => {
  let seed = 0x9e3779b9;
  const next = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return seed & 0x3ffffff;
  };
  return Int32Array.from({ length: 54 * 6 * 2 }, next);
})();

const BUCKETS = 1024;
/** Guesses this far behind the best are dropped at once. */
const BEHIND = 90;

interface Found {
  state: CubeState;
  score: number;
  /** The frame and move of each turn, in the order they were searched. */
  turns: Array<[frame: number, move: number]>;
}

/**
 * Follows the best `width` guesses through the frames, trying every move at
 * every frame. `bonus` is added at the end for landing somewhere expected.
 */
function search(
  frames: readonly Float32Array[],
  starts: readonly CubeState[],
  steps: readonly Uint8Array[],
  width: number,
  bonus: (state: CubeState) => number,
): Found {
  let states = starts.map((state) => state);
  let scores = Float64Array.from(starts, () => 0);
  const parents: Int32Array[] = [];
  const moves: Int8Array[] = [];
  const views = steps.map((step) => IN_VIEW.map((i) => step[i]!));
  const options = steps.length + 1;
  const tally = new Int32Array(BUCKETS);

  for (const frame of frames) {
    const all = new Float64Array(states.length * options);
    let best = -Infinity;
    states.forEach((state, i) => {
      const base = scores[i]!;
      for (let m = 0; m < options; m += 1) {
        const view = m === 0 ? IN_VIEW : views[m - 1]!;
        let match = 0;
        for (let s = 0; s < STICKERS; s += 1) match += frame[s * 6 + state[view[s]!]!]!;
        // Mid-turn a frame fits nothing, and then it shouldn't count against anyone.
        const score = base + (match > 0 ? match : 0) - (m === 0 ? 0 : COSTS[m - 1]!);
        all[i * options + m] = score;
        if (score > best) best = score;
      }
    });

    // Find the score that keeps about `width` guesses, without sorting them all.
    tally.fill(0);
    const bucket = (score: number) => Math.floor(((best - score) / BEHIND) * BUCKETS);
    for (const score of all) {
      const b = bucket(score);
      if (b < BUCKETS) tally[b]! += 1;
    }
    let last = 0;
    for (let kept = 0; last < BUCKETS && kept < width * 1.6; last += 1) kept += tally[last]!;

    // Different turns can lead to the same cube. Keep the better way there.
    const seen = new Map<number, number>();
    const nextStates: CubeState[] = [];
    const nextScores: number[] = [];
    const from: number[] = [];
    const by: number[] = [];
    for (let j = 0; j < all.length; j += 1) {
      const score = all[j]!;
      if (bucket(score) >= last) continue;
      const parent = Math.floor(j / options);
      const m = j % options;
      const before = states[parent]!;
      let state = before;
      if (m > 0) {
        const step = steps[m - 1]!;
        state = new Uint8Array(54);
        for (let i = 0; i < 54; i += 1) state[i] = before[step[i]!]!;
      }
      let a = 0;
      let b = 0;
      for (let i = 0; i < 54; i += 1) {
        const at = (i * 6 + state[i]!) * 2;
        a ^= MARKS[at]!;
        b ^= MARKS[at + 1]!;
      }
      const key = a * 0x4000000 + b;
      const known = seen.get(key);
      if (known === undefined) {
        seen.set(key, nextStates.length);
        nextStates.push(state);
        nextScores.push(score);
        from.push(parent);
        by.push(m - 1);
      } else if (score > nextScores[known]!) {
        nextScores[known] = score;
        from[known] = parent;
        by[known] = m - 1;
      }
    }
    states = nextStates;
    scores = Float64Array.from(nextScores);
    parents.push(Int32Array.from(from));
    moves.push(Int8Array.from(by));
  }

  let winner = 0;
  let most = -Infinity;
  states.forEach((state, i) => {
    const score = scores[i]! + bonus(state);
    if (score > most) [winner, most] = [i, score];
  });
  const turns: Found["turns"] = [];
  let at = winner;
  for (let k = frames.length - 1; k >= 0; k -= 1) {
    const move = moves[k]![at]!;
    if (move >= 0) turns.push([k, move]);
    at = parents[k]![at]!;
  }
  return { state: states[winner]!, score: scores[winner]!, turns: turns.reverse() };
}

/** Every state one wrong move away from a scramble, held any way, and the scramble itself as null. */
export function nearScramble(scramble: string): Map<string, Slip | null> {
  const written = scramble.trim().split(/\s+/);
  const known = new Map<string, Slip | null>();
  const add = (moves: string[], slip: Slip | null) => {
    const state = applyMoves(solvedState(3), moves.join(" "));
    if (!state) return;
    for (const held of everyHold(state)) {
      const key = keyOf(held);
      if (!known.has(key)) known.set(key, slip);
    }
  };
  add(written, null);
  written.forEach((move, i) => {
    const swap = (...moves: string[]) => [
      ...written.slice(0, i),
      ...moves,
      ...written.slice(i + 1),
    ];
    add(swap(), { kind: "skipped", move, at: i + 1 });
    for (const done of FACE_TURNS) {
      if (done !== move) add(swap(done), { kind: "changed", move, done, at: i + 1 });
    }
  });
  for (let i = 0; i <= written.length; i += 1) {
    for (const move of FACE_TURNS) {
      add([...written.slice(0, i), move, ...written.slice(i)], { kind: "added", move, at: i });
    }
  }
  return known;
}

const isSolved = (state: CubeState) => state.every((v, i) => v === state[i - (i % 9)]);

/** Search widths: quick first, then thorough. */
const QUICK = 300;
const THOROUGH = 1500;

/**
 * The turns between the first frame and the last. The frames should run from
 * just before the first turn to the moment the timer stopped. Null when there
 * is nothing to go on.
 */
export function trackSolve(looks: readonly Look[], scramble: string | null): Track | null {
  if (looks.length < 10) return null;
  const frames = looks.map((look) => evidence(look.logits));
  const backwards = [...frames].reverse();
  const known = scramble ? nearScramble(scramble) : new Map<string, Slip | null>();
  const solved = everyHold(solvedState(3));

  // Where the turns lead is judged a little by whether it makes sense, which settles near ties.
  const nearStart = (state: CubeState) => {
    const slip = known.get(keyOf(state));
    return slip === undefined ? 0 : slip === null ? 25 : 12;
  };
  const backward = (width: number): Track => {
    const found = search(backwards, solved, BACKWARD, width, nearStart);
    const slip = known.get(keyOf(found.state));
    return {
      turns: found.turns
        .map(([k, move]) => ({ ms: looks[looks.length - 1 - k]!.ms, move: MOVES[move]! }))
        .reverse(),
      start: found.state,
      from: slip === undefined ? "unknown" : slip === null ? "scramble" : "slip",
      slip: slip ?? null,
      fit: found.score / frames.length,
    };
  };

  const quick = backward(QUICK);
  if (quick.from !== "unknown") return quick;

  const start = scramble ? applyMoves(solvedState(3), scramble) : null;
  if (start) {
    const found = search(frames, everyHold(start), FORWARD, THOROUGH, (s) =>
      isSolved(s) ? 25 : 0,
    );
    if (isSolved(found.state)) {
      const turns = found.turns.map(([k, move]) => ({ ms: looks[k]!.ms, move: MOVES[move]! }));
      const first = found.turns.reduceRight<CubeState>((state, [, move]) => {
        return Uint8Array.from(BACKWARD[move]!, (i) => state[i]!);
      }, found.state);
      return {
        turns,
        start: first,
        from: "scramble",
        slip: null,
        fit: found.score / frames.length,
      };
    }
  }
  return backward(THOROUGH);
}
