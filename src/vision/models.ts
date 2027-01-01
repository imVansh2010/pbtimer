/**
 * Loads the two models on the fastest thing that works: the graphics chip if
 * there is a usable one, otherwise the processor. Only the reader worker
 * imports this, so none of it loads until the camera is on.
 */
import type { InferenceSession, Tensor } from "onnxruntime-web";
import { FACE_SIZE, FRAME } from "../lib/reading/image";
import type { Net } from "../lib/reading/readCube";
import { allowLessMemory } from "./sharedMemory";

export type Backend = "webgpu" | "wasm";

/** How to run the models, from fastest to most likely to work. */
export type Mode = "best" | "processor" | "one-thread";

export interface Models {
  backend: Backend;
  corners: Net;
  faces: Net;
  /** How long both models take on one frame. */
  frameMs: number;
  release: () => void;
}

const FILES = { corners: "/models/corners.onnx", faces: "/models/faces.onnx" };
const SHAPES = {
  corners: [1, 3, FRAME.height, FRAME.width],
  faces: [2, 3, FACE_SIZE, FACE_SIZE],
} as const;

/** Extra processor threads need special page headers. Without them this is 1. */
const threads = (mode: Mode) =>
  mode !== "one-thread" && self.crossOriginIsolated
    ? Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) >> 1))
    : 1;

/**
 * Safari, and every browser on an iPhone. The graphics version of the engine
 * eats memory there until the page dies (microsoft/onnxruntime issue 26827).
 */
const isSafari = () =>
  /AppleWebKit/.test(navigator.userAgent) && !/Chrom/.test(navigator.userAgent);

async function hasGraphics(): Promise<boolean> {
  if (isSafari()) return false;
  const gpu = (navigator as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
  if (!gpu) return false;
  const adapter = (await gpu.requestAdapter().catch(() => null)) as {
    isFallbackAdapter?: boolean;
    info?: { isFallbackAdapter?: boolean };
  } | null;
  // A "fallback adapter" is the processor pretending, which is slower than using it directly.
  return Boolean(adapter && !adapter.isFallbackAdapter && !adapter.info?.isFallbackAdapter);
}

async function download(path: string): Promise<Uint8Array> {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

const volume = (shape: readonly number[]) => shape.reduce((a, b) => a * b, 1);

/**
 * A made-up picture and what the models should say about it. Some graphics
 * drivers run without errors and still get the numbers wrong. Exporting new
 * models means updating these.
 */
const testInput = (shape: readonly number[]) =>
  Float32Array.from({ length: volume(shape) }, (_, i) => ((i * 7919) % 1000) / 1000);
const TEST_POINTS = { corners: [500, 9000, 20000], faces: [3, 40, 100] } as const;
const EXPECTED = { corners: [-10.864, -11.651, -10.575], faces: [0.556, 0.349, 0.355] };
const CLOSE = 0.2;

async function open(
  backend: Backend,
  files: Record<keyof typeof FILES, Uint8Array>,
  mode: Mode,
): Promise<Models> {
  const ort =
    backend === "webgpu"
      ? await import("onnxruntime-web/webgpu")
      : await import("onnxruntime-web/wasm");
  ort.env.logLevel = "error";
  ort.env.wasm.numThreads = threads(mode);
  const sessions: InferenceSession[] = [];
  const release = () => sessions.forEach((session) => void session.release().catch(() => {}));

  const load = async (file: Uint8Array): Promise<Net> => {
    const session = await ort.InferenceSession.create(file, { executionProviders: [backend] });
    sessions.push(session);
    const [input, output] = [session.inputNames[0]!, session.outputNames[0]!];
    return async (data, shape) => {
      const given = new ort.Tensor("float32", data, [...shape]);
      const result: Tensor = (await session.run({ [input]: given }))[output]!;
      const values = (await result.getData()) as Float32Array;
      result.dispose();
      return values;
    };
  };

  try {
    const nets = { corners: await load(files.corners), faces: await load(files.faces) };
    // The first run is slow while everything is set up, so time later ones.
    let frameMs = Infinity;
    for (let round = 0; round < 4; round += 1) {
      const from = performance.now();
      for (const name of ["corners", "faces"] as const) {
        const values = await nets[name](testInput(SHAPES[name]), SHAPES[name]);
        const right = TEST_POINTS[name].every(
          (at, i) => Math.abs(values[at]! - EXPECTED[name][i]!) < CLOSE,
        );
        if (!right) throw new Error(`${backend} gives wrong numbers for ${name}`);
      }
      if (round > 0) frameMs = Math.min(frameMs, performance.now() - from);
    }
    return { backend, ...nets, frameMs, release };
  } catch (error) {
    release();
    throw error;
  }
}

export async function loadModels(mode: Mode): Promise<Models> {
  allowLessMemory(WebAssembly);
  const [corners, faces] = await Promise.all([download(FILES.corners), download(FILES.faces)]);
  if (mode === "best" && (await hasGraphics())) {
    try {
      return await open("webgpu", { corners, faces }, mode);
    } catch (error) {
      console.warn("Reading cubes on the processor instead of the graphics chip.", error);
    }
  }
  return open("wasm", { corners, faces }, mode);
}
