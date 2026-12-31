/** Finds the turns of a finished solve. On its own thread, so the camera's status keeps up meanwhile. */
import { explain, type Recorded } from "../lib/reading/solveReading";
import type { FromSolver } from "./readerMessages";

self.onmessage = ({ data }: MessageEvent<{ solveId: string; recorded: Recorded }>) => {
  const { solveId, recorded } = data;
  self.postMessage({ type: "done", solveId, outcome: explain(recorded) } satisfies FromSolver);
};
