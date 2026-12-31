/**
 * Names the last-layer case a solve ran into. The cube before OLL or PLL is
 * compared with what each known algorithm solves, however it is held.
 *
 * Numbers, names and algorithms follow the CubeSkills lists by Feliks Zemdegs
 * and Andy Klise. `cases.test.ts` checks that they cover every last layer.
 */
import { applyMoves, FACES, solvedState, type CubeState, type FaceKey } from "./cube";

export type LastLayerPhase = "oll" | "pll";

/** Nothing to solve: the last layer came out right by luck. */
export const SKIP = "skip";

const OLL: Record<string, string> = {
  "1": "R U2 R2 F R F' U2 R' F R F'",
  "2": "F R U R' U' F' f R U R' U' f'",
  "3": "f R U R' U' f' U' F R U R' U' F'",
  "4": "f R U R' U' f' U F R U R' U' F'",
  "5": "r' U2 R U R' U r",
  "6": "r U2 R' U' R U' r'",
  "7": "r U R' U R U2 r'",
  "8": "r' U' R U' R' U2 r",
  "9": "R U R' U' R' F R2 U R' U' F'",
  "10": "R U R' U R' F R F' R U2 R'",
  "11": "r' R2 U R' U R U2 R' U M'",
  "12": "M' R' U' R U' R' U2 R U' M",
  "13": "F U R U' R2 F' R U R U' R'",
  "14": "R' F R U R' F' R F U' F'",
  "15": "r' U' r R' U' R U r' U r",
  "16": "r U r' R U R' U' r U' r'",
  "17": "R U R' U R' F R F' U2 R' F R F'",
  "18": "r U R' U R U2 r2 U' R U' R' U2 r",
  "19": "M U R U R' U' M' R' F R F'",
  "20": "r U R' U' M2 U R U' R' U' M'",
  "21": "R U2 R' U' R U R' U' R U' R'",
  "22": "R U2 R2 U' R2 U' R2 U2 R",
  "23": "R2 D R' U2 R D' R' U2 R'",
  "24": "r U R' U' r' F R F'",
  "25": "F' r U R' U' r' F R",
  "26": "R U2 R' U' R U' R'",
  "27": "R U R' U R U2 R'",
  "28": "r U R' U' M U R U' R'",
  "29": "M U R U R' U' R' F R F' M'",
  "30": "F U R U2 R' U' R U2 R' U' F'",
  "31": "R' U' F U R U' R' F' R",
  "32": "S R U R' U' R' F R f'",
  "33": "R U R' U' R' F R F'",
  "34": "R U R2 U' R' F R U R U' F'",
  "35": "R U2 R2 F R F' R U2 R'",
  "36": "R U R' F' R U R' U' R' F R U' R' F R F'",
  "37": "F R U' R' U' R U R' F'",
  "38": "R U R' U R U' R' U' R' F R F'",
  "39": "L F' L' U' L U F U' L'",
  "40": "R' F R U R' U' F' U R",
  "41": "R U R' U R U2 R' F R U R' U' F'",
  "42": "R' U' R U' R' U2 R F R U R' U' F'",
  "43": "R' U' F' U F R",
  "44": "f R U R' U' f'",
  "45": "F R U R' U' F'",
  "46": "R' U' R' F R F' U R",
  "47": "R' U' R' F R F' R' F R F' U R",
  "48": "F R U R' U' R U R' U' F'",
  "49": "r U' r2 U r2 U r2 U' r",
  "50": "r' U r2 U' r2 U' r2 U r'",
  "51": "f R U R' U' R U R' U' f'",
  "52": "R U R' U R U' y R U' R' F'",
  "53": "r' U' R U' R' U R U' R' U2 r",
  "54": "r U R' U R U' R' U R U2 r'",
  "55": "R' F R U R U' R2 F' R2 U' R' U R U R'",
  "56": "r' U' r U' R' U R U' R' U R r' U r",
  "57": "R U R' U' M' U R U' r'",
};

