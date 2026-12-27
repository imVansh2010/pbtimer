import { useEffect, useRef } from "react";
import { cn } from "../../lib/cn";
import type { Camera, CameraState } from "../../vision/useCamera";

const STATUS: Record<CameraState, string> = {
  off: "Camera off",
  starting: "Starting camera",
  ready: "Camera ready",
  denied: "Camera blocked. Allow it in your browser's site settings.",
  missing: "No camera found",
  busy: "Another app is using the camera",
  failed: "The camera stopped working",
};

/** The live preview, mirrored like any webcam view. The recording is not. */
export function CameraTile({
  camera,
  compact,
}: {
  camera: Camera;
  /** A result is under the time, so the preview gives it room. */
  compact: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const { state, stream, retry } = camera;
  const broken = state !== "ready" && state !== "starting" && state !== "off";

  useEffect(() => {
    if (video.current) video.current.srcObject = stream;
  }, [stream]);

  return (
    <div
      className={cn(
        "pointer-events-auto relative aspect-video w-44 overflow-hidden rounded-lg bg-ink-850 transition-[width] duration-500 ease-in-out",
        compact
          ? "@min-[700px]:w-[min(24rem,42svh,max(11rem,50cqw-12rem))]"
          : "@min-[700px]:w-[min(24rem,42svh)]",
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
            ? "bottom-1 left-1 rounded-sm bg-black/70 px-1.5 text-chalk"
            : "inset-0 grid place-content-center px-2 text-center text-muted",
        )}
      >
        {STATUS[state]}
        {broken ? (
          <button
            type="button"
            onClick={retry}
            className="cursor-pointer text-chalk underline underline-offset-2"
          >
            Try again
          </button>
        ) : null}
      </p>
    </div>
  );
}
