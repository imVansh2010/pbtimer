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
  /**
   * False when following the turns from the scramble explains the video better
   * than any way of ending solved, so the cube was put down unfinished.
   */
  finished: boolean;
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

/** Stickers on a cube. */
const SIZE = 54;
const places = Uint8Array.from({ length: SIZE }, (_, i) => i);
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

/** Random numbers per sticker and color, so a state can be told apart by combining one per sticker. */
const MARKS = (() => {
  let seed = 0x9e3779b9;
  const next = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return seed & 0x3ffffff;
  };
  return Int32Array.from({ length: SIZE * 6 * 2 }, next);
})();

/** The evidence of a frame that is missing. */
const NOTHING = new Float32Array(STICKERS * 6);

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
  // The guesses sit end to end in one array. An array each would be thousands of them per frame.
  let states = new Uint8Array(starts.length * SIZE);
  starts.forEach((state, i) => states.set(state, i * SIZE));
  let scores = new Float64Array(starts.length);
  const parents: Int32Array[] = [];
  const moves: Int8Array[] = [];
  const options = steps.length + 1;
  /** For each move, staying still first, which sticker ends up in each place in view. */
  const views = Uint8Array.from([places, ...steps].flatMap((step) => IN_VIEW.map((i) => step[i]!)));
  const costs = [0, ...COSTS];
  const tally = new Int32Array(BUCKETS);

  for (const frame of frames) {
    const count = scores.length;
    const all = new Float64Array(count * options);
    let best = -Infinity;
    for (let i = 0; i < count; i += 1) {
      const base = scores[i]!;
      const state = i * SIZE;
      for (let m = 0; m < options; m += 1) {
        let match = 0;
        if (frame !== NOTHING) {
          const view = m * STICKERS;
          for (let s = 0; s < STICKERS; s += 1) {
            match += frame[s * 6 + states[state + views[view + s]!]!]!;
          }
        }
        // Mid-turn a frame fits nothing, and then it shouldn't count against anyone.
        const score = base + (match > 0 ? match : 0) - costs[m]!;
        all[i * options + m] = score;
        if (score > best) best = score;
      }
    }

    // Find the score that keeps about `width` guesses, without sorting them all.
    tally.fill(0);
    const bucket = (score: number) => Math.floor(((best - score) / BEHIND) * BUCKETS);
    for (let j = 0; j < all.length; j += 1) {
      const b = bucket(all[j]!);
      if (b < BUCKETS) tally[b]! += 1;
    }
    let last = 0;
    let kept = 0;
    for (; last < BUCKETS && kept < width * 1.6; last += 1) kept += tally[last]!;

    // Different turns can lead to the same cube. Keep the better way there.
    const seen = new Map<number, number>();
    const nextStates = new Uint8Array(kept * SIZE);
    const nextScores = new Float64Array(kept);
    const from = new Int32Array(kept);
    const by = new Int8Array(kept);
    let size = 0;
    for (let j = 0; j < all.length; j += 1) {
      const score = all[j]!;
      if (bucket(score) >= last) continue;
      const parent = Math.floor(j / options);
      const m = j % options;
      const step = m === 0 ? places : steps[m - 1]!;
      // Written to the next free spot, which the next guess reuses if this one is a repeat.
      const into = size * SIZE;
      let a = 0;
      let b = 0;
      for (let i = 0; i < SIZE; i += 1) {
        const color = states[parent * SIZE + step[i]!]!;
        nextStates[into + i] = color;
        const at = (i * 6 + color) * 2;
        a ^= MARKS[at]!;
        b ^= MARKS[at + 1]!;
      }
      const key = a * 0x4000000 + b;
      const known = seen.get(key);
      if (known !== undefined && score <= nextScores[known]!) continue;
      const slot = known ?? size;
      if (known === undefined) {
        seen.set(key, size);
        size += 1;
      }
      nextScores[slot] = score;
      from[slot] = parent;
      by[slot] = m - 1;
    }
    states = nextStates;
    scores = nextScores.slice(0, size);
    parents.push(from.slice(0, size));
    moves.push(by.slice(0, size));
  }

  const stateAt = (i: number): CubeState => states.slice(i * SIZE, (i + 1) * SIZE);
  let winner = 0;
  let most = -Infinity;
  scores.forEach((own, i) => {
    const score = own + bonus(stateAt(i));
    if (score > most) [winner, most] = [i, score];
  });
  const turns: Found["turns"] = [];
  let at = winner;
  for (let k = frames.length - 1; k >= 0; k -= 1) {
    const move = moves[k]![at]!;
    if (move >= 0) turns.push([k, move]);
    at = parents[k]![at]!;
  }
  return { state: stateAt(winner), score: scores[winner]!, turns: turns.reverse() };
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

