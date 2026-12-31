import { useMemo } from "react";
import { Flag, Play } from "lucide-react";
import { buildReport, MIN_HISTORY, seconds } from "../../analysis/report";
import { caseName } from "../../lib/cases";
import { Button } from "../../components/ui/Button";
import type { Solve } from "../../lib/types";
import { CHANGE_TEXT } from "../review/changeColors";
import { PhaseSummary } from "../review/PhaseSummary";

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
  /** The camera couldn't read this solve, so its phases can be marked by hand. */
  canMark: boolean;
  onReview: () => void;
}

/** Under the time after a solve: how it compares, the phases and the way in. */
export function ResultBar({
  solve,
  solves,
  saving,
  reading,
  slow,
  notes,
  canMark,
  onReview,
}: ResultBarProps) {
  const analysis = solve.analysis;
  const report = useMemo(() => buildReport(solve, solves), [solve, solves]);
  const { oll, pll } = analysis?.cases ?? {};
  const cases = [oll && caseName("oll", oll), pll && caseName("pll", pll)].filter(Boolean);
  const marked = (analysis?.splits.length ?? 0) > 0;
  const total = report?.total;
  // The phases say where the time went once they can be compared. Before that, say what stands out.
  const detail = report?.hasUsual ? null : report?.slowdowns[0]?.text;
  const missing = report && marked ? MIN_HISTORY - report.reviewed : 0;

  return (
    <div className="animate-rise-in mx-auto flex w-full max-w-md flex-col items-center gap-2 px-4">
      {total ? (
        <p className="text-center text-[14px] leading-5 text-chalk-dim">
          <span className={CHANGE_TEXT[total.change]}>
            {total.change === "same"
              ? "About the same"
              : `${seconds(Math.abs(total.deltaMs))} ${total.change}`}
          </span>{" "}
          {total.change === "same" ? "as" : "than"} your usual {seconds(total.usualMs)}
          {report?.plus2 ? ", counting the +2" : ""}
        </p>
      ) : null}
      {analysis && report && marked ? (
        <PhaseSummary analysis={analysis} report={report} solveMs={solve.ms} />
      ) : null}
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
        {cases.length > 0 ? <p className="text-[13px] text-chalk-dim">{cases.join(", ")}</p> : null}
        {saving ? (
          <p role="status" className="text-[13px] text-faint">
            Saving the video
          </p>
        ) : canMark && !marked ? (
          <Button variant="ghost" onClick={onReview}>
            <Flag className="size-3.5" aria-hidden="true" />
            Mark it yourself
          </Button>
        ) : (
          <Button variant="default" onClick={onReview}>
            <Play className="size-3.5 fill-current text-accent" aria-hidden="true" />
            Review
          </Button>
        )}
      </div>
      {detail ? <p className="text-center text-[13.5px] leading-5 text-muted">{detail}</p> : null}
      {missing > 0 ? (
        <p className="text-center text-[13px] leading-5 text-faint">
          {missing === 1 ? "One more filmed solve" : `${missing} more filmed solves`} and each phase
          gets compared with your usual.
        </p>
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
    </div>
  );
}
