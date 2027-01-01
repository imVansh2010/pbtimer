/** WebAssembly counts memory in pages of 64 KB. */
const MB = 16;
/** Tried in turn. The models themselves need far less than the smallest. */
const LIMITS = [2048 * MB, 1024 * MB, 512 * MB, 256 * MB];

/**
 * The model engine reserves up to 4 GB before it does anything, and iPhones
 * refuse that with "Out of memory". This makes a refused request ask for less.
 * Call it before the engine loads.
 */
export function allowLessMemory(wasm: { Memory: typeof WebAssembly.Memory }): void {
  wasm.Memory = new Proxy(wasm.Memory, {
    construct(Memory, [asked]: [WebAssembly.MemoryDescriptor]) {
      try {
        return new Memory(asked);
      } catch (error) {
        const { shared, maximum, initial } = asked;
        if (!shared || maximum === undefined) throw error;
        for (const limit of LIMITS) {
          if (limit >= maximum || limit < initial) continue;
          try {
            return new Memory({ ...asked, maximum: limit });
          } catch {
            // Still too much, so try the next one.
          }
        }
        throw error;
      }
    },
  });
}
