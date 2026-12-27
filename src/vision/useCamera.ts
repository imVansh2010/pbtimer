import { useCallback, useEffect, useState } from "react";

export type CameraState = "off" | "starting" | "ready" | "denied" | "missing" | "busy" | "failed";

const ERRORS: Record<string, CameraState> = {
  NotAllowedError: "denied",
  SecurityError: "denied",
  NotFoundError: "missing",
  OverconstrainedError: "missing",
  NotReadableError: "busy",
  AbortError: "busy",
};

export interface Camera {
  state: CameraState;
  stream: MediaStream | null;
  /** Ask for the camera again after a failure. */
  retry: () => void;
}

/** Holds the webcam open for as long as `enabled` is true. Video only. */
export function useCamera(enabled: boolean): Camera {
  const [state, setState] = useState<CameraState>("off");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) {
      setState("off");
      return;
    }
    let cancelled = false;
    let opened: MediaStream | null = null;
    setState("starting");

    async function open() {
      // Only secure pages (https or localhost) have `mediaDevices`.
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
        setState("failed");
        return;
      }
      try {
        const media = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            width: { ideal: 1280 },
            height: { ideal: 720 },
            frameRate: { ideal: 60 },
            facingMode: "user",
          },
        });
        if (cancelled) {
          media.getTracks().forEach((track) => track.stop());
          return;
        }
        opened = media;
        // Unplugging the camera ends the track without any other notice.
        media.getVideoTracks()[0]?.addEventListener("ended", () => {
          if (cancelled) return;
          setStream(null);
          setState("failed");
        });
        setStream(media);
        setState("ready");
      } catch (error) {
        if (!cancelled) {
          setState((error instanceof DOMException && ERRORS[error.name]) || "failed");
        }
      }
    }
    void open();

    return () => {
      cancelled = true;
      opened?.getTracks().forEach((track) => track.stop());
      setStream(null);
    };
  }, [enabled, attempt]);

  const retry = useCallback(() => setAttempt((count) => count + 1), []);

  return { state, stream, retry };
}
