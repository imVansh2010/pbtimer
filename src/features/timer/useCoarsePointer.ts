import { useSyncExternalStore } from "react";

/** Phones and tablets drive the timer by touching it, not by pressing space. */
const COARSE_POINTER = "(pointer: coarse)";

// One MediaQueryList, shared: the snapshot is read on every render, and a new
// one per frame is needless work while the timer runs.
let coarseQuery: MediaQueryList | null = null;
function query(): MediaQueryList {
  coarseQuery ??= window.matchMedia(COARSE_POINTER);
  return coarseQuery;
}

function subscribe(onChange: () => void) {
  const media = query();
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

export function readCoarsePointer(): boolean {
  return query().matches;
}

export function useCoarsePointer(): boolean {
  return useSyncExternalStore(subscribe, readCoarsePointer, () => false);
}
