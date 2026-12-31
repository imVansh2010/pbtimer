import { memo, useCallback, useEffect, useState } from "react";
import { Check, ListVideo, Timer, Trash2 } from "lucide-react";
import { cn } from "../lib/cn";
import { effectiveMs } from "../lib/stats";
import { fitDigits } from "../lib/fit";
import { formatDateTime, formatTime } from "../lib/format";
import type { Comparison } from "../analysis/compare";
import type { Penalty, Solve } from "../lib/types";
import { PhaseBar } from "../features/review/PhaseBar";

interface SolveListProps {
  solves: Solve[];
  /** How the phases of each solve compared with the usual, by solve id. */
  compared: Map<string, Comparison[]>;
  onPenalty: (id: string, penalty: Penalty) => void;
  onDelete: (id: string) => void;
  onDeleteMany: (ids: string[]) => void;
  onClear: () => void;
  /** Set for a few seconds after a delete, so it can be taken back. */
  undo: { count: number } | null;
  onUndo: () => void;
  /** The solve whose video is still around. */
  clipSolveId: string | null;
  onReview: (id: string) => void;
}

export const SolveList = memo(function SolveList({
  solves,
  compared,
  onPenalty,
  onDelete,
  onDeleteMany,
  onClear,
  undo,
  onUndo,
  clipSolveId,
  onReview,
}: SolveListProps) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());

  // A deleted solve, or a switch to another session, must not leave ids behind
  // in the selection — Delete would then send ids that no longer exist.
  useEffect(() => {
    setSelected((previous) => {
      if (previous.size === 0) return previous;
      const alive = new Set(solves.map((solve) => solve.id));
      const next = new Set([...previous].filter((id) => alive.has(id)));
      return next.size === previous.size ? previous : next;
    });
  }, [solves]);

  useEffect(() => {
    if (solves.length === 0) setSelecting(false);
  }, [solves.length]);

  const toggle = useCallback((id: string) => {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const allSelected = solves.length > 0 && selected.size === solves.length;

  return (
    <section className="relative mt-3 flex min-h-0 flex-1 flex-col lg:min-h-[14rem] border-t-2 border-white/[0.13]">
      <header className="flex h-10 shrink-0 items-center justify-between gap-2 px-3 sm:px-4">
        {selecting ? (
          <>
            <span className="min-w-0 animate-slide-in text-[12px] text-faint">
              <span className="font-mono text-chalk-dim">{selected.size}</span> of {solves.length}{" "}
              selected
            </span>
            <div className="flex shrink-0 animate-slide-in items-center gap-0.5">
              <button
                type="button"
                onClick={() =>
                  setSelected(allSelected ? new Set() : new Set(solves.map((solve) => solve.id)))
                }
                className="cursor-pointer rounded-md px-1.5 py-1 text-[12px] text-muted transition-colors hover:bg-white/[0.05] hover:text-chalk pointer-coarse:px-2.5 pointer-coarse:py-2"
              >
                {allSelected ? "None" : "All"}
              </button>
              <button
                type="button"
                disabled={selected.size === 0}
                onClick={() => {
                  onDeleteMany([...selected]);
                  setSelected(new Set());
                  setSelecting(false);
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-1 text-[12px] font-medium text-bad transition-colors hover:bg-bad/12 disabled:pointer-events-none disabled:opacity-40 pointer-coarse:px-2.5 pointer-coarse:py-2"
              >
                <Trash2 className="size-3" aria-hidden="true" />
                Delete
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelecting(false);
                  setSelected(new Set());
                }}
                className="cursor-pointer rounded-md px-1.5 py-1 text-[12px] text-faint transition-colors hover:bg-white/[0.05] hover:text-chalk pointer-coarse:px-2.5 pointer-coarse:py-2"
              >
                Done
              </button>
            </div>
          </>
        ) : (
          <>
            <h2 className="flex min-w-0 animate-fade-in items-baseline gap-1.5">
              <span className="eyebrow">Solves</span>
              <span className="font-mono text-[12px] text-faint">{solves.length}</span>
            </h2>
            <div className="flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                onClick={() => setSelecting(true)}
                disabled={solves.length === 0}
                className="cursor-pointer rounded-md px-1.5 py-1 text-[12px] text-faint transition-colors hover:bg-white/[0.05] hover:text-chalk disabled:pointer-events-none disabled:opacity-40 pointer-coarse:px-2.5 pointer-coarse:py-2"
              >
                Select
              </button>
              <button
                type="button"
                onClick={onClear}
                disabled={solves.length === 0}
                className="cursor-pointer rounded-md px-1.5 py-1 text-[12px] text-faint transition-colors hover:bg-bad/10 hover:text-bad disabled:pointer-events-none disabled:opacity-40 pointer-coarse:px-2.5 pointer-coarse:py-2"
              >
                Clear
              </button>
            </div>
          </>
        )}
      </header>

      {solves.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-10 text-center">
          <Timer className="size-5 text-faint" aria-hidden="true" />
          <p className="text-[13.5px] text-muted">No solves in this session yet</p>
          <p className="text-[12px] leading-5 text-faint">
            <span className="pointer-coarse:hidden">
              Hold <kbd className="kbd">space</kbd>, then release to start.
            </span>
            <span className="hidden pointer-coarse:inline">
              Hold the timer, then release to start.
            </span>
          </p>
        </div>
      ) : (
        <ul className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-3 sm:px-2">
          {solves.map((solve, index) => {
            const number = solves.length - index;
            const value = effectiveMs(solve);
            const isPlus2 = solve.penalty === "plus2";
            const isDnf = solve.penalty === "dnf";
            const checked = selected.has(solve.id);
            const usual = compared.get(solve.id);
            const open = selecting ? checked : expanded === solve.id;
            const showScramble = !selecting && expanded === solve.id;
            // With a mouse, row actions wait for the row to be pointed at, tabbed
            // into or opened. Touch has no hover, so there they always show.
            const quiet =
              !showScramble &&
              "pointer-fine:pointer-events-none pointer-fine:opacity-0 pointer-fine:group-hover:pointer-events-auto pointer-fine:group-hover:opacity-100 pointer-fine:group-focus-within:pointer-events-auto pointer-fine:group-focus-within:opacity-100";

            return (
              <li
                key={solve.id}
                // Only one just recorded, so switching sessions stays still.
                className={cn(index === 0 && Date.now() - solve.date < 2000 && "animate-rise-in")}
              >
                <div
                  className={cn(
                    "group flex items-center gap-1 rounded-lg pr-1 transition-colors",
                    open ? "bg-white/[0.05]" : "hover:bg-white/[0.035]",
                  )}
                >
                  <button
                    type="button"
                    aria-expanded={selecting ? undefined : showScramble}
                    aria-checked={selecting ? checked : undefined}
                    role={selecting ? "checkbox" : undefined}
                    title={
                      selecting ? (checked ? "Deselect solve" : "Select solve") : "Show scramble"
                    }
                    onClick={() => {
                      if (selecting) {
                        toggle(solve.id);
                        return;
                      }
                      setExpanded(showScramble ? null : solve.id);
                    }}
                    className="@container flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg py-1.5 pl-1.5 pr-1 text-left transition-colors pointer-coarse:gap-2.5 pointer-coarse:py-2 pointer-coarse:pl-2 sm:gap-2.5 sm:pl-2"
                  >
                    {/* One slot for both, so the times don't shift. The keys stop React
                        reusing the number as the box, which faded its tick out. */}
                    <span className="flex w-6 shrink-0 justify-end">
                      {selecting ? (
                        <span
                          key="box"
                          aria-hidden="true"
                          className={cn(
                            "grid size-4 animate-check-in place-items-center rounded-[5px] border transition-colors",
                            checked
                              ? "border-accent bg-accent text-ink-950"
                              : "border-white/30 bg-white/[0.03] text-transparent",
                          )}
                        >
                          <Check className="size-3" strokeWidth={3.5} />
                        </span>
                      ) : (
                        <span
                          key="number"
                          className="animate-fade-in font-mono text-[12px] tabular-nums text-faint"
                        >
                          {number}
                        </span>
                      )}
                    </span>
                    {/* The digits take whatever the row has left after the
                        number and the penalty badge, however long the time. */}
                    <span
                      className={cn(
                        "font-mono text-[15px] tabular-nums tracking-[-0.02em] whitespace-nowrap",
                        isDnf ? "text-bad" : isPlus2 ? "text-warn" : "text-chalk",
                      )}
                    >
                      <span
                        style={{
                          fontSize: fitDigits(formatTime(value), {
                            reserve: isPlus2 ? 84 : 60,
                            max: "1em",
                          }),
                        }}
                      >
                        {formatTime(value)}
                      </span>
                    </span>
                    {isPlus2 ? (
                      <span className="rounded-[4px] border border-warn/25 bg-warn/10 px-1 py-px font-mono text-[11px] uppercase leading-[1.35] tracking-wide text-warn">
                        +2
                      </span>
                    ) : null}
                    {solve.analysis && usual ? (
                      <PhaseBar
                        splits={solve.analysis.splits}
                        usual={usual}
                        solveMs={solve.ms}
                        className="ml-auto w-20 min-w-0 shrink"
                      />
                    ) : null}
                  </button>

                  {selecting ? null : (
                    <div className="flex shrink-0 items-center gap-0.5">
                      {solve.analysis || solve.id === clipSolveId ? (
                        <button
                          type="button"
                          aria-label={`Review solve ${number}`}
                          title="Review"
                          onClick={() => onReview(solve.id)}
                          className="inline-flex size-6 cursor-pointer items-center justify-center rounded-md text-accent transition-colors hover:bg-white/[0.06] hover:text-accent-strong pointer-coarse:size-8"
                        >
                          <ListVideo className="size-3.5" aria-hidden="true" />
                        </button>
                      ) : null}
                      <button
                        type="button"
                        aria-label={`Mark solve ${number} +2`}
                        aria-pressed={isPlus2}
                        title={isPlus2 ? "Remove +2" : "Add +2 penalty"}
                        onClick={() => onPenalty(solve.id, isPlus2 ? "ok" : "plus2")}
                        className={cn(
                          "inline-flex h-6 min-w-7 cursor-pointer items-center justify-center rounded-md px-1 font-mono text-[11px] font-medium transition-[color,background-color,opacity] pointer-coarse:h-8 pointer-coarse:min-w-9",
                          isPlus2
                            ? "bg-warn/15 text-warn"
                            : cn("text-faint hover:bg-warn/12 hover:text-warn", quiet),
                        )}
                      >
                        +2
                      </button>
                      <button
                        type="button"
                        aria-label={`Mark solve ${number} DNF`}
                        aria-pressed={isDnf}
                        title={isDnf ? "Remove DNF" : "Mark as DNF"}
                        onClick={() => onPenalty(solve.id, isDnf ? "ok" : "dnf")}
                        className={cn(
                          "inline-flex h-6 min-w-7 cursor-pointer items-center justify-center rounded-md px-1 font-mono text-[11px] font-medium transition-[color,background-color,opacity] pointer-coarse:h-8 pointer-coarse:min-w-9",
                          isDnf
                            ? "bg-bad/15 text-bad"
                            : cn("text-faint hover:bg-bad/12 hover:text-bad", quiet),
                        )}
                      >
                        DNF
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete solve ${number}`}
                        title="Delete solve"
                        onClick={() => onDelete(solve.id)}
                        className={cn(
                          "inline-flex size-6 cursor-pointer items-center justify-center rounded-md text-faint transition-[color,background-color,opacity] hover:bg-bad/12 hover:text-bad pointer-coarse:size-8",
                          quiet,
                        )}
                      >
                        <Trash2 className="size-3" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>

                {showScramble ? (
                  <div className="mt-1 mb-2 ml-7 mr-1 overflow-hidden rounded-lg border border-white/[0.13] bg-ink-850/80 px-2.5 py-2 sm:ml-8">
                    <p className="break-words whitespace-pre-line text-[12px] leading-[1.55] tracking-[0.01em] text-muted">
                      {solve.scramble || "No scramble saved for this solve."}
                    </p>
                    <p className="mt-1.5 text-[12px] text-faint">
                      {formatDateTime(solve.date)} · raw {formatTime(solve.ms)}
                    </p>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {undo ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex justify-center px-3">
          <div
            role="status"
            aria-live="polite"
            className="panel pointer-events-auto flex animate-panel-in items-center gap-2 rounded-full border border-white/[0.1] bg-ink-850/95 py-1 pl-3 pr-1.5"
          >
            <span className="text-[12px] text-muted">
              {undo.count} solve{undo.count === 1 ? "" : "s"} deleted
            </span>
            <button
              type="button"
              onClick={onUndo}
              className="cursor-pointer rounded-full bg-white/[0.07] px-2.5 py-1 text-[12px] font-medium text-accent transition-colors hover:bg-white/[0.12] pointer-coarse:px-3 pointer-coarse:py-2"
            >
              Undo
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
});
