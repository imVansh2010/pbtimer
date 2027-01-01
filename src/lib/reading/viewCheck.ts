/** Says whether the camera can see the whole cube between solves, so a bad setup shows before the solve does. */
import { FRONT, TOP } from "./corners";
import { FRAME, type Picture, type Point } from "./image";
import type { CubeSight } from "./readCube";

export type View =
  | "cube"
  /** Part of the cube is past the edge of the picture. */
  | "cut-off"
  /** The camera looks straight at one side, and turns of the hidden layers can't be followed. */
  | "one-side"
  | "none"
  /** No cube, and so little light that this is probably why. */
  | "dark";

/** What a frame needs before it counts as showing a cube. */
export const MIN_CORNERS = 4;
const MIN_SURE = 0.6;
export const showsCube = ({ agreeing, sure }: CubeSight) =>
  agreeing >= MIN_CORNERS && sure >= MIN_SURE;

/** Average brightness, 0 to 255, under which a room counts as dark. */
const DARK = 45;
/** How far past the edge a corner must be, in pixels. Corners worked out behind a finger can be off by a few. */
const PAST_EDGE = 8;
/** A corner the model is this sure of is really there, even when the others are missing. */
const SURE_CORNER = 0.5;
/** With the rest of the cube on its far side, a corner this close to an edge is a sign of trouble. */
const NEAR_EDGE = 80;
/** Two corners closer than this are the model seeing one spot twice, not a cube. */
const APART = 8;

/** The corners on each side of the cube, numbered as in `corners.ts`. */
const LEFT = [0, 3, 5];
const RIGHT = [1, 2, 4];
const TOP_BACK = [0, 1];
const BOTTOM = [4, 5];

/** Whether there is too little room beyond a corner for the rest of the cube. */
const leavesNoRoom = ([x, y]: Point, corner: number) =>
  (!LEFT.includes(corner) && x < NEAR_EDGE) ||
  (!RIGHT.includes(corner) && FRAME.width - x < NEAR_EDGE) ||
  (!TOP_BACK.includes(corner) && y < NEAR_EDGE) ||
  (!BOTTOM.includes(corner) && FRAME.height - y < NEAR_EDGE);

/**
 * With four corners in the picture, the cube's shape says where the others are.
 * With two or three it doesn't. But if the bottom corners are at the bottom
 * edge, the whole cube fits above them, and if the top ones are, it doesn't.
 */
function isCutOff(sight: CubeSight): boolean {
  if (showsCube(sight)) {
    return sight.points.some(
      ([x, y]) =>
        Math.min(x, y) < -PAST_EDGE || x > FRAME.width + PAST_EDGE || y > FRAME.height + PAST_EDGE,
    );
  }
  const { points, sure } = sight.found;
  const visible = points.flatMap((point, corner) =>
    sure[corner]! >= SURE_CORNER ? [{ point, corner }] : [],
  );
  return (
    visible.length >= 2 &&
    visible.every(({ point: [x, y] }, i) =>
      visible.slice(0, i).every(({ point: [u, v] }) => Math.hypot(x - u, y - v) >= APART),
    ) &&
    visible.some(({ point, corner }) => leavesNoRoom(point, corner))
  );
}

function areaOf(points: readonly Point[], face: readonly number[]): number {
  const twice = face.reduce((sum, corner, i) => {
    const [x, y] = points[corner]!;
    const [u, v] = points[face[(i + 1) % face.length]!]!;
    return sum + x * v - u * y;
  }, 0);
  return Math.abs(twice) / 2;
}

/** The top at under a fifth of the front's size is too thin to read. */
const THINNEST = 0.2;
/** Looking straight down hides the front. Looking straight ahead, the front can also pass for the top. */
const WIDEST = 6;

/** Whether only the top or only the front can be read. */
export function showsOneSide(sight: CubeSight): boolean {
  if (!showsCube(sight) || sight.points.length < 6) return false;
  const top = areaOf(sight.points, TOP);
  const front = areaOf(sight.points, FRONT);
  return top < front * THINNEST || top > front * WIDEST;
}

function viewOf(sight: CubeSight, brightness: number): keyof typeof NEEDED {
  if (isCutOff(sight)) return "cut-off";
  if (showsCube(sight)) return "cube";
  return brightness < DARK ? "dark" : "none";
}

/** The average brightness of a picture, from every eighth pixel. */
export function brightnessOf({ data }: Picture): number {
  let sum = 0;
  let count = 0;
  for (let i = 0; i < data.length; i += 32) {
    sum += 0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!;
    count += 1;
  }
  return count ? sum / count : 0;
}

/** Frames that must agree. A cube shows up at once, but a passing hand shouldn't set off a warning. */
const NEEDED: Record<Exclude<View, "one-side">, number> = {
  cube: 2,
  "cut-off": 3,
  none: 4,
  dark: 4,
};

/**
 * People turn the cube around to look at it, so one side alone is normal for a
 * moment. Only a camera at a bad angle sees it most of the time.
 */
const ANGLE_MS = 4000;
const MOSTLY = 0.6;
/** Once warned, the view has to get this much better, or the warning would flicker. */
const BETTER = 0.4;

export class ViewCheck {
  private view: keyof typeof NEEDED | null = null;
  private angles: Array<{ ms: number; oneSide: boolean }> = [];
  private warned = false;
  private latest: View | null = null;
  private inARow = 0;
  private withoutCube = 0;

  /** Null until there have been enough frames to say. `ms` is when the frame came in. */
  add(sight: CubeSight, brightness: number, ms: number): View | null {
    const now = viewOf(sight, brightness);
    this.inARow = now === this.latest ? this.inARow + 1 : 1;
    this.withoutCube = now === "none" || now === "dark" ? this.withoutCube + 1 : 0;
    this.latest = now;
    // Dark and empty can take turns near the limit, and either way there's no cube.
    const agreeing = Math.max(this.inARow, this.withoutCube);
    if (agreeing >= NEEDED[now]) this.view = now;
    return this.badAngle(sight, ms) && this.view === "cube" ? "one-side" : this.view;
  }
  private badAngle(sight: CubeSight, ms: number): boolean {
    if (showsCube(sight)) this.angles.push({ ms, oneSide: showsOneSide(sight) });
    this.angles = this.angles.filter((angle) => ms - angle.ms <= ANGLE_MS);
    const first = this.angles[0];
    // Wait for nearly the whole stretch, or a glance at one side would be enough.
    if (!first || ms - first.ms < ANGLE_MS * 0.85) return (this.warned = false);
    const share = this.angles.filter((angle) => angle.oneSide).length / this.angles.length;
    return (this.warned = share >= (this.warned ? BETTER : MOSTLY));
  }
}