const PLL: Record<string, string> = {
  Aa: "x R' U R' D2 R U' R' D2 R2 x'",
  Ab: "x R2 D2 R U R' D2 R U' R x'",
  E: "x' R U' R' D R U R' D' R U R' D R U' R' D' x",
  F: "R' U' F' R U R' U' R' F R2 U' R' U' R U R' U R",
  Ga: "R2 U R' U R' U' R U' R2 D U' R' U R D'",
  Gb: "F' U' F R2 u R' U R U' R u' R2",
  Gc: "R2 U' R U' R U R' U R2 D' U R U' R' D",
  Gd: "D' R U R' U' D R2 U' R U' R' U R' U R2",
  H: "M2 U M2 U2 M2 U M2",
  Ja: "R' U L' U2 R U' R' U2 R L",
  Jb: "R U R' F' R U R' U' R' F R2 U' R'",
  Na: "R U R' U R U R' F' R U R' U' R' F R2 U' R' U2 R U' R'",
  Nb: "R' U R U' R' F' U' F R U R' F R' F' R U' R",
  Ra: "R U' R' U' R U R D R' U' R D' R' U2 R'",
  Rb: "R' U2 R U2 R' F R U R' U' R' F' R2",
  T: "R U R' U' R' F R2 U' R' U' R U R' F'",
  Ua: "R U' R U R U R U' R' U' R2",
  Ub: "R2 U R U R' U' R' U' R' U R'",
  V: "R' U R' U' y R' F' R2 U' R' U R' F R F",
  Y: "F R U' R' U' R U R' F' R U R' U' R' F R F'",
  Z: "M2 U M2 U M' U2 M2 U2 M'",
};

const LISTS = { oll: OLL, pll: PLL };

/** Every known case, in the usual order. */
export const caseIds = (phase: LastLayerPhase) => Object.keys(LISTS[phase]);
export const algorithmFor = (phase: LastLayerPhase, id: string): string | null =>
  LISTS[phase][id] ?? null;
export const isCaseId = (phase: LastLayerPhase, id: unknown): id is string =>
  typeof id === "string" && (id === SKIP || Object.hasOwn(LISTS[phase], id));

export function caseName(phase: LastLayerPhase, id: string): string {
  if (phase === "oll") return id === SKIP ? "OLL skip" : `OLL ${id}`;
  return id === SKIP ? "PLL skip" : `${id} perm`;
}

/** Brings each side in turn to the top. */
const TIPS = ["", "z'", "x", "x2", "z", "x'"];
/** The top row of each side, walking around the cube: front, right, back, left. */
const AROUND = [2, 1, 5, 4].map((face) => face * 9);
const CENTRE = 4;

/** The cube with its last layer on top. */
function upright(state: CubeState, crossOn: FaceKey): CubeState {
  const last = (FACES.indexOf(crossOn) + 3) % 6;
  return TIPS.map((tip) => applyMoves(state, tip)!).find((held) => held[CENTRE] === last)!;
}

const smallest = (options: string[]) => options.sort()[0]!;
const spins = (state: CubeState) => ["", "y", "y2", "y'"].map((spin) => applyMoves(state, spin)!);

/** Which last-layer stickers already face up or sideways, the same from every side. */
function ollShape(held: CubeState): string {
  const last = held[CENTRE]!;
  return smallest(
    spins(held).map((view) =>
      [0, ...AROUND]
        .flatMap((face, i) => [...view.subarray(face, face + (i === 0 ? 9 : 3))])
        .map((color) => (color === last ? "1" : "0"))
        .join(""),
    ),
  );
}

/** How the pieces are swapped around, whichever way the layer is turned. */
function pllShape(held: CubeState): string {
  const order = AROUND.map((face) => held[face + CENTRE]!);
  return smallest(
    spins(held).map((view) => {
      const sides = AROUND.flatMap((face) => [...view.subarray(face, face + 3)]);
      const places = sides.map((color) => order.indexOf(color));
      // Counted from the first sticker's color, so a turned layer looks the same.
      return places.map((place) => (place - places[0]! + 4) % 4).join("");
    }),
  );
}

const SHAPES = { oll: ollShape, pll: pllShape };

/** The cube each algorithm is for, last layer on top. */
export function caseState(phase: LastLayerPhase, id: string): CubeState | null {
  const algorithm = algorithmFor(phase, id);
  if (!algorithm) return null;
  const undo = algorithm
    .split(" ")
    .reverse()
    .map((move) => (move.endsWith("2") ? move : move.endsWith("'") ? move[0]! : `${move}'`));
  // An algorithm with a rotation or slice in it can leave the cube tipped.
  const state = applyMoves(solvedState(3), undo.join(" "))!;
  return upright(state, FACES[3]!);
}

const known: Partial<Record<LastLayerPhase, Map<string, string>>> = {};

function shapesOf(phase: LastLayerPhase): Map<string, string> {
  return (known[phase] ??= new Map([
    [SHAPES[phase](solvedState(3)), SKIP],
    ...caseIds(phase).map((id) => [SHAPES[phase](caseState(phase, id)!), id] as const),
  ]));
}

/**
 * The case showing in a state whose first two layers are done (for OLL), or
 * whose last layer is all one color (for PLL).
 */
export function caseOf(phase: LastLayerPhase, state: CubeState, crossOn: FaceKey): string | null {
  return shapesOf(phase).get(SHAPES[phase](upright(state, crossOn))) ?? null;
}
