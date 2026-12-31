/**
 * Reads the cube in the background, so the timer never waits for it. Frames
 * queue up while the models are busy. A slow computer finishes later, but reads
 * the same frames.
 */
import { FRAME, type Picture } from "../lib/reading/image";
import { readCube, type CubeSight } from "../lib/reading/readCube";
import { ScrambleCheck } from "../lib/reading/scrambleCheck";
import { SolveReading } from "../lib/reading/solveReading";
import { brightnessOf, ViewCheck, type View } from "../lib/reading/viewCheck";
import { loadModels, type Models } from "./models";
import type { FromReader, FromSolver, ToReader } from "./readerMessages";

const say = (message: FromReader) => self.postMessage(message);

/** A frame that takes this long means the graphics chip has hung. */
const STUCK_MS = 15_000;

let models: Models | null = null;
const attempts = new Map<number, SolveReading>();
let check: { scramble: string; judge: ScrambleCheck } | null = null;
/** Frames closer together than this look the same, so they don't get a vote each. */
const VOTE_GAP_MS = 200;
let lastVote = 0;
const viewCheck = new ViewCheck();
let view: View | null = null;
let glancing = false;

const canvas = new OffscreenCanvas(FRAME.width, FRAME.height);
const context = canvas.getContext("2d", { willReadFrequently: true })!;

/** Copies the pixels out at once, because a waiting bitmap can hold on to graphics memory. */
function pixelsOf(frame: ImageBitmap): Picture {
  context.drawImage(frame, 0, 0, FRAME.width, FRAME.height);
  frame.close();
  return context.getImageData(0, 0, FRAME.width, FRAME.height);
}

async function start(only?: "wasm") {
  models = await loadModels(only);
  say({ type: "ready", backend: models.backend, frameMs: models.frameMs });
}

function withinTime<T>(work: Promise<T>): Promise<T> {
  let timer = 0;
  const late = new Promise<never>((_, reject) => {
    timer = self.setTimeout(
      () => reject(new Error("The graphics chip stopped answering")),
      STUCK_MS,
    );
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

function watch(sight: CubeSight, picture: Picture) {
  const next = viewCheck.add(sight, brightnessOf(picture));
  if (next === view) return;
  view = next;
  say({ type: "view", view });
}

async function look(picture: Picture): Promise<CubeSight> {
  const using = models!;
  if (using.backend === "wasm") return readCube(picture, using.corners, using.faces);
  try {
    return await withinTime(readCube(picture, using.corners, using.faces));
  } catch (error) {
    // Sleep, a driver update or another program can take the graphics chip away mid-solve.
    console.warn("Switching to the processor to read cubes.", error);
    using.release();
    await start("wasm");
    return readCube(picture, models!.corners, models!.faces);
  }
}

const solver = new Worker(new URL("./solver.worker.ts", import.meta.url), { type: "module" });
solver.onmessage = ({ data }: MessageEvent<FromSolver>) => say(data);
solver.onerror = (event) => {
  console.error("Finding the turns of a solve failed.", event.message);
  say({ type: "failed" });
};

/** Everything runs in the order it arrived. */
let line: Promise<void> = start().catch((error: unknown) => {
  console.error("The cube reader didn't load.", error);
  say({ type: "failed" });
  throw error;
});

function queue(job: () => Promise<void> | void) {
  line = line.then(job);
  line.catch((error: unknown) => {
    // Loading already reported itself.
    if (!models) return;
    console.error("The cube reader stopped.", error);
    say({ type: "failed" });
  });
}

self.onmessage = ({ data }: MessageEvent<ToReader>) => {
  switch (data.type) {
    case "scramble":
      queue(() => {
        const judge = data.scramble ? new ScrambleCheck(data.scramble) : null;
        check = judge && { scramble: data.scramble, judge };
      });
      break;
    case "glance": {
      // Only the newest view of the cube matters here, so don't let these pile up.
      if (glancing || !models) return data.frame.close();
      glancing = true;
      const picture = pixelsOf(data.frame);
      queue(async () => {
        glancing = false;
        const sight = await look(picture);
        watch(sight, picture);
        const now = performance.now();
        if (!check || now - lastVote < VOTE_GAP_MS) return;
        lastVote = now;
        say({ type: "scramble", scramble: check.scramble, verdict: check.judge.add(sight) });
      });
      break;
    }
    case "begin":
      attempts.set(data.attempt, new SolveReading(data.scramble || null));
      break;
    case "frame": {
      const picture = pixelsOf(data.frame);
      queue(async () => {
        // A cancelled attempt has nobody waiting for it.
        const reading = attempts.get(data.attempt);
        if (reading) {
          const sight = await look(picture);
          reading.add(data.ms, sight);
          if (data.watch) watch(sight, picture);
        }
        say({ type: "read" });
      });
      break;
    }
    case "finish":
      queue(() => {
        const reading = attempts.get(data.attempt);
        attempts.delete(data.attempt);
        if (!reading) return;
        const recorded = reading.recorded(data.startedAt, data.solveMs);
        solver.postMessage({ solveId: data.solveId, recorded });
      });
      break;
    case "discard":
      attempts.delete(data.attempt);
  }
};
