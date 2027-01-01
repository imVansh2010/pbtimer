import { useEffect, useRef } from "react";
import { cn } from "../../lib/cn";
import type { Camera, CameraState } from "../../vision/useCamera";
import type { View } from "../../lib/reading/viewCheck";
import type { Reader } from "../../vision/useReader";

const STATUS: Record<CameraState, string> = {
  off: "Camera off",
  starting: "Starting camera",
  ready: "Camera ready",
  denied: "Camera blocked. Allow it in your browser's site settings.",
  missing: "No camera found",
  busy: "Another app is using the camera",
  failed: "The camera stopped working",
};

const VIEW_PROBLEMS: Record<Exclude<View, "cube">, string> = {
  "cut-off": "Cube partly out of view",
  "one-side": "Only sees one side. Show the top and front.",
  dark: "Too dark to see the cube",
  none: "No cube in view",
};

const TONES = { good: "text-good", warn: "text-warn", plain: "text-chalk" };

interface Status {
  text: string;
  tone: keyof typeof TONES;
}

/** With a working camera, the line is about reading the cube. */
function readerStatus({ state, scramble, view }: Reader): Status {
  const plain = (text: string): Status => ({ text, tone: "plain" });
  if (state === "loading") return plain("Loading the cube reader");
  if (state === "unsupported") return plain("This browser can't find splits.");
  if (state === "too-slow") return plain("This computer is too slow to find splits.");
  if (state === "failed") return plain("The cube reader stopped working.");
  if (view && view !== "cube") return { text: VIEW_PROBLEMS[view], tone: "warn" };
  if (scramble === "matches") return { text: "Scramble matches", tone: "good" };
  if (scramble === "slip") return { text: "One move off the scramble", tone: "warn" };
  return view ? { text: "Cube in view", tone: "good" } : plain(STATUS.ready);
}

/** The live preview, mirrored like any webcam view. The recording is not. */
export function CameraTile({
  camera,
  reader,
  compact,
  attempting,
  running,
}: {
  camera: Camera;
  reader: Reader;
  /** A result is under the time, so the preview gives it room. */
  compact: boolean;
  /** Taps go through it, so one here still works the timer. */
  attempting: boolean;
  /** The view isn't checked during the solve itself, so there is no news to show. */
  running: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const { state, stream, retry } = camera;
  const broken = state !== "ready" && state !== "starting" && state !== "off";
  const status: Status =
    state === "ready" ? readerStatus(reader) : { text: STATUS[state], tone: "plain" };
  const readerFailed = state === "ready" && reader.state === "failed";

  useEffect(() => {
    if (video.current) video.current.srcObject = stream;
  }, [stream]);

  return (
    <div
      className={cn(
        !attempting && "pointer-events-auto",
        "relative aspect-video overflow-hidden rounded-lg bg-ink-850 transition-[width] duration-500 ease-in-out",
        compact
          ? "w-32 @min-[700px]:w-[min(24rem,42svh,max(11rem,50cqw-12rem))]"
          : "w-44 @min-[700px]:w-[min(24rem,42svh)]",
      )}
    >
      {stream ? (
        <video
          ref={video}
          autoPlay
          muted
          playsInline
          aria-label="Camera preview"
          className="size-full -scale-x-100 animate-[fade-in_600ms_ease-out] object-cover"
        />
      ) : null}
      <p
        role="status"
        className={cn(
          "absolute text-[12px] leading-4",
          running && state === "ready" && !readerFailed && "invisible",
          stream
            ? cn("bottom-1 left-1 rounded-sm bg-black/70 px-1.5", TONES[status.tone])
            : "inset-0 grid place-content-center px-2 text-center text-muted",
        )}
      >
        {status.text}
        {broken || readerFailed ? (
          <button
            type="button"
            onClick={readerFailed ? reader.retry : retry}
            className="ml-1 cursor-pointer text-chalk underline underline-offset-2"
          >
            Try again
          </button>
        ) : null}
        {/* A phone has no console to look in, so the reason has to be on screen. */}
        {readerFailed && reader.reason ? (
          <span className="line-clamp-3 text-[11px] text-muted">{reader.reason}</span>
        ) : null}
      </p>
    </div>
  );
}
