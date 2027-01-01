import { describe, expect, it } from "vitest";
import { allowLessMemory } from "./sharedMemory";

/** Stands in for a phone that refuses to reserve more than `most` pages. */
function phone(most: number) {
  const asked: number[] = [];
  class Memory {
    maximum: number;
    constructor({ maximum = 0 }: WebAssembly.MemoryDescriptor) {
      asked.push(maximum);
      if (maximum > most) throw new RangeError("Out of memory");
      this.maximum = maximum;
    }
  }
  const wasm = { Memory: Memory as unknown as typeof WebAssembly.Memory };
  allowLessMemory(wasm);
  return { wasm, asked };
}

const ENGINE = { initial: 256, maximum: 65536, shared: true };

describe("allowLessMemory", () => {
  it("leaves a request that works alone", () => {
    const { wasm, asked } = phone(65536);
    expect(new wasm.Memory(ENGINE)).toBeInstanceOf(wasm.Memory);
    expect(asked).toEqual([65536]);
  });

  it("asks for less until the phone agrees", () => {
    const { wasm } = phone(20000);
    expect(new wasm.Memory(ENGINE)).toMatchObject({ maximum: 16384 });
  });

  it("passes on the error when nothing is small enough", () => {
    const { wasm } = phone(1000);
    expect(() => new wasm.Memory(ENGINE)).toThrow("Out of memory");
  });

  it("only touches shared memory", () => {
    const { wasm, asked } = phone(1000);
    expect(() => new wasm.Memory({ initial: 1, maximum: 65536 })).toThrow();
    expect(asked).toHaveLength(1);
  });
});
