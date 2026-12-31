/** Everything the camera saw of one attempt, and what it adds up to once the timer stops. */
import type { Analysis } from "../types";
import { ColorSamples, compareColors, idsOf, viewsOf, type Lab } from "./colors";
import { pausesOf, phaseTimesOf } from "./phases";
import type { CubeSight } from "./readCube";
import { trackSolve, type Look, type Slip } from "./track";

/** Why there are no splits. */
export type Problem =
  /** The cube was hidden, out of view or too dark for much of the solve. */
  | "unseen"
  /** The turns couldn't be followed to a solved cube. */
  | "lost"
  /** Solved, but not by cross, F2L, OLL and PLL. */
  | "other-method";

export interface Outcome {
  /** Null when nothing could be worked out. */
  analysis: Analysis | null;
  problem: Problem | null;
  slip: Slip | null;
}

/** Frames where fewer corners agree than this have no cube in them. */
const MIN_CORNERS = 4;
const MIN_SURE = 0.6;
/** The share of frames that must show the cube. */
const MIN_SEEN = 0.6;
/** Tracks that never reach the scramble need this fit. Real ones get 15 or more, made-up ones under 13. */
const MIN_FIT = 14;
/** Enough inspection frames to know the colors. Later ones add nothing. */
const COLOR_FRAMES = 40;
/** Hands and cube are already moving as the timer starts, and still are as it stops. */
const BEFORE_MS = 500;
const AFTER_MS = 100;

export class SolveReading {
  private readonly looks: Array<Look & { seen: boolean }> = [];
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
      seen: sight.agreeing >= MIN_CORNERS && sight.sure >= MIN_SURE,
    });
  }

  finish(startedAt: number, solveMs: number): Outcome {
    const looks = this.looks
      .map((look) => ({ ...look, ms: look.ms - startedAt }))
      .filter(({ ms }) => ms > -BEFORE_MS && ms < solveMs + AFTER_MS);
    const nothing = (problem: Problem, slip: Slip | null = null): Outcome => ({
      analysis: null,
      problem,
      slip,
    });

    const seen = looks.filter((look) => look.seen).length;
    if (looks.length < 10 || seen < looks.length * MIN_SEEN) return nothing("unseen");
    const track = trackSolve(looks, this.scramble);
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
      },
      problem: null,
      slip: track.slip,
    };
  }
}
