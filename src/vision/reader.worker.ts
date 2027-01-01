/**
 * Reads the cube in the background, so the timer never waits for it. Frames
 * queue up while the models are busy. A slow computer finishes later, but reads
 * the same frames.
 */
import { FRAME, type Picture } from "../lib/reading/image";
import { readCube, type CubeSight } from "../lib/reading/readCube";
import { ScrambleCheck } from "../lib/reading/scrambleCheck";
import { explain, SolveReading, type Recorded } from "../lib/reading/solveReading";
import { brightnessOf, ViewCheck, type View } from "../lib/reading/viewCheck";
import { loadModels, type Mode, type Models } from "./models";
import type { FromReader, FromSolver, ToReader } from "./readerMessages";

const say = (message: FromReader) => self.postMessage(message);
const fail = (error: unknown) =>
  say({ type: "failed", reason: error instanceof Error ? error.message : String(error) });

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

async function start(mode: Mode) {
  models = await loadModels(mode);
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
  const next = viewCheck.add(sight, brightnessOf(picture), performance.now());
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
    await start("processor");
    return readCube(picture, models!.corners, models!.faces);
  }
}

/** Solves handed to the solver that it hasn't answered yet. */
const unsolved = new Map<string, Recorded>();
let solver: Worker | null = null;

function solve(solveId: string, recorded: Recorded) {
  if (solver) {
    unsolved.set(solveId, recorded);
    solver.postMessage({ solveId, recorded });
  } else {
    say({ type: "done", solveId, outcome: explain(recorded) });
  }
}

/** Without its own thread the search still works. The camera's status just waits for it. */
function solveHere(problem: string) {
  console.warn("Finding turns on the reader's own thread.", problem);
  solver?.terminate();
  solver = null;
  const left = [...unsolved];
  unsolved.clear();
  for (const [solveId, recorded] of left) solve(solveId, recorded);
}

try {
  solver = new Worker(new URL("./solver.worker.ts", import.meta.url), { type: "module" });
  solver.onmessage = ({ data }: MessageEvent<FromSolver>) => {
    unsolved.delete(data.solveId);
    say(data);
  };
  solver.onerror = (event) => solveHere(event.message);
} catch (error) {
  solveHere(String(error));
}

/** Everything runs in the order it arrived. */
let line: Promise<void> = Promise.resolve();

let broken = false;

function queue(job: () => Promise<void> | void) {
  line = line.then(job);
  line.catch((error: unknown) => {
    // Everything behind a broken job fails with it, and one report is enough.
    if (broken) return;
    broken = true;
    console.error("The cube reader stopped.", error);
    fail(error);
  });
}

self.onmessage = ({ data }: MessageEvent<ToReader>) => {
  switch (data.type) {
    case "start":
      queue(() => start(data.mode));
      break;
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
        solve(data.solveId, reading.recorded(data.startedAt, data.solveMs));
      });
      break;
    case "discard":
      attempts.delete(data.attempt);
  }
};
