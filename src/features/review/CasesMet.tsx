import { casesMet } from "../../analysis/caseStats";
import { seconds } from "../../analysis/report";
import { CaseDiagram } from "../../components/CaseDiagram";
import { algorithmFor, caseName } from "../../lib/cases";
import type { Solve } from "../../lib/types";
import { CHANGE_TEXT } from "./changeColors";

/** The last-layer cases of this solve, and how long each usually takes you. */
export function CasesMet({ solve, solves }: { solve: Solve; solves: Solve[] }) {
  const met = casesMet(solve, solves);
  if (met.length === 0) return null;
  return (
    <section>
      <h3 className="eyebrow mb-1.5 tall:mb-2.5">Last layer</h3>
      <ul className="space-y-1.5 tall:space-y-3">
        {met.map(({ phase, id, ms, before, usual }) => (
          <li key={phase} className="flex items-center gap-3">
            <CaseDiagram phase={phase} id={id} className="size-9 tall:size-12" />
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-[14px] text-chalk">
                {caseName(phase, id)}
                <span className="text-[13px] text-faint">
                  {usual ? (
                    <>
                      <span className={CHANGE_TEXT[usual.change]}>{seconds(ms)}</span>, usually{" "}
                      {seconds(usual.usualMs)} ({before} before)
                    </>
                  ) : (
                    seconds(ms)
                  )}
                </span>
              </p>
              <p className="font-mono text-[12px] leading-4 text-faint">
                {algorithmFor(phase, id)}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
