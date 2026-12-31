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
  dark: "Too dark to see the cube",
  none: "No cube in view",
};

/** With a working camera, the line is about reading the cube. */
function readerStatus({ state, scramble, view }: Reader): string {
  if (state === "loading") return "Loading the cube reader";
  if (state === "unsupported") return "This browser can't find splits.";
  if (state === "too-slow") return "This computer is too slow to find splits.";
  if (state === "failed") return "The cube reader stopped working.";
  if (view && view !== "cube") return VIEW_PROBLEMS[view];
  if (scramble === "matches") return "Scramble matches";
  if (scramble === "slip") return "One move off the scramble";
  return view ? "Cube in view" : STATUS.ready;
}

/** The live preview, mirrored like any webcam view. The recording is not. */
export function CameraTile({
  camera,
  reader,
  compact,
}: {
  camera: Camera;
  reader: Reader;
  /** A result is under the time, so the preview gives it room. */
  compact: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const { state, stream, retry } = camera;
  const broken = state !== "ready" && state !== "starting" && state !== "off";
  const badView = state === "ready" && reader.view !== null && reader.view !== "cube";
  const readerFailed = state === "ready" && reader.state === "failed";

  useEffect(() => {
    if (video.current) video.current.srcObject = stream;
  }, [stream]);

  return (
    <div
      className={cn(
        "pointer-events-auto relative aspect-video overflow-hidden rounded-lg bg-ink-850 transition-[width] duration-500 ease-in-out",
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
          stream
            ? cn(
                "bottom-1 left-1 rounded-sm bg-black/70 px-1.5",
                badView ? "text-warn" : "text-chalk",
              )
            : "inset-0 grid place-content-center px-2 text-center text-muted",
        )}
      >
        {state === "ready" ? readerStatus(reader) : STATUS[state]}
        {broken || readerFailed ? (
          <button
            type="button"
            onClick={readerFailed ? reader.retry : retry}
            className="ml-1 cursor-pointer text-chalk underline underline-offset-2"
          >
            Try again
          </button>
        ) : null}
      </p>
    </div>
  );
}
