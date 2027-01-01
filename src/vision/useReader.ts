import { useCallback, useEffect, useRef, useState } from "react";
import { FRAME } from "../lib/reading/image";
import type { Outcome } from "../lib/reading/solveReading";
import type { Verdict } from "../lib/reading/scrambleCheck";
import type { View } from "../lib/reading/viewCheck";
import type { Mode } from "./models";
import type { FromReader, ToReader } from "./readerMessages";

export type ReaderState =
  | "off"
  | "loading"
  | "ready"
  /** Works, but splits arrive a while after the solve. */
  | "slow"
  /** So slow that it isn't worth the wait. */
  | "too-slow"
  /** This browser is missing something the reader needs. */
  | "unsupported"
  | "failed";

/** A 30 fps video needs a frame read every 33 ms to keep up. */
const SLOW_MS = 40;
/** At this speed a 15 second solve takes over two minutes to read. */
const TOO_SLOW_MS = 300;

/** Gaps between frames. A 60 fps camera gives twice what tracking needs. */
const GAP_MS = { glance: 100, slowGlance: 250, inspection: 100, solve: 28 };
/** Frames allowed to wait, about 150 MB. Past this every other one is skipped. */
const MAX_WAITING = 450;
/** Frames show up a little after they were filmed, so wait for the last ones. */
const TAIL_MS = 300;

/** A reader that fails is started again in the next of these, with a clean slate. */
const MODES: readonly Mode[] = ["best", "processor", "one-thread"];

const supported = () =>
  typeof Worker !== "undefined" &&
  typeof WebAssembly !== "undefined" &&
  typeof OffscreenCanvas !== "undefined" &&
  typeof createImageBitmap !== "undefined" &&
  "requestVideoFrameCallback" in HTMLVideoElement.prototype;

interface ReaderOptions {
  stream: MediaStream | null;
  scramble: string;
  /** From the first press until the solve is recorded. */
  attempting: boolean;
  /** The clock is running, so every frame counts. */
  running: boolean;
  onRead: (solveId: string, outcome: Outcome) => void;
}

/**
 * Sends camera frames to the reader worker and passes on what it finds. The
 * timer and the recording don't depend on it: if it fails, solves are only
 * missing their automatic splits.
 */
