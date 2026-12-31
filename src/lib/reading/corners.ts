/** Turns the corner model's output into six points, and repairs the ones that can't be right. */
import { solveLinear, type Point } from "./image";

/**
 * The model marks six corners: far left, far right, near right and near left of
 * the top face, then bottom right and bottom left of the front face.
 */
export const CORNERS = 6;
export const TOP: readonly number[] = [0, 1, 2, 3];
export const FRONT: readonly number[] = [3, 2, 4, 5];

type Vec = [number, number, number];

/** The same corners on a cube of side 3: x right, y down, z away from the viewer. */
const CUBE: readonly Vec[] = [
  [-1.5, -1.5, 1.5],
  [1.5, -1.5, 1.5],
  [1.5, -1.5, -1.5],
  [-1.5, -1.5, -1.5],
  [1.5, 1.5, -1.5],
  [-1.5, 1.5, -1.5],
];

/** Every choice of four or more corners. */
const GROUPS = Array.from({ length: 1 << CORNERS }, (_, mask) =>
  CUBE.flatMap((_, i) => (mask & (1 << i) ? [i] : [])),
).filter((group) => group.length >= 4);

/** How far off a corner may be and still count as right, as a share of the cube's width. */
const TOLERANCE = 0.12;

export interface Corners {
  points: Point[];
  /** The model's confidence in each, 0 to 1. */
  sure: number[];
}

const sigmoid = (v: number) => 1 / (1 + Math.exp(-v));

/** The strongest spot in each of the model's six heat maps, in input pixels. */
export function peaks(heat: Float32Array, width: number, height: number): Corners {
  const points: Point[] = [];
  const sure: number[] = [];
  for (let map = 0; map < CORNERS; map += 1) {
    const start = map * width * height;
    let best = start;
    for (let i = start; i < start + width * height; i += 1) if (heat[i]! > heat[best]!) best = i;
    const x = (best - start) % width;
    const y = Math.floor((best - start) / width);
    // Averaging the spots around the peak places it more finely than the map itself.
    let total = 0;
    let sumX = 0;
    let sumY = 0;
    for (let v = Math.max(y - 2, 0); v <= Math.min(y + 2, height - 1); v += 1) {
      for (let u = Math.max(x - 2, 0); u <= Math.min(x + 2, width - 1); u += 1) {
        const p = sigmoid(heat[start + v * width + u]!);
        total += p;
        sumX += p * u;
        sumY += p * v;
      }
    }
    points.push([(sumX / total + 0.5) * 4, (sumY / total + 0.5) * 4]);
    sure.push(sigmoid(heat[best]!));
  }
  return { points, sure };
}

type Matrix = [Vec, Vec, Vec];

function rotation([x, y, z]: Vec): Matrix {
  const angle = Math.hypot(x, y, z);
  if (angle < 1e-12) {
    return [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ];
  }
  const [a, b, c] = [x / angle, y / angle, z / angle];
  const s = Math.sin(angle);
  const k = 1 - Math.cos(angle);
  return [
    [1 - k * (b * b + c * c), k * a * b - s * c, k * a * c + s * b],
    [k * a * b + s * c, 1 - k * (a * a + c * c), k * b * c - s * a],
    [k * a * c - s * b, k * b * c + s * a, 1 - k * (a * a + b * b)],
  ];
}

const turn = (m: Matrix, [x, y, z]: Vec): Vec =>
  m.map((row) => row[0] * x + row[1] * y + row[2] * z) as Vec;
const multiply = (a: Matrix, b: Matrix): Matrix => {
  const columns = [0, 1, 2].map((i) => turn(a, [b[0][i]!, b[1][i]!, b[2][i]!]));
  return [0, 1, 2].map((row) => columns.map((column) => column[row]!)) as Matrix;
};

interface Pose {
  turned: Matrix;
  moved: Vec;
}

const place = ({ turned, moved }: Pose, corner: Vec): Vec =>
  turn(turned, corner).map((v, i) => v + moved[i]!) as Vec;

/** How far a pose's corners land from the points, squared and added up. */
function missOf(pose: Pose, group: readonly number[], seen: readonly Point[]): number {
  let total = 0;
  for (const i of group) {
    const [x, y, z] = place(pose, CUBE[i]!);
    if (z < 0.1) return Infinity;
    total += (x / z - seen[i]![0]) ** 2 + (y / z - seen[i]![1]) ** 2;
  }
  return total;
}

