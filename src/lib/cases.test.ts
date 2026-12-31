import { describe, expect, it } from "vitest";
import { algorithmFor, caseIds, caseName, caseOf, caseState, isCaseId, SKIP } from "./cases";
import { applyMoves, solvedState } from "./cube";
import { phaseProgress } from "./cubePhases";

const TURNS = ["", "U", "U2", "U'"];
const after = (moves: string) => applyMoves(solvedState(3), moves)!;

describe("the case lists", () => {
  it("has 57 OLLs and 21 PLLs, all different", () => {
    for (const [phase, count] of [
      ["oll", 57],
      ["pll", 21],
    ] as const) {
      const ids = caseIds(phase);
      expect(ids).toHaveLength(count);
      // Two cases that looked alike would come back under one name.
      expect(ids.map((id) => caseOf(phase, caseState(phase, id)!, "D"))).toEqual(ids);
    }
  });

  it("only touches what it should", () => {
    for (const id of caseIds("oll")) {
      expect(phaseProgress(caseState("oll", id)!, "D"), id).toMatchObject({ pairs: 4, oll: false });
    }
    for (const id of caseIds("pll")) {
      expect(phaseProgress(caseState("pll", id)!, "D"), id).toMatchObject({
        oll: true,
        solved: false,
      });
    }
  });

  it("covers every possible last layer", () => {
    // Sune, OLL 45, a T perm and turns of the top can make any last layer at all.
    const seen = new Set<string>();
    let line = [solvedState(3)];
    seen.add(String(line[0]));
    const steps = [
      "U",
      algorithmFor("oll", "27")!,
      algorithmFor("oll", "45")!,
      "R U R' U' R' F R2 U' R' U' R U R' F'",
    ];
    while (line.length) {
      const next = [];
      for (const state of line) {
        for (const step of steps) {
          const reached = applyMoves(state, step)!;
          const key = String(reached);
          if (seen.has(key)) continue;
          seen.add(key);
          next.push(reached);
          expect(caseOf("oll", reached, "D")).not.toBeNull();
          if (phaseProgress(reached, "D").oll) expect(caseOf("pll", reached, "D")).not.toBeNull();
        }
      }
      line = next;
    }
    // 4! edges x 4! corners / 2, times 2^3 edge flips and 3^3 corner twists.
    expect(seen.size).toBe(62_208);
  }, 30_000);
});

describe("caseOf", () => {
  it("knows a case from any angle and any cross color", () => {
    for (const turn of TURNS) {
      const sune = applyMoves(caseState("oll", "27")!, `${turn} x y'`)!;
      expect(caseOf("oll", sune, "D")).toBe("27");
      const swapped = applyMoves(caseState("pll", "T")!, `${turn} z2 y`)!;
      expect(caseOf("pll", swapped, "D")).toBe("T");
    }
    // The same insert, seen by someone who builds the cross on green.
    const onGreen = after("x' F U R U' R' F' x");
    expect(phaseProgress(onGreen, "F").pairs + phaseProgress(onGreen, "B").pairs).toBe(4);
    const cross = phaseProgress(onGreen, "F").pairs === 4 ? "F" : "B";
    expect(caseOf("oll", onGreen, cross)).toBe("45");
  });

  it("tells mirrored cases apart", () => {
    expect(caseOf("oll", caseState("oll", "26")!, "D")).toBe("26");
    expect(caseOf("pll", caseState("pll", "Ua")!, "D")).toBe("Ua");
    expect(caseOf("pll", caseState("pll", "Ub")!, "D")).toBe("Ub");
  });

  it("calls a finished layer a skip, turned or not", () => {
    for (const turn of TURNS) {
      expect(caseOf("oll", after(turn), "D")).toBe(SKIP);
      expect(caseOf("pll", after(turn), "D")).toBe(SKIP);
    }
  });
});

it("names cases and checks ids", () => {
  expect(caseName("oll", "21")).toBe("OLL 21");
  expect(caseName("pll", "Ja")).toBe("Ja perm");
  expect(caseName("pll", SKIP)).toBe("PLL skip");
  expect(isCaseId("oll", "57")).toBe(true);
  expect(isCaseId("oll", "58")).toBe(false);
  expect(isCaseId("pll", "toString")).toBe(false);
});
