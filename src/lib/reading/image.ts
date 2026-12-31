/** Pixel work for reading a cube: flattening a face to a square, and measuring its colors. */

/** RGBA, row by row, as a canvas gives it. */
export interface Picture {
  data: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}

export type Point = [number, number];

/** What the models were trained on. */
export const FRAME = { width: 384, height: 216 } as const;
export const FACE_SIZE = 96;

/** The eight numbers that map the corners of a square onto four points. */
function squareToQuad(low: number, high: number, quad: readonly Point[]): number[] {
  const from: Point[] = [
    [low, low],
    [high, low],
    [high, high],
    [low, high],
  ];
  const rows = from.flatMap(([x, y], i) => {
    const [u, v] = quad[i]!;
    return [
      [x, y, 1, 0, 0, 0, -x * u, -y * u, u],
      [0, 0, 0, x, y, 1, -x * v, -y * v, v],
    ];
  });
  return solveLinear(rows) ?? [0, 0, quad[0]![0], 0, 0, quad[0]![1], 0, 0];
}

/** Gaussian elimination. Each row holds its right-hand side last. Null when there is no single answer. */
export function solveLinear(rows: number[][]): number[] | null {
  const n = rows.length;
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) {
      if (Math.abs(rows[row]![col]!) > Math.abs(rows[pivot]![col]!)) pivot = row;
    }
    if (Math.abs(rows[pivot]![col]!) < 1e-12) return null;
    [rows[col], rows[pivot]] = [rows[pivot]!, rows[col]!];
    const top = rows[col]!;
    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const line = rows[row]!;
      const factor = line[col]! / top[col]!;
      if (factor === 0) continue;
      for (let k = col; k <= n; k += 1) line[k]! -= factor * top[k]!;
    }
  }
  return rows.map((row, i) => row[n]! / row[i]!);
}

/**
 * One face of the cube as a flat RGB square, values 0 to 255. A little margin
 * is kept around it, so a slightly wrong corner still works.
 */
export function flatten(picture: Picture, quad: readonly Point[]): Float32Array {
  const { data, width, height } = picture;
  const margin = FACE_SIZE / 16;
  const h = squareToQuad(margin, FACE_SIZE - margin, quad);
  const out = new Float32Array(FACE_SIZE * FACE_SIZE * 3);
  const clampX = (v: number) => Math.min(width - 1, Math.max(0, v));
  const clampY = (v: number) => Math.min(height - 1, Math.max(0, v));

  let at = 0;
  for (let y = 0; y < FACE_SIZE; y += 1) {
    for (let x = 0; x < FACE_SIZE; x += 1) {
      const w = h[6]! * x + h[7]! * y + 1;
      const sx = (h[0]! * x + h[1]! * y + h[2]!) / w;
      const sy = (h[3]! * x + h[4]! * y + h[5]!) / w;
      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const fx = sx - x0;
      const fy = sy - y0;
      const left = clampX(x0);
      const right = clampX(x0 + 1);
      const above = clampY(y0) * width;
      const below = clampY(y0 + 1) * width;
      for (let c = 0; c < 3; c += 1) {
        const upper =
          data[(above + left) * 4 + c]! * (1 - fx) + data[(above + right) * 4 + c]! * fx;
        const lower =
          data[(below + left) * 4 + c]! * (1 - fx) + data[(below + right) * 4 + c]! * fx;
        out[at] = upper * (1 - fy) + lower * fy;
        at += 1;
      }
    }
  }
  return out;
}

/** Interleaved RGB (or RGBA) pictures as the models take them: one plane per channel, 0 to 1. */
export function toPlanes(pictures: ArrayLike<number>[], pixels: number): Float32Array {
  const out = new Float32Array(pictures.length * 3 * pixels);
  pictures.forEach((picture, p) => {
    const step = picture.length / pixels;
    for (let c = 0; c < 3; c += 1) {
      const start = (p * 3 + c) * pixels;
      for (let i = 0; i < pixels; i += 1) out[start + i] = picture[i * step + c]! / 255;
    }
  });
  return out;
}

const linear = (v: number) => {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const curve = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);

/** Lab, with brightness counting for less because shadows change it most. */
function toLab(r: number, g: number, b: number): [number, number, number] {
  const [lr, lg, lb] = [linear(r), linear(g), linear(b)];
  const x = curve((0.412453 * lr + 0.35758 * lg + 0.180423 * lb) / 0.950456);
  const y = curve(0.212671 * lr + 0.71516 * lg + 0.072169 * lb);
  const z = curve((0.019334 * lr + 0.119193 * lg + 0.950227 * lb) / 1.088754);
  return [(116 * y - 16) * 0.55, 500 * (x - y), 200 * (y - z)];
}

/** The Lab colors inside each of a flat face's nine stickers, leaving out the edges. */
export function stickerPixels(face: Float32Array): Float32Array[] {
  const cell = FACE_SIZE / 3;
  const edge = Math.round(cell * 0.14);
  const inner = cell - 2 * edge;
  return Array.from({ length: 9 }, (_, sticker) => {
    const top = Math.floor(sticker / 3) * cell + edge;
    const left = (sticker % 3) * cell + edge;
    const out = new Float32Array(inner * inner * 3);
    let at = 0;
    for (let y = top; y < top + inner; y += 1) {
      for (let x = left; x < left + inner; x += 1) {
        const i = (y * FACE_SIZE + x) * 3;
        out.set(toLab(face[i]!, face[i + 1]!, face[i + 2]!), at);
        at += 3;
      }
    }
    return out;
  });
}
