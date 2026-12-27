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
  onReview: () => void;
}

/** Under the time after a solve: the phases, the biggest slowdown and the way in. */
export function ResultBar({ solve, solves, saving, onReview }: ResultBarProps) {
  const analysis = solve.analysis;
  const report = useMemo(() => buildReport(solve, solves), [solve, solves]);
  const marked = (analysis?.splits.length ?? 0) > 0;

  return (
    <div className="animate-fade-in mx-auto flex w-full max-w-md flex-col items-center gap-2 px-4">
      {analysis ? <PhaseBar analysis={analysis} solveMs={solve.ms} className="w-full" /> : null}
      {report?.slowdowns[0] ? (
        <p className="text-center text-[13.5px] leading-5 text-muted">{report.slowdowns[0].text}</p>
      ) : null}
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
