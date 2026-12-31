/**
 * A sticker model of the 2×2 and 3×3. A state holds one colour per sticker,
 * face by face in U R F D L B order and row by row as the unfolded net reads.
 * Every move is a fixed permutation of those stickers, built once from the
 * geometry and reused.
 */
export type FaceKey = "U" | "R" | "F" | "D" | "L" | "B";

export const FACES: readonly FaceKey[] = ["U", "R", "F", "D", "L", "B"];

/** `state[sticker]` is the index into `FACES` of the colour showing there. */
export type CubeState = Uint8Array;

export type Vec = readonly [number, number, number];
type Axis = 0 | 1 | 2;

/** Outward normal and in-plane axes of each face, matching the unfolded net. */
const GEOMETRY: Record<FaceKey, { normal: Vec; right: Vec; down: Vec }> = {
  U: { normal: [0, 1, 0], right: [1, 0, 0], down: [0, 0, 1] },
  R: { normal: [1, 0, 0], right: [0, 0, -1], down: [0, -1, 0] },
  F: { normal: [0, 0, 1], right: [1, 0, 0], down: [0, -1, 0] },
  D: { normal: [0, -1, 0], right: [1, 0, 0], down: [0, 0, -1] },
  L: { normal: [-1, 0, 0], right: [0, 0, 1], down: [0, -1, 0] },
  B: { normal: [0, 0, -1], right: [-1, 0, 0], down: [0, -1, 0] },
};

export interface Sticker {
  /** Cubie centre, in half-cubie units so every coordinate is a whole number. */
  pos: Vec;
  normal: Vec;
}

const stickerKey = ({ pos, normal }: Sticker) => `${pos.join()}|${normal.join()}`;

const stickerCache = new Map<number, Sticker[]>();

/** Every sticker of an N×N cube, in state order. */
export function stickersOf(size: number): Sticker[] {
  let stickers = stickerCache.get(size);
  if (stickers) return stickers;

  stickers = [];
  const edge = size - 1;
  for (const face of FACES) {
    const { normal, right, down } = GEOMETRY[face];
    for (let row = 0; row < size; row += 1) {
      for (let col = 0; col < size; col += 1) {
        const x = 2 * col - edge;
        const y = 2 * row - edge;
        const at = (axis: Axis) => normal[axis] * edge + right[axis] * x + down[axis] * y;
        stickers.push({ pos: [at(0), at(1), at(2)], normal });
      }
    }
  }
  stickerCache.set(size, stickers);
  return stickers;
}

/** Right-handed quarter turn about an axis. */
function rotate([x, y, z]: Vec, axis: Axis, dir: 1 | -1): Vec {
  // `0 - n` rather than `-n`, so no coordinate ever becomes -0.
  if (axis === 0) return dir === 1 ? [x, 0 - z, y] : [x, z, 0 - y];
  if (axis === 1) return dir === 1 ? [z, y, 0 - x] : [0 - z, y, x];
  return dir === 1 ? [0 - y, x, z] : [y, 0 - x, z];
}

/** The face a move turns with: its axis, and which end of the axis it is on. */
const AXES: Record<FaceKey, { axis: Axis; sign: 1 | -1 }> = {
  U: { axis: 1, sign: 1 },
  D: { axis: 1, sign: -1 },
  R: { axis: 0, sign: 1 },
  L: { axis: 0, sign: -1 },
  F: { axis: 2, sign: 1 },
  B: { axis: 2, sign: -1 },
};

/** Slices and rotations turn in the direction of one face. */
const FOLLOWS: Record<string, FaceKey> = { M: "L", E: "D", S: "F", x: "R", y: "U", z: "F" };

/** Which way a layer turns, and which pieces are in it. */
export interface Layer {
  axis: Axis;
  /** The direction of one clockwise quarter turn about that axis. */
  dir: 1 | -1;
  has: (pos: Vec) => boolean;
}