/** Two turns rarely end closer together than this. */
const STEP_MS = 36;
/** Longer gaps than this are the camera stalling, and get no more steps. */
const MAX_STEPS = 6;

/**
 * One step of the search per frame, plus empty ones where frames are missing.
 * The search makes at most one turn per step, so without them a slow camera
 * would hide every second turn of a fast trigger.
 */
export function stepsOf(looks: readonly Look[]): Array<{ ms: number; frame: Float32Array }> {
  return looks.flatMap((look, i) => {
    const before = looks[i - 1]?.ms ?? look.ms;
    const gap = look.ms - before;
    const steps = Math.min(MAX_STEPS, Math.max(1, Math.round(gap / STEP_MS)));
    return Array.from({ length: steps }, (_, k) => ({
      ms: before + (gap * (k + 1)) / steps,
      frame: k === steps - 1 ? evidence(look.logits) : NOTHING,
    }));
  });
}

const isSolved = (state: CubeState) => state.every((v, i) => v === state[i - (i % 9)]);

/** Search widths. Most solves need only the first, and each next one takes longer. */
const QUICK = 300;
const THOROUGH = 1500;
/** For dropped frames and dim light, which leave too little to go on for the others. */
const WIDEST = 4500;
/** The widest search is slow, so it takes this many steps per frame, or frames went missing, to run it. */
const PATCHY = 1.2;

/** A track that never reaches the scramble needs this fit. Real ones get 15 or more, made-up ones under 13. */
export const MIN_FIT = 14;

/**
 * The turns between the first frame and the last. The frames should run from
 * just before the first turn to the moment the timer stopped. Null when there
 * is nothing to go on.
 */
export function trackSolve(looks: readonly Look[], scramble: string | null): Track | null {
  if (looks.length < 10) return null;
  const steps = stepsOf(looks);
  const frames = steps.map((step) => step.frame);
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
        .map(([k, move]) => ({ ms: steps[steps.length - 1 - k]!.ms, move: MOVES[move]! }))
        .reverse(),
      start: found.state,
      from: slip === undefined ? "unknown" : slip === null ? "scramble" : "slip",
      slip: slip ?? null,
      finished: true,
      fit: found.score / looks.length,
    };
  };

  const quick = backward(QUICK);
  if (quick.from !== "unknown") return quick;

  const start = scramble ? applyMoves(solvedState(3), scramble) : null;
  /** The best fit of any path from the scramble that didn't end solved. */
  let unfinishedFit = -Infinity;
  const forward = (width: number): Track | null => {
    if (!start) return null;
    const found = search(frames, everyHold(start), FORWARD, width, (s) => (isSolved(s) ? 25 : 0));
    if (isSolved(found.state)) {
      const turns = found.turns.map(([k, move]) => ({ ms: steps[k]!.ms, move: MOVES[move]! }));
      const first = found.turns.reduceRight<CubeState>((state, [, move]) => {
        return Uint8Array.from(BACKWARD[move]!, (i) => state[i]!);
      }, found.state);
      return {
        turns,
        start: first,
        from: "scramble",
        slip: null,
        finished: true,
        fit: found.score / looks.length,
      };
    }
    unfinishedFit = Math.max(unfinishedFit, found.score / looks.length);
    return null;
  };

  const thorough = forward(THOROUGH) ?? backward(THOROUGH);
  if (!scramble || thorough.from !== "unknown") return thorough;
  // With frames missing, both explanations fit badly, and that proves nothing.
  const looksUnfinished = () => unfinishedFit > Math.max(thorough.fit, MIN_FIT);
  if (thorough.fit >= MIN_FIT && !looksUnfinished()) return thorough;
  // With every frame there, a wider search only takes longer to fail.
  if (steps.length >= looks.length * PATCHY) {
    // Searching this wide can explain almost anything, even a cube that was never
    // solved, so only arriving at the scramble counts.
    const widest = forward(WIDEST) ?? backward(WIDEST);
    if (widest.from !== "unknown") return widest;
  }
  return { ...thorough, finished: !looksUnfinished() };
}
