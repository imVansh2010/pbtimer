import { useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { boundariesOf, MARK_LABELS, moveBoundary, PHASE_LABELS, SURE } from "../../analysis/splits";
import { seconds } from "../../analysis/report";
import type { Change } from "../../analysis/compare";
import { cn } from "../../lib/cn";
import type { Pause, Split } from "../../lib/types";
import { phaseFill } from "./changeColors";

interface TimelineProps {
  solveMs: number;
  splits: Split[];
  pauses: Pause[];
  /** How each phase compares with the usual, once there is one. */
  changes: Array<Change | undefined>;
  /** Marks placed so far, while the phases are being marked. */
  marks: number[];
  /** Moved every frame by the player, without rendering. */
  playheadRef: RefObject<HTMLDivElement | null>;
  onSeek: (ms: number) => void;
  /** Null when the splits are only for looking at. */
  onSplitsChange: ((splits: Split[]) => void) | null;
}

export function Timeline({
  solveMs,
  splits,
  pauses,
  changes,
  marks,
  playheadRef,
  onSeek,
  onSplitsChange,
}: TimelineProps) {
  // Held here while dragging, so storage is written once, on release.
  const [draft, setDraft] = useState<Split[] | null>(null);
  const shown = draft ?? splits;
  const boundaries = onSplitsChange ? boundariesOf(shown) : [];
  const at = (ms: number) => `${Math.min(100, Math.max(0, (ms / solveMs) * 100))}%`;

  const msAt = (event: PointerEvent<HTMLElement>) => {
    const track = event.currentTarget.closest("[data-track]")!.getBoundingClientRect();
    return Math.min(1, Math.max(0, (event.clientX - track.left) / track.width)) * solveMs;
  };

  function scrub(event: PointerEvent<HTMLDivElement>) {
    if (event.type === "pointerdown") {
      if (event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
    } else if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
      return;
    }
    onSeek(msAt(event));
  }

  function drag(event: PointerEvent<HTMLButtonElement>, index: number) {
    event.stopPropagation();
    if (event.type === "pointerdown") {
      event.currentTarget.setPointerCapture(event.pointerId);
      setDraft(splits);
      return;
    }
    if (!draft) return;
    if (event.type === "pointermove") {
      const next = moveBoundary(draft, index, msAt(event), solveMs);
      setDraft(next);
      onSeek(boundariesOf(next)[index]!);
      return;
    }
    if (draft !== splits) onSplitsChange?.(draft);
    setDraft(null);
  }

  function nudge(event: KeyboardEvent, index: number) {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    const ms = boundaries[index]! + step * (event.shiftKey ? 500 : 50);
    const next = moveBoundary(splits, index, ms, solveMs);
    onSplitsChange?.(next);
    onSeek(boundariesOf(next)[index]!);
  }

  return (
    <div className="px-3 select-none">
      <div
        data-track
        onPointerDown={scrub}
        onPointerMove={scrub}
        className="relative h-14 cursor-pointer touch-none rounded-lg bg-white/[0.04]"
      >
        {shown.map((split, i) => (
          <div
            key={split.phase}
            className={cn(
              "absolute inset-y-0 flex flex-col justify-center overflow-hidden rounded-md border-x border-ink-950 px-1.5 leading-tight",
              phaseFill(split.phase, changes[i]),
              split.confidence < SURE && "border-dashed border-chalk/60",
            )}
            style={{ left: at(split.startMs), width: at(split.endMs - split.startMs) }}
          >
            <span className="truncate text-[12px] font-medium text-chalk">
              {PHASE_LABELS[split.phase]}
            </span>
            <span className="truncate font-mono text-[12px] tabular-nums text-chalk">
              {seconds(split.endMs - split.startMs)}
            </span>
          </div>
        ))}

        {pauses.map((pause) => (
          <div
            key={pause.startMs}
            title={`Pause, ${seconds(pause.endMs - pause.startMs)}`}
            className="hatched pointer-events-none absolute bottom-0 h-3"
            style={{ left: at(pause.startMs), width: at(pause.endMs - pause.startMs) }}
          />
        ))}

        {marks.map((ms, i) => (
          <div
            key={i}
            title={MARK_LABELS[i]}
            className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-accent"
            style={{ left: at(ms) }}
          />
        ))}

        <div
          ref={playheadRef}
          className="pointer-events-none absolute -inset-y-1 left-0 w-0.5 -translate-x-1/2 rounded-full bg-chalk"
        />

        {boundaries.map((ms, index) => (
          <button
            key={index}
            type="button"
            role="slider"
            aria-label={MARK_LABELS[index]}
            aria-valuemin={0}
            aria-valuemax={solveMs}
            aria-valuenow={ms}
            aria-valuetext={seconds(ms)}
            title={`${MARK_LABELS[index]}: drag, or use the arrow keys`}
            onPointerDown={(event) => drag(event, index)}
            onPointerMove={(event) => drag(event, index)}
            onPointerUp={(event) => drag(event, index)}
            onPointerCancel={(event) => drag(event, index)}
            onKeyDown={(event) => nudge(event, index)}
            className="group absolute top-full flex h-7 w-6 -translate-x-1/2 cursor-ew-resize touch-none justify-center pointer-coarse:h-11 pointer-coarse:w-9"
            style={{ left: at(ms) }}
          >
            <span className="mt-1 h-3.5 w-1.5 rounded-full bg-chalk-dim transition-colors group-hover:bg-accent group-focus-visible:bg-accent" />
          </button>
        ))}
      </div>
      <div className={cn("h-2", boundaries.length > 0 && "h-7 pointer-coarse:h-11")} />
    </div>
  );
}
