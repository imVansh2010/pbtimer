import { useEffect, useRef } from "react";
import { VideoOff } from "lucide-react";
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
export function CameraTile({ camera }: { camera: Camera }) {
  const video = useRef<HTMLVideoElement>(null);
  const { state, stream, retry } = camera;
  const broken = state !== "ready" && state !== "starting" && state !== "off";

  useEffect(() => {
    if (video.current) video.current.srcObject = stream;
  }, [stream]);

  return (
    <div className="pointer-events-auto w-40 sm:w-52">
      <div className="grid aspect-video place-items-center overflow-hidden rounded-xl border border-white/[0.08] bg-ink-900">
        {stream ? (
          <video
            ref={video}
            autoPlay
            muted
            playsInline
            aria-label="Camera preview"
            className="size-full -scale-x-100 object-cover"
          />
        ) : (
          <VideoOff className="size-5 text-faint" aria-hidden="true" />
        )}
      </div>
      <p role="status" className="mt-1.5 pl-4 text-[11px] leading-4 text-faint">
        {STATUS[state]}
        {broken ? (
          <button
            type="button"
            onClick={retry}
            className="ml-1.5 cursor-pointer text-accent underline underline-offset-2"
          >
            Try again
          </button>
        ) : null}
      </p>
    </div>
  );
}
