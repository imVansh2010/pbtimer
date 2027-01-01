/** Everything the camera saw of one attempt, and what it adds up to once the timer stops. */
import type { Analysis } from "../types";
import { ColorSamples, compareColors, idsOf, viewsOf, type Lab } from "./colors";
import { casesOf, pausesOf, phaseTimesOf, turnCounts } from "./phases";
import type { CubeSight } from "./readCube";
import { MIN_FIT, trackSolve, type Look, type Slip } from "./track";
import { showsCube, showsOneSide } from "./viewCheck";

/** Why there are no splits. */
export type Problem =
  /** The cube was hidden, out of view or too dark for much of the solve. */
  | "unseen"
  /** The camera mostly looked straight at one side, which hides too many turns. */
  | "one-side"
  /** The turns couldn't be followed to a solved cube. */
  | "lost"
  /** The cube wasn't solved when the timer stopped. */
  | "unfinished"
  /** Solved, but not by cross, F2L, OLL and PLL. */
  | "other-method";

export interface Outcome {
  /** Null when nothing could be worked out. */
  analysis: Analysis | null;
  problem: Problem | null;
  slip: Slip | null;
}

/** One solve's frames, ready to be explained. Plain data, so it can go to another thread. */
export interface Recorded {
  looks: Look[];
  /** The share of frames that show the cube. */
  seen: number;
  /** The share of frames that show only one side of it. */
  oneSide: number;
  scramble: string | null;
  solveMs: number;
}

/** The share of frames that must show the cube. */
const MIN_SEEN = 0.6;
/** Good angles stay under 0.2, and looking straight at the cube gives about 0.7. */
const BAD_ANGLE = 0.45;
/** Enough inspection frames to know the colors. Later ones add nothing. */
const COLOR_FRAMES = 40;
/** Hands and cube are already moving as the timer starts, and still are as it stops. */
const BEFORE_MS = 500;
const AFTER_MS = 100;

export class SolveReading {
  private readonly looks: Array<Look & { seen: boolean; oneSide: boolean }> = [];
  private readonly samples = new ColorSamples();
  private readonly views: number[][] | null;
  private colorFrames = 0;
  private colors: Lab[] | null = null;

  constructor(private readonly scramble: string | null) {
    this.views = scramble ? viewsOf(scramble) : null;
  }

  /** `ms` can be on any clock, as long as `finish` uses the same one. */
  add(ms: number, sight: CubeSight): void {
    if (this.views && this.colorFrames < COLOR_FRAMES) {
      if (this.samples.add(idsOf(sight.logits), sight.pixels, this.views)) {
        this.colorFrames += 1;
        this.colors = this.samples.learned();
      }
    }
    this.looks.push({
      ms,
      logits: compareColors(sight.logits, sight.pixels, this.colors),
      seen: showsCube(sight),
      oneSide: showsOneSide(sight),
    });
  }

  /** The frames of the solve itself, timed from its start. */
  recorded(startedAt: number, solveMs: number): Recorded {
    const looks = this.looks
      .map((look) => ({ ...look, ms: look.ms - startedAt }))
      .filter(({ ms }) => ms > -BEFORE_MS && ms < solveMs + AFTER_MS);
    return {
      looks: looks.map(({ ms, logits }) => ({ ms, logits })),
      seen: looks.filter((look) => look.seen).length / looks.length,
      oneSide: looks.filter((look) => look.oneSide).length / looks.length,
      scramble: this.scramble,
      solveMs,
    };
  }
}

/** Turns a recorded solve into splits and pauses, or the reason there are none. Takes up to a few seconds. */
export function explain({ looks, seen, oneSide, scramble, solveMs }: Recorded): Outcome {
  const nothing = (problem: Problem): Outcome => ({ analysis: null, problem, slip: null });
  if (looks.length < 10 || seen < MIN_SEEN) return nothing("unseen");
  const track = trackSolve(looks, scramble);
  const connected = track !== null && track.from !== "unknown";
  // From a bad angle a solve can still connect to its scramble. Short of that, the angle is the problem.
  if (oneSide >= BAD_ANGLE && !connected) return nothing("one-side");
  if (track && !track.finished) return nothing("unfinished");
  if (!track || (track.from === "unknown" && track.fit < MIN_FIT)) return nothing("lost");

  const clamp = (ms: number) => Math.round(Math.min(solveMs, Math.max(0, ms)));
  const pauses = pausesOf(track)
    .map(({ startMs, endMs }) => ({ startMs: clamp(startMs), endMs: clamp(endMs) }))
    .filter(({ startMs, endMs }) => endMs > startMs);
  const times = phaseTimesOf(track);
  if (!times) {
    return {
      analysis: pauses.length > 0 ? { splits: [], pauses } : null,
      problem: "other-method",
      slip: track.slip,
    };
  }

  // Without the scramble at the other end, the splits are drawn as unsure.
  const confidence = track.from === "unknown" ? 0.5 : 0.9;
  const marks = [times.firstTurn, times.cross, times.f2l, times.oll, times.solved].map(clamp);
  return {
    analysis: {
      splits: (["cross", "f2l", "oll", "pll"] as const).map((phase, i) => ({
        phase,
        startMs: marks[i]!,
        endMs: marks[i + 1]!,
        confidence,
        edited: false,
      })),
      pauses,
      turns: turnCounts(track, times),
      cases: casesOf(times),
    },
    problem: null,
    slip: track.slip,
  };
}
