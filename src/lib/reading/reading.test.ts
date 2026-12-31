import { describe, expect, it } from "vitest";
import { applyMoves, solvedState } from "../cube";
import { ColorSamples, compareColors, COVERED, heldAs, idsOf, viewsOf } from "./colors";
import { peaks, repairCorners } from "./corners";
import { FACE_SIZE, flatten, solveLinear, stickerPixels, toPlanes, type Point } from "./image";
import { ScrambleCheck } from "./scrambleCheck";
import { inView, logitsFor, PAINT, SCRAMBLE, scrambled, sightOf } from "./testFrames";

const after = (moves: string) => inView(applyMoves(solvedState(3), moves)!);

describe("image", () => {
  it("solves equations, and says when it can't", () => {
    // x + y = 3, x - y = 1. The first row needs swapping in the second set.
    expect(solveLinear([[1, 1, 3], [1, -1, 1]])).toEqual([2, 1]); // prettier-ignore
    expect(solveLinear([[0, 2, 4], [1, 0, 3]])).toEqual([3, 2]); // prettier-ignore
    expect(solveLinear([[1, 1, 3], [2, 2, 6]])).toBeNull(); // prettier-ignore
  });

  it("flattens a face with its corners in the right places", () => {
    // Red grows to the right and green downward, so a pixel says where it came from.
    const [width, height] = [200, 200];
    const data = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i += 1) {
      data[i * 4] = i % width;
      data[i * 4 + 1] = Math.floor(i / width);
    }
    const quad: Point[] = [[40, 30], [160, 50], [150, 170], [50, 150]]; // prettier-ignore
    const flat = flatten({ data, width, height }, quad);
    const margin = FACE_SIZE / 16;
    const pixel = (x: number, y: number) => [...flat.subarray((y * FACE_SIZE + x) * 3).slice(0, 2)];
    const far = FACE_SIZE - margin;
    [
      [margin, margin],
      [far, margin],
      [far, far],
      [margin, far],
    ].forEach(([x, y], i) => {
      // prettier-ignore
      const [red, green] = pixel(x!, y!);
      expect(red).toBeCloseTo(quad[i]![0], 1);
      expect(green).toBeCloseTo(quad[i]![1], 1);
    });
  });

  it("splits a picture into color planes, skipping transparency", () => {
    const planes = toPlanes([[255, 0, 51, 9, 0, 255, 102, 9]], 2);
    [1, 0, 0, 1, 0.2, 0.4].forEach((v, i) => expect(planes[i]).toBeCloseTo(v));
  });

  it("measures white as bright and colorless", () => {
    const pixels = stickerPixels(new Float32Array(FACE_SIZE * FACE_SIZE * 3).fill(255));
    expect(pixels).toHaveLength(9);
    const [l, a, b] = pixels[4]!;
    expect(l).toBeCloseTo(100 * 0.55, 1);
    expect(a).toBeCloseTo(0, 1);
    expect(b).toBeCloseTo(0, 1);
  });
});

describe("corners", () => {
  it("finds the brightest spot of each heat map", () => {
    const [width, height] = [20, 10];
    const heat = new Float32Array(6 * width * height).fill(-12);
    for (let map = 0; map < 6; map += 1) heat[map * width * height + 4 * width + 3 + map] = 6;
    const { points, sure } = peaks(heat, width, height);
    points.forEach(([x, y], map) => {
      expect(x).toBeCloseTo((3 + map + 0.5) * 4, 1);
      expect(y).toBeCloseTo(18, 1);
    });
    expect(Math.min(...sure)).toBeGreaterThan(0.99);
  });

  /** A cube of side 3, tipped toward a camera 12 away. */
  const cube =
    [[-1.5, -1.5, 1.5], [1.5, -1.5, 1.5], [1.5, -1.5, -1.5], [-1.5, -1.5, -1.5], [1.5, 1.5, -1.5], [-1.5, 1.5, -1.5]] // prettier-ignore
      .map(([x, y, z]): Point => {
        const [s, c] = [Math.sin(0.8), Math.cos(0.8)];
        const down = c * y! - s * z!;
        const away = s * y! + c * z! + 12;
        return [192 + (384 * x!) / away, 108 + (384 * down) / away];
      });
  const sure = [0.9, 0.9, 0.9, 0.9, 0.9, 0.9];

  it("leaves a cube that makes sense alone", () => {
    const { points, agreeing } = repairCorners({ points: cube, sure }, 384, 216);
    expect(agreeing).toBe(6);
    expect(points).toEqual(cube);
  });

  it("moves a stray corner back to where it belongs", () => {
    const seen = cube.map((point, i): Point => (i === 1 ? [point[0] + 60, point[1] - 30] : point));
    const { points, agreeing } = repairCorners({ points: seen, sure }, 384, 216);
    expect(agreeing).toBe(5);
    expect(Math.hypot(points[1]![0] - cube[1]![0], points[1]![1] - cube[1]![1])).toBeLessThan(2);
  });

  it("doesn't crash when every corner lands on one spot", () => {
    const points = cube.map((): Point => [100, 100]);
    expect(repairCorners({ points, sure }, 384, 216).agreeing).toBeLessThan(4);
  });
});

describe("colors", () => {
  const views = viewsOf(SCRAMBLE)!;
  const read = inView(scrambled());

  it("recognizes how the cube is held", () => {
    expect(heldAs(read, views)!.agree).toBe(18);
    expect(heldAs(read.map((id, i) => (i < 4 ? COVERED : id)), views)!.agree).toBe(14); // prettier-ignore
    expect(heldAs(read.map((id, i) => (i < 6 ? COVERED : id)), views)).toBeNull(); // prettier-ignore
  });

  it("learns this cube's colors, then corrects a wrong guess with them", () => {
    const samples = new ColorSamples();
    expect(samples.learned()).toBeNull();
    // Turning the cube around shows every color.
    for (let i = 0; i < 6; i += 1) {
      for (const view of views) {
        const { logits, pixels } = sightOf(view);
        expect(samples.add(idsOf(logits), pixels, views)).toBe(true);
      }
    }
    const learned = samples.learned()!;
    expect(learned).toEqual(PAINT);

    // The model leans to orange, but the pixels are this cube's red.
    const guess = logitsFor([3], 1);
    const pixels = [Float32Array.from(PAINT[2]!)];
    expect(idsOf(compareColors(guess, pixels, learned))).toEqual([2]);
    expect(compareColors(guess, pixels, null)).toBe(guess);
  });
});

describe("ScrambleCheck", () => {
  const watch = (ids: number[], frames = 6, agreeing = 6) => {
    const check = new ScrambleCheck("R U F L2 D'");
    let verdict = null;
    for (let i = 0; i < frames; i += 1) verdict = check.add(sightOf(ids, { agreeing }));
    return verdict;
  };

  it("needs a few frames before it says the scramble matches", () => {
    expect(watch(after("R U F L2 D'"), 2)).toBeNull();
    expect(watch(after("R U F L2 D'"), 3)).toBe("matches");
    expect(watch(after("R U F L2 D' x' y"))).toBe("matches");
  });

  it("spots one wrong move", () => {
    expect(watch(after("R U F L D'"))).toBe("slip");
  });

  it("stays quiet about any other cube, or no cube", () => {
    expect(watch(after("B2 D R' F2 U L"))).toBeNull();
    expect(watch(after("R U F L2 D'"), 6, 3)).toBeNull();
  });
});