/** Nudges a pose until its corners land as close to the points as they can (Levenberg-Marquardt). */
function refine(start: Pose, group: readonly number[], seen: readonly Point[]) {
  let pose = start;
  let miss = missOf(pose, group, seen);
  let damping = 1e-3;
  for (let step = 0; step < 25 && Number.isFinite(miss); step += 1) {
    const rows = Array.from({ length: 6 }, () => new Array<number>(7).fill(0));
    for (const i of group) {
      const arm = turn(pose.turned, CUBE[i]!);
      const [x, y, z] = arm.map((v, k) => v + pose.moved[k]!) as Vec;
      // How the landing spot changes with a small turn, then with a small move.
      const across = [1 / z, 0, -x / (z * z)];
      const down = [0, 1 / z, -y / (z * z)];
      for (const [slope, off] of [
        [across, x / z - seen[i]![0]],
        [down, y / z - seen[i]![1]],
      ] as const) {
        const line = [
          slope[2]! * arm[1] - slope[1]! * arm[2],
          slope[0]! * arm[2] - slope[2]! * arm[0],
          slope[1]! * arm[0] - slope[0]! * arm[1],
          ...slope,
        ];
        for (let r = 0; r < 6; r += 1) {
          for (let c = 0; c < 6; c += 1) rows[r]![c]! += line[r]! * line[c]!;
          rows[r]![6]! -= line[r]! * off;
        }
      }
    }
    rows.forEach((row, r) => (row[r] = row[r]! * (1 + damping) + 1e-12));
    const change = solveLinear(rows);
    if (!change) break;
    const next: Pose = {
      turned: multiply(rotation(change.slice(0, 3) as Vec), pose.turned),
      moved: pose.moved.map((v, k) => v + change[3 + k]!) as Vec,
    };
    const nextMiss = missOf(next, group, seen);
    if (nextMiss < miss) {
      const settled = miss - nextMiss < 1e-10;
      pose = next;
      miss = nextMiss;
      damping = Math.max(damping / 10, 1e-9);
      if (settled) break;
    } else {
      damping *= 10;
      if (damping > 1e6) break;
    }
  }
  return { pose, miss };
}

/** Where all six corners would be for the cube that best matches `group`. */
function fitCube(seen: readonly Point[], group: readonly number[]): Point[] | null {
  const middle = [0, 1].map((k) => group.reduce((sum, i) => sum + seen[i]![k]!, 0) / group.length);
  const reach = Math.max(
    ...group.map((i) => Math.hypot(seen[i]![0] - middle[0]!, seen[i]![1] - middle[1]!)),
  );
  if (reach < 1e-4) return null;
  const depth = 2.3 / reach;
  const roll = Math.atan2(seen[2]![1] - seen[3]![1], seen[2]![0] - seen[3]![0]);

  let best: ReturnType<typeof refine> | null = null;
  // From above, turned a little either way: the ways a cube is held up to a camera.
  for (const spin of [0, roll]) {
    for (const yaw of [-0.5, 0.5]) {
      const tilted = multiply(rotation([0.8, 0, 0]), rotation([0, yaw, 0]));
      const start: Pose = {
        turned: multiply(rotation([0, 0, spin]), tilted),
        moved: [middle[0]! * depth, middle[1]! * depth, depth],
      };
      const found = refine(start, group, seen);
      if (!best || found.miss < best.miss) best = found;
    }
  }
  if (!best || !Number.isFinite(best.miss) || best.pose.moved[2] < 3) return null;

  const { pose } = best;
  const corners = CUBE.map((corner) => place(pose, corner));
  if (corners.some((corner) => corner[2] < 0.1)) return null;
  // The top and front must face the camera, or this is the cube seen inside out.
  for (const face of [TOP, FRONT]) {
    const centre = [0, 1, 2].map((k) => face.reduce((sum, i) => sum + corners[i]![k]!, 0) / 4);
    if (centre.reduce((sum, v, k) => sum + v * (v - pose.moved[k]!), 0) >= 0) return null;
  }
  return corners.map(([x, y, z]) => [x / z, y / z]);
}

export interface Repaired {
  points: Point[];
  /** How many corners agree with one rigid cube. Under four means there is probably no cube. */
  agreeing: number;
}

/**
 * A cube is rigid, so any four corners say where the other two must be. This
 * tries every group, keeps the cube that agrees with the most corners, and
 * moves only the ones that don't fit it.
 */
export function repairCorners({ points, sure }: Corners, width: number, height: number): Repaired {
  const seen = points.map(([x, y]): Point => [(x - width / 2) / width, (y - height / 2) / width]);
  let best: { cost: number; cube: Point[]; miss: number[] } | null = null;
  for (const group of GROUPS) {
    const cube = fitCube(seen, group);
    if (!cube) continue;
    const size = Math.max(
      Math.hypot(cube[2]![0] - cube[3]![0], cube[2]![1] - cube[3]![1]),
      1 / width,
    );
    const miss = cube.map(([x, y], i) => Math.hypot(x - seen[i]![0], y - seen[i]![1]) / size);
    const cost = miss.reduce(
      (sum, m, i) => sum + Math.min(m / TOLERANCE, 1) ** 2 * (0.2 + sure[i]!),
      0,
    );
    if (!best || cost < best.cost) best = { cost, cube, miss };
  }
  const agreeing = best ? best.miss.filter((m) => m < TOLERANCE).length : 0;
  if (!best || agreeing < 4) return { points, agreeing };
  const { cube, miss } = best;
  return {
    agreeing,
    points: points.map((point, i) =>
      miss[i]! < TOLERANCE
        ? point
        : [cube[i]![0] * width + width / 2, cube[i]![1] * width + height / 2],
    ),
  };
}