function layerOf(size: number, name: string): Layer | null {
  const lower = name.toUpperCase() as FaceKey;
  const face = FOLLOWS[name] ?? (name[0] === name[0]!.toLowerCase() ? lower : (name[0] as FaceKey));
  const rotation = name === "x" || name === "y" || name === "z";
  const slice = name === "M" || name === "E" || name === "S";
  const wide = !rotation && !slice && (name.endsWith("w") || name !== name.toUpperCase());
  // A 2×2 has no layers inside its two faces.
  if ((slice || wide) && size < 3) return null;

  const { axis, sign } = AXES[face];
  const has = (pos: Vec) => {
    if (rotation) return true;
    const depth = pos[axis] * sign;
    if (slice) return depth === 0;
    return depth >= (wide ? size - 3 : size - 1);
  };
  return { axis, dir: sign === 1 ? -1 : 1, has };
}

interface Move {
  /** `next[target[i]] = state[i]` for one clockwise quarter turn. */
  target: Uint8Array;
  turns: number;
}

const permutations = new Map<string, Uint8Array>();

function permutation(size: number, name: string): Uint8Array | null {
  const id = `${size}${name}`;
  const cached = permutations.get(id);
  if (cached) return cached;

  const layer = layerOf(size, name);
  if (!layer) return null;
  const { axis, dir, has } = layer;

  const stickers = stickersOf(size);
  const index = new Map(stickers.map((sticker, i) => [stickerKey(sticker), i]));
  const target = Uint8Array.from(stickers, (sticker, i) => {
    if (!has(sticker.pos)) return i;
    const moved = {
      pos: rotate(sticker.pos, axis, dir),
      normal: rotate(sticker.normal, axis, dir),
    };
    return index.get(stickerKey(moved))!;
  });
  permutations.set(id, target);
  return target;
}

/** Face turns, wide turns (`Rw` or `r`), slices and rotations. */
const TOKEN = /^([URFDLB]w?|[urfdlb]|[MESxyz])(2'?|')?$/;

function parseMove(size: number, token: string): Move | null {
  const match = TOKEN.exec(token);
  if (!match) return null;
  const target = permutation(size, match[1]!);
  if (!target) return null;
  const suffix = match[2];
  return { target, turns: suffix?.startsWith("2") ? 2 : suffix === "'" ? 3 : 1 };
}

/** The layer a 3×3 move turns, and by how much, for drawing it partway. */
export function turningOf(token: string): (Layer & { angle: number }) | null {
  const match = TOKEN.exec(token);
  const layer = match && layerOf(3, match[1]!);
  if (!layer) return null;
  const quarters = match[2]?.startsWith("2") ? 2 : match[2] === "'" ? -1 : 1;
  return { ...layer, angle: (quarters * layer.dir * Math.PI) / 2 };
}

export function solvedState(size: number): CubeState {
  const perFace = size * size;
  return Uint8Array.from({ length: 6 * perFace }, (_, i) => Math.floor(i / perFace));
}

/**
 * The state after a move sequence, leaving the input as it was. Null when the
 * sequence contains notation this cube cannot make.
 */
export function applyMoves(state: CubeState, sequence: string): CubeState | null {
  const size = Math.sqrt(state.length / 6);
  let current = state.slice();
  let next = state.slice();
  for (const token of sequence.replace(/\u2019/g, "'").split(/\s+/)) {
    if (!token) continue;
    const move = parseMove(size, token);
    if (!move) return null;
    for (let turn = 0; turn < move.turns; turn += 1) {
      for (let i = 0; i < current.length; i += 1) next[move.target[i]!] = current[i]!;
      [current, next] = [next, current];
    }
  }
  return current;
}

/** The colours on each face after a scramble, for drawing the net. */
export function computeFacelets(scramble: string, size: number): Record<FaceKey, FaceKey[]> | null {
  if (!scramble.trim()) return null;
  const state = applyMoves(solvedState(size), scramble);
  if (!state) return null;

  const perFace = size * size;
  return Object.fromEntries(
    FACES.map((face, f) => [
      face,
      Array.from(state.subarray(f * perFace, (f + 1) * perFace), (colour) => FACES[colour]!),
    ]),
  ) as Record<FaceKey, FaceKey[]>;
}
