import { describe, expect, it } from "vitest";
import type { Point } from "./image";
import { sightOf } from "./testFrames";
import { brightnessOf, ViewCheck } from "./viewCheck";

const CUBE = sightOf([]);
const EMPTY = sightOf([], { agreeing: 2, sure: 0.1 });

const watch = (frames: number, sight = CUBE, brightness = 120, check = new ViewCheck()) => {
  let view = null;
  for (let i = 0; i < frames; i += 1) view = check.add(sight, brightness);
  return view;
};

describe("ViewCheck", () => {
  it("sees a cube quickly, and takes a little longer to say there is none", () => {
    expect(watch(2)).toBe("cube");
    expect(watch(3, EMPTY)).toBeNull();
    expect(watch(4, EMPTY)).toBe("none");
  });

  it("ignores a hand passing in front, but not a cube being taken away", () => {
    const check = new ViewCheck();
    watch(5, CUBE, 120, check);
    expect(watch(3, EMPTY, 120, check)).toBe("cube");
    expect(watch(1, EMPTY, 120, check)).toBe("none");
    expect(watch(2, CUBE, 120, check)).toBe("cube");
  });

  it("blames the light only when it is dark and no cube shows", () => {
    expect(watch(4, EMPTY, 20)).toBe("dark");
    expect(watch(4, CUBE, 20)).toBe("cube");
  });

  it("notices a corner past the edge", () => {
    const at = (x: number) => sightOf([], { points: [[x, 100] as Point] });
    expect(watch(3, at(383))).toBe("cube");
    // A repaired corner can be off by a few pixels.
    expect(watch(3, at(390))).toBe("cube");
    expect(watch(3, at(395))).toBe("cut-off");
  });

  /** Only these corners show. The rest are behind a hand or out of the picture. */
  const only = (shown: Record<number, Point>) =>
    sightOf([], {
      agreeing: 0,
      sure: 0.3,
      found: {
        points: Array.from({ length: 6 }, (_, i) => shown[i] ?? [200, 100]),
        sure: Array.from({ length: 6 }, (_, i) => (shown[i] ? 0.9 : 0.1)),
      },
    });

  it("notices a cube that is mostly out of the picture", () => {
    // The two right corners of the top, at the left edge.
    expect(watch(3, only({ 1: [5, 90], 2: [15, 110] }))).toBe("cut-off");
    // The front corners of the top, at the bottom edge.
    expect(watch(3, only({ 2: [220, 205], 3: [150, 205] }))).toBe("cut-off");
    // The same spot twice isn't a cube.
    expect(watch(4, only({ 1: [5, 90], 2: [7, 91] }))).toBe("none");
  });

  it("doesn't call a whole cube cut off because fingers cover its corners", () => {
    // Held low: the bottom corners are at the edge, with the cube above them.
    expect(watch(4, only({ 4: [220, 205], 5: [150, 205] }))).toBe("none");
    expect(watch(4, only({ 1: [200, 90], 2: [190, 110] }))).toBe("none");
  });
});

it("measures brightness", () => {
  const picture = (value: number) => ({
    data: new Uint8ClampedArray(64 * 4).fill(value),
    width: 8,
    height: 8,
  });
  expect(brightnessOf(picture(0))).toBe(0);
  expect(brightnessOf(picture(200))).toBeCloseTo(200);
});
