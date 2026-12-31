/** Says whether the cube held up to the camera shows the scramble, before the solve starts. */
import type { CubeState } from "../cube";
import { COLOR_OF_FACE, COVERED, idsOf, STICKERS, viewsOf } from "./colors";
import type { CubeSight } from "./readCube";
import { nearScramble } from "./track";

/** `slip` means the cube is one move away from the scramble. */
export type Verdict = "matches" | "slip" | null;

/** Frames to look back on, and how many of them must agree. */
const RECENT = 6;
const NEEDED = { matches: 3, slip: 5 };
/** Fewer readable stickers than this prove nothing. */
const MIN_NAMED = 14;
const MIN_CORNERS = 5;

export class ScrambleCheck {
  private readonly right: number[][];
  private readonly slips: Uint8Array[];
  private votes: Verdict[] = [];

  constructor(scramble: string) {
    this.right = viewsOf(scramble) ?? [];
    this.slips = [...nearScramble(scramble)].flatMap(([key, slip]) => {
      if (!slip) return [];
      const state: CubeState = Uint8Array.from(key, (c) => c.charCodeAt(0));
      return [
        Uint8Array.from({ length: STICKERS }, (_, i) => COLOR_OF_FACE[state[i < 9 ? i : i + 9]!]!),
      ];
    });
  }

  private judge(sight: CubeSight): Verdict {
    if (sight.agreeing < MIN_CORNERS) return null;
    const read = idsOf(sight.logits);
    const named = read.flatMap((id, i) => (id === COVERED ? [] : [i]));
    if (named.length < MIN_NAMED) return null;
    const wrong = (view: ArrayLike<number>, limit: number) => {
      let count = 0;
      for (const i of named) if (view[i] !== read[i] && (count += 1) > limit) break;
      return count;
    };
    // One misread sticker is allowed for the real scramble, none for calling out a mistake.
    if (this.right.some((view) => wrong(view, 1) <= 1)) return "matches";
    return this.slips.some((view) => wrong(view, 0) === 0) ? "slip" : null;
  }

  add(sight: CubeSight): Verdict {
    this.votes = [...this.votes, this.judge(sight)].slice(-RECENT);
    const count = (verdict: Verdict) => this.votes.filter((vote) => vote === verdict).length;
    if (count("matches") >= NEEDED.matches) return "matches";
    return count("slip") >= NEEDED.slip ? "slip" : null;
  }
}