export function useReader({ stream, scramble, attempting, running, onRead }: ReaderOptions) {
  const [state, setState] = useState<ReaderState>("off");
  const [verdict, setVerdict] = useState<{ scramble: string; verdict: Verdict } | null>(null);
  /** Whether a cube is in the picture. Null until the reader can say. */
  const [view, setView] = useState<View | null>(null);
  /** The solve being read, after it ended. */
  const [readingId, setReadingId] = useState<string | null>(null);
  /** Which start this is, and how it runs. `again` makes a new start of the same mode. */
  const [start, setStart] = useState({ mode: 0, again: 0 });
  /** What went wrong, in the browser's words. */
  const [reason, setReason] = useState("");

  const worker = useRef<Worker | null>(null);
  const waiting = useRef(0);
  const attempt = useRef<number | null>(null);
  /** The attempt whose last frames are still coming in. */
  const tail = useRef<number | null>(null);
  const attemptCount = useRef(0);
  const live = useRef({ scramble, running, onRead, slow: false });
  useEffect(() => {
    live.current = { scramble, running, onRead, slow: state === "slow" };
  });

  const send = useCallback((message: ToReader, transfer: Transferable[] = []) => {
    worker.current?.postMessage(message, transfer);
  }, []);

  // Stays up once started, so turning the camera off and on again is quick.
  const wanted = stream !== null;
  const [started, setStarted] = useState(false);
  useEffect(() => {
    if (wanted) setStarted(true);
  }, [wanted]);

  useEffect(() => {
    if (!started) return;
    if (!supported()) {
      setState("unsupported");
      return;
    }
    setState("loading");
    setView(null);
    const reader = new Worker(new URL("./reader.worker.ts", import.meta.url), { type: "module" });
    worker.current = reader;
    waiting.current = 0;

    const fail = (why: string) => {
      if (worker.current !== reader) return;
      reader.terminate();
      worker.current = null;
      attempt.current = null;
      setReadingId(null);
      setView(null);
      if (start.mode + 1 < MODES.length) {
        setStart({ ...start, mode: start.mode + 1 });
        return;
      }
      setReason(why);
      setState("failed");
    };
    reader.onerror = (event) => {
      console.error("The cube reader crashed.", event.message);
      fail(event.message);
    };
    reader.onmessage = ({ data }: MessageEvent<FromReader>) => {
      switch (data.type) {
        case "ready":
          setState(
            data.frameMs > TOO_SLOW_MS ? "too-slow" : data.frameMs > SLOW_MS ? "slow" : "ready",
          );
          break;
        case "failed":
          fail(data.reason);
          break;
        case "view":
          setView(data.view);
          break;
        case "scramble":
          setVerdict((old) =>
            old?.scramble === data.scramble && old.verdict === data.verdict
              ? old
              : { scramble: data.scramble, verdict: data.verdict },
          );
          break;
        case "read":
          waiting.current -= 1;
          break;
        case "done":
          setReadingId((id) => (id === data.solveId ? null : id));
          live.current.onRead(data.solveId, data.outcome);
      }
    };
    reader.postMessage({ type: "start", mode: MODES[start.mode]! } satisfies ToReader);
    return () => {
      reader.terminate();
      if (worker.current === reader) worker.current = null;
      attempt.current = null;
      setReadingId(null);
    };
  }, [started, start]);

  const reading = state === "ready" || state === "slow";

  useEffect(() => {
    if (reading) send({ type: "scramble", scramble });
  }, [reading, scramble, send]);

  useEffect(() => {
    if (attempting && stream && reading && attempt.current === null) {
      attempt.current = attemptCount.current += 1;
      send({ type: "begin", attempt: attempt.current, scramble: live.current.scramble });
    } else if (!attempting && attempt.current !== null) {
      // `finish` takes the attempt first, so one still here was cancelled.
      send({ type: "discard", attempt: attempt.current });
      attempt.current = null;
    }
  }, [attempting, stream, reading, send]);

  useEffect(() => {
    if (!stream || !reading) return;
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    void video.play().catch(() => {});

    let stopped = false;
    let last = -Infinity;
    let skipped = false;
    const onFrame = (now: number, info: VideoFrameCallbackMetadata) => {
      if (stopped) return;
      video.requestVideoFrameCallback(onFrame);
      // When it was filmed, if the browser says, or else when it arrived.
      const filmed = info.captureTime;
      const ms = filmed !== undefined && Math.abs(now - filmed) < 1000 ? filmed : now;

      const target = attempt.current ?? tail.current;
      const gap =
        target === null
          ? live.current.slow
            ? GAP_MS.slowGlance
            : GAP_MS.glance
          : live.current.running || attempt.current === null
            ? GAP_MS.solve
            : GAP_MS.inspection;
      if (ms - last < gap) return;
      if (target !== null && waiting.current > MAX_WAITING) {
        skipped = !skipped;
        if (skipped) return;
      }
      last = ms;

      // The middle 16:9 of the picture, which is also what the preview shows.
      const { videoWidth: w, videoHeight: h } = video;
      if (!w || !h) return;
      const width = Math.min(w, (h * FRAME.width) / FRAME.height);
      const height = Math.min(h, (w * FRAME.height) / FRAME.width);
      if (target !== null) waiting.current += 1;
      const watch = attempt.current !== null && !live.current.running;
      createImageBitmap(video, (w - width) / 2, (h - height) / 2, width, height, {
        resizeWidth: FRAME.width,
        resizeHeight: FRAME.height,
        resizeQuality: "high",
      }).then(
        (frame) => {
          if (stopped || !worker.current) return frame.close();
          send(
            target === null
              ? { type: "glance", frame }
              : { type: "frame", attempt: target, ms, watch, frame },
            [frame],
          );
        },
        () => {
          if (target !== null) waiting.current -= 1;
        },
      );
    };
    video.requestVideoFrameCallback(onFrame);
    return () => {
      stopped = true;
      video.srcObject = null;
    };
  }, [stream, reading, send]);

  const finish = useCallback(
    (solveId: string, startedAt: number, solveMs: number) => {
      const id = attempt.current;
      if (id === null) return;
      attempt.current = null;
      tail.current = id;
      setReadingId(solveId);
      window.setTimeout(() => {
        if (tail.current === id) tail.current = null;
        send({ type: "finish", attempt: id, solveId, startedAt, solveMs });
      }, TAIL_MS);
    },
    [send],
  );

  const retry = useCallback(() => setStart(({ again }) => ({ mode: 0, again: again + 1 })), []);

  return {
    state: wanted ? state : ("off" as const),
    reason,
    /** What the camera makes of the current scramble. Null while it can't tell. */
    scramble: verdict?.scramble === scramble ? verdict.verdict : null,
    view: wanted ? view : null,
    readingId,
    finish,
    retry,
  };
}

export type Reader = ReturnType<typeof useReader>;
