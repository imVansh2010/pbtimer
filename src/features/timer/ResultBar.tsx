import { useMemo } from "react";
import { Play } from "lucide-react";
import { buildReport } from "../../analysis/report";
import { Button } from "../../components/ui/Button";
import type { Solve } from "../../lib/types";
import { PhaseBar } from "../review/PhaseBar";

interface ResultBarProps {
  solve: Solve;
  solves: Solve[];
  saving: boolean;
  /** The camera's frames are still being read. */
  reading: boolean;
  /** Reading takes a while on this computer. */
  slow: boolean;
  /** What there is to say about how the solve was read. */
  notes: string[];
  onReview: () => void;
}

/** Under the time after a solve: the phases, the biggest slowdown and the way in. */
export function ResultBar({
  solve,
  solves,
  saving,
  reading,
  slow,
  notes,
  onReview,
}: ResultBarProps) {
  const analysis = solve.analysis;
  const report = useMemo(() => buildReport(solve, solves), [solve, solves]);
  const marked = (analysis?.splits.length ?? 0) > 0;

  return (
    <div className="animate-rise-in mx-auto flex w-full max-w-md flex-col items-center gap-2 px-4">
      {analysis ? <PhaseBar analysis={analysis} solveMs={solve.ms} className="w-full" /> : null}
      {report?.slowdowns[0] ? (
        <p className="text-center text-[13.5px] leading-5 text-muted">{report.slowdowns[0].text}</p>
      ) : null}
      {reading && !marked ? (
        <p role="status" className="text-center text-[13px] text-muted">
          {slow
            ? "Finding your splits. This computer needs a little longer."
            : "Finding your splits"}
        </p>
      ) : null}
      {notes.map((note) => (
        <p key={note} role="status" className="text-center text-[13px] leading-5 text-muted">
          {note}
        </p>
      ))}
      {saving ? (
        <p role="status" className="text-[13px] text-faint">
          Saving the video
        </p>
      ) : (
        <Button variant="default" onClick={onReview}>
          <Play className="size-3.5 fill-current text-accent" aria-hidden="true" />
          {marked ? "Review" : "Analyze this solve"}
        </Button>
      )}
    </div>
  );
}
