import { describe, expect, it } from "vitest";
import { realTurns } from "./countTurns";

/** "R U@30" is an R, then a U 30 ms later. Turns are 120 ms apart unless they say so. */
function count(sequence: string): number {
  let ms = 0;
  const turns = sequence.split(" ").map((token) => {
    const [move, gap] = token.split("@");
    ms += Number(gap ?? 120);
    return { ms, move: move! };
  });
  return realTurns(turns).length;
}

describe("realTurns", () => {
  it("counts plain turns, and a half turn once", () => {
    expect(count("R U R' U'")).toBe(4);
    expect(count("R2 D2 R2")).toBe(3);
  });

  it("joins a half turn the camera caught midway", () => {
    expect(count("R@0 U U@64 R'")).toBe(3);
    expect(count("M U M@97 U2")).toBe(4);
    expect(count("U M M@97 U2")).toBe(3);
  });

  it("keeps two quarter turns with a look in between", () => {
    expect(count("U U@400")).toBe(2);
  });

  it("drops a turn that is taken straight back, but not a slower one", () => {
    expect(count("R U@50 U'@40 F")).toBe(2);
    expect(count("R U U'@300 F")).toBe(4);
  });

  it("ignores turning the whole cube, also in the middle of a half turn", () => {
    expect(count("x y2 z'")).toBe(0);
    expect(count("R y@30 F@30")).toBe(1);
    expect(count("r x'@40")).toBe(1);
  });

  it("counts U and D' done together as two, and an M turn as one", () => {
    expect(count("U D'@40")).toBe(2);
    expect(count("E y@30")).toBe(2);
    expect(count("M'")).toBe(1);
    expect(count("S")).toBe(1);
  });

  it("sees a half turn with the opposite layer turning in between", () => {
    expect(count("U D@40 U@40")).toBe(2);
  });
});
