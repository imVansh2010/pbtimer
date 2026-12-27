import { describe, expect, it, vi } from "vitest";
import { generateScramble } from "./scramble";

// Fails on purpose, so the local fallback generator is what runs.
vi.mock("cubing/scramble", () => ({
  randomScrambleForEvent: () => Promise.reject(new Error("no worker")),
}));

describe("fallback 4×4 scramble", () => {
  it("never turns one layer twice around a move on the same axis", async () => {
    const axis = (move: string) => ["UD", "RL", "FB"].findIndex((pair) => pair.includes(move[0]!));
    for (let run = 0; run < 500; run += 1) {
      const layers = (await generateScramble("444")).split(" ").map((m) => m.replace(/['2]/, ""));
      expect(layers).toHaveLength(44);
      layers.forEach((layer, i) => {
        if (i > 0) expect(layer).not.toBe(layers[i - 1]);
        if (i > 1 && axis(layer) === axis(layers[i - 1]!)) expect(layer).not.toBe(layers[i - 2]);
      });
    }
  });
});
