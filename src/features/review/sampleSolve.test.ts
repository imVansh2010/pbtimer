import { expect, it } from "vitest";
import { buildReport } from "../../analysis/report";
import { sampleSolve } from "./sampleSolve";

it("is a complete solve, from first turn to last layer", () => {
  const { solve, earlier } = sampleSolve();
  const { splits, pauses, cases } = solve.analysis!;
  expect(splits.map(({ phase }) => phase)).toEqual(["cross", "f2l", "oll", "pll"]);
  expect(splits.at(-1)!.endMs).toBeLessThanOrEqual(solve.ms);
  expect(cases).toEqual({ oll: "5", pll: "Ab" });
  expect(pauses.length).toBeGreaterThan(0);
  expect(buildReport(solve, earlier)!.hasUsual).toBe(true);
});
