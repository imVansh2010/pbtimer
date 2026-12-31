/** One video frame in, 18 stickers out. The models are passed in, so this runs the same in a worker and in tests. */
import { FRONT, peaks, repairCorners, TOP, type Corners } from "./corners";
import {
  FACE_SIZE,
  flatten,
  FRAME,
  stickerPixels,
  toPlanes,
  type Picture,
  type Point,
} from "./image";

/** Runs a model on a batch and gives back its raw output. */
export type Net = (input: Float32Array, shape: readonly number[]) => Promise<Float32Array>;

export interface CubeSight {
  /** Six corners in the model's input pixels, repaired. */
  points: Point[];
  /** The corners as the model gave them, before the repair. */
  found: Corners;
  /** Corners that agree with one rigid cube. */
  agreeing: number;
  /** The model's average confidence in the corners. */
  sure: number;
  /** 18 stickers by 7 classes, before any comparing. */
  logits: Float32Array;
  /** The Lab colors inside each sticker. */
  pixels: Float32Array[];
}

export async function readCube(picture: Picture, corners: Net, faces: Net): Promise<CubeSight> {
  const { width, height } = FRAME;
  const heat = await corners(toPlanes([picture.data], width * height), [1, 3, height, width]);
  const found = peaks(heat, width / 4, height / 4);
  const { points, agreeing } = repairCorners(found, width, height);
  const flat = [TOP, FRONT].map((face) =>
    flatten(
      picture,
      face.map((i) => points[i]!),
    ),
  );
  const logits = await faces(toPlanes(flat, FACE_SIZE * FACE_SIZE), [2, 3, FACE_SIZE, FACE_SIZE]);
  return {
    points,
    found,
    agreeing,
    sure: found.sure.reduce((a, b) => a + b, 0) / found.sure.length,
    logits,
    pixels: flat.flatMap(stickerPixels),
  };
}
