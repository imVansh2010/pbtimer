import { useMemo } from "react";
import { caseTimes } from "../../analysis/caseStats";
import { seconds } from "../../analysis/report";
import { CaseDiagram } from "../../components/CaseDiagram";
import { algorithmFor, caseName, type LastLayerPhase } from "../../lib/cases";
import type { Solve } from "../../lib/types";

/** The OLL and PLL cases that came up, with the slowest at the top. */
export function CaseList({ solves }: { solves: Solve[] }) {
  return (
    <div className="grid gap-x-8 gap-y-6 md:grid-cols-2">
      <PhaseCases phase="oll" title="OLL" solves={solves} />
      <PhaseCases phase="pll" title="PLL" solves={solves} />
    </div>
  );
}

function PhaseCases({
  phase,
  title,
  solves,
}: {
  phase: LastLayerPhase;
  title: string;
  solves: Solve[];
}) {
  const cases = useMemo(() => caseTimes(solves, phase), [solves, phase]);
  return (
    <section>
      <h3 className="text-[14.5px] font-semibold text-chalk sm:text-[15.5px]">{title}</h3>
      {cases.length === 0 ? (
        <p className="mt-1 text-[13px] leading-5 text-faint">
          Solve on camera and the cases you get will show up here.
        </p>
      ) : (
        <ul className="mt-1 divide-y divide-white/[0.13]">
          {cases.map(({ id, count, ms, pauseMs }) => (
            <li key={id} className="flex items-center gap-3 py-2.5">
              <CaseDiagram phase={phase} id={id} className="size-10" />
              <div className="min-w-0 flex-1">
                <p className="text-[14px] text-chalk">
                  {caseName(phase, id)}
                  <span className="ml-2 text-[12.5px] text-faint">
                    {count === 1 ? "once" : `${count} times`}
                  </span>
                </p>
                <p className="font-mono text-[12px] leading-4 text-faint">
                  {algorithmFor(phase, id)}
                </p>
              </div>
              <p className="shrink-0 text-right font-mono text-[14px] tabular-nums text-chalk">
                {seconds(ms)}
                {pauseMs >= 50 ? (
                  <span className="block text-[12px] text-faint">{seconds(pauseMs)} paused</span>
                ) : null}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
