import { useCallback, useEffect, useRef, useState } from "react";
import { generateScramble } from "../lib/scramble";
import type { PuzzleId } from "../lib/types";

/** The current scramble, with the next one generated ahead of time. */
export function useScramble(puzzle: PuzzleId) {
  /** Empty while the first scramble, or one asked for early, is on its way. */
  const [scramble, setScramble] = useState("");

  /** The scramble after this one; settled or not, `next` just waits for it. */
  const upcoming = useRef<Promise<string> | null>(null);
  /** Only the newest request may reach the screen. */
  const latest = useRef(0);

  const show = useCallback(
    (pending: Promise<string>) => {
      const request = ++latest.current;
      upcoming.current = null;
      // Cleared rather than left up: a solve finished while the new scramble is
      // loading would otherwise be saved with the previous one.
      setScramble("");
      void pending.then((text) => {
        if (latest.current !== request) return;
        setScramble(text);
        upcoming.current = generateScramble(puzzle);
      });
    },
    [puzzle],
  );

  useEffect(() => {
    show(generateScramble(puzzle));
    return () => {
      latest.current += 1;
    };
  }, [puzzle, show]);

  const next = useCallback(() => {
    show(upcoming.current ?? generateScramble(puzzle));
  }, [puzzle, show]);

  return { scramble, loading: scramble === "", next };
}
