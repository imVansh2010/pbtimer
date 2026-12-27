import { useCallback, useEffect, useRef, useState } from "react";

/** The video of one solve. Only the newest is kept, and only in memory. */
export interface Clip {
  solveId: string;
  url: string;
  /** Where in the video the timer started. */
  offsetMs: number;
  /** File extension for downloads. */
  extension: "mp4" | "webm";
  frameRate: number;
}

/** MP4 first: its recordings report a length and seek cleanly. */
const TYPES = ["video/mp4;codecs=avc1", "video/webm;codecs=vp9", "video/webm"];
/** Keep filming this long after the timer stops, so the last turn is all there. */
const TAIL_MS = 1000;

function startRecording(stream: MediaStream) {
  const mimeType = TYPES.find((type) => MediaRecorder.isTypeSupported(type));
  const recorder = new MediaRecorder(stream, {
    ...(mimeType ? { mimeType } : {}),
    videoBitsPerSecond: 5_000_000,
  });
  const parts: Blob[] = [];
  recorder.ondataavailable = (event) => parts.push(event.data);
  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });
  // Timed from the call: the `start` event can arrive a second late.
  const startedAt = performance.now();
  recorder.start();

  const stop = () => {
    if (recorder.state !== "inactive") recorder.stop();
  };

  return {
    discard: stop,
    async finish() {
      window.setTimeout(stop, TAIL_MS);
      await stopped;
      const type = recorder.mimeType || mimeType || "video/webm";
      return { blob: new Blob(parts, { type }), startedAt };
    },
  };
}

/**
 * Records each attempt. It starts when the attempt does and is thrown away
 * unless `finish` claims it for a solve. Every attempt gets its own recorder,
 * so the tail of one can overlap the start of the next.
 */
export function useRecorder(stream: MediaStream | null, attempting: boolean) {
  const current = useRef<ReturnType<typeof startRecording> | null>(null);
  const [clip, setClip] = useState<Clip | null>(null);
  /** The solve whose video is still being written. */
  const [savingId, setSavingId] = useState<string | null>(null);

  useEffect(() => {
    if (attempting && stream && !current.current) {
      try {
        current.current = startRecording(stream);
      } catch (error) {
        // The solve still counts; it just has no video.
        console.warn("Could not record this solve", error);
      }
    } else if (!attempting && current.current) {
      current.current.discard();
      current.current = null;
    }
  }, [attempting, stream]);

  useEffect(() => () => current.current?.discard(), []);

  useEffect(() => {
    if (!clip) return;
    return () => URL.revokeObjectURL(clip.url);
  }, [clip]);

  const finish = useCallback(
    (solveId: string, solveStartedAt: number) => {
      const recording = current.current;
      if (!recording) return;
      current.current = null;
      setSavingId(solveId);
      const frameRate = stream?.getVideoTracks()[0]?.getSettings().frameRate ?? 30;

      void recording.finish().then(({ blob, startedAt }) => {
        // A quicker solve may have started saving in the meantime.
        setSavingId((id) => (id === solveId ? null : id));
        if (blob.size === 0) return;
        setClip({
          solveId,
          url: URL.createObjectURL(blob),
          offsetMs: Math.max(0, solveStartedAt - startedAt),
          extension: blob.type.includes("mp4") ? "mp4" : "webm",
          frameRate,
        });
      });
    },
    [stream],
  );

  return { clip, savingId, finish };
}
