/**
 * A real solve, as the camera read it: every turn with the time it ended. It
 * lets someone without a cube or a camera see what a review looks like.
 */
import { solvedState, applyMoves } from "../../lib/cube";
import { casesOf, pausesOf, phaseTimesOf, turnCounts } from "../../lib/reading/phases";
import type { Track } from "../../lib/reading/track";
import { PHASES } from "../../analysis/splits";
import type { Solve } from "../../lib/types";

const SCRAMBLE = "U2 B2 D2 R2 F' R2 D2 F U2 R2 B2 F' R F2 D R U R U F' L";
const SOLVE_MS = 14_029;
/** How the cube was held as the timer started. */
const HOLD = "x2 y";
const TURNS =
  "0D 257U' 417B 721L' 1057D2 1217B 1425D' 1585U' 2049U 2177d' 2449U' 2657U' 2753L' 2817U2 " +
  "2913L 3025U 3057L' 3121U' 3185L 3681U 3889L 3985U 4017L' 4145B' 4417l 4481U 4513l' 4881U " +
  "5217U' 5425U 5553y' 5889L' 5985U 6113L 6225y 6417R 6481U 6657R' 6977U 7153y' 7425U 7489L' " +
  "7553U 7681l 7921l' 8081L 8145U' 8257L' 8321U' 8353L 9089L' 9153x' 9457U' 9585U 9617x 9649B " +
  "9681x' 9713U 9857R 9985U 10081R' 10145U 10289r 11089U 11153U 11249U' 11553U 11681x' 11809L2 " +
  "11921D 12049D 12145L 12177U 12545L' 12657D 12881D 12977L 13009U' 13121L";

/**
 * Eight earlier solves by the same person, read from video by the same code:
 * the time, the five marks between phases, and the pauses.
 */
const EARLIER: Array<[ms: number, marks: number[], pauses: Array<[number, number]>]> = [
  [
    13527,
    [282, 1691, 7626, 9882, 13258],
    [
      [8058, 8762],
      [10394, 11194],
    ],
  ],
  [
    11546,
    [250, 1290, 6154, 8058, 10986],
    [
      [6154, 6826],
      [8058, 8714],
    ],
  ],
  [
    16031,
    [132, 3572, 10308, 12468, 15267],
    [
      [740, 1812],
      [2404, 3012],
      [4900, 5732],
      [8708, 9332],
      [12468, 13204],
    ],
  ],
  [
    16415,
    [264, 2776, 9368, 13736, 16168],
    [
      [9368, 10040],
      [10376, 11097],
      [11896, 13096],
      [13736, 14744],
    ],
  ],
  [
    12435,
    [32, 1968, 7472, 10143, 12175],
    [
      [2304, 3040],
      [5536, 6175],
      [6639, 7264],
    ],
  ],
  [12681, [0, 2616, 7784, 9352, 12408], []],
  [
    9551,
    [242, 2338, 6466, 7938, 9266],
    [
      [1169, 1842],
      [4674, 5313],
      [7938, 8609],
    ],
  ],
  [
    11800,
    [0, 1527, 8120, 9624, 11751],
    [
      [4088, 4888],
      [9624, 10423],
    ],
  ],
];

const splitsOf = (marks: number[]) =>
  PHASES.map((phase, i) => ({
    phase,
    startMs: marks[i]!,
    endMs: marks[i + 1]!,
    confidence: 0.9,
    edited: false,
  }));

export function sampleSolve(): { solve: Solve; earlier: Solve[]; track: Track } {
  const track: Track = {
    turns: TURNS.split(" ").map((turn) => {
      const [, ms, move] = /^(\d+)(.+)$/.exec(turn)!;
      return { ms: Number(ms), move: move! };
    }),
    start: applyMoves(solvedState(3), `${SCRAMBLE} ${HOLD}`)!,
    from: "scramble",
    slip: null,
    finished: true,
    fit: 17.6,
  };
  const times = phaseTimesOf(track)!;
  const marks = [times.firstTurn, times.cross, times.f2l, times.oll, times.solved];
  return {
    track,
    earlier: EARLIER.map(([ms, times, pauses], i) => ({
      id: `earlier-${i}`,
      ms,
      penalty: "ok",
      scramble: "",
      puzzle: "333",
      date: Date.UTC(2026, 11, 26, 12, i),
      analysis: {
        splits: splitsOf(times),
        pauses: pauses.map(([startMs, endMs]) => ({ startMs, endMs })),
      },
    })),
    solve: {
      id: "sample",
      ms: SOLVE_MS,
      penalty: "ok",
      scramble: SCRAMBLE,
      puzzle: "333",
      date: Date.UTC(2026, 11, 28),
      analysis: {
        splits: splitsOf(marks),
        pauses: pausesOf(track),
        turns: turnCounts(track, times),
        cases: casesOf(times),
      },
    },
  };
}
