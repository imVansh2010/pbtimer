import type { ReactNode } from "react";
import { changeText } from "../../analysis/compare";
import { seconds, type Report } from "../../analysis/report";
import { PHASE_LABELS } from "../../analysis/splits";
import { cn } from "../../lib/cn";
import { CHANGE_TEXT, phaseFill } from "./changeColors";

const perSecond = (turns: number, ms: number) => (ms > 0 ? (turns / (ms / 1000)).toFixed(1) : "");

function Head({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <th scope="col" className={cn("pb-1 pl-2 text-right font-normal", className)}>
      {children}
    </th>
  );
}

/** Every number about the phases in one place, with the whole solve underneath. */
export function PhaseTable({ report, solveMs }: { report: Report; solveMs: number }) {
  const { phases, total, totalMs, hasUsual } = report;
  const counted = phases.every((phase) => phase.turns !== null);
  const sum = (of: (phase: (typeof phases)[number]) => number) =>
    phases.reduce((all, phase) => all + of(phase), 0);
  // Before there is a usual, each phase's part of the solve says the most.
  const share = (ms: number) => `${Math.round((ms / solveMs) * 100)}%`;
  const turns = sum((phase) => phase.turns ?? 0);

  const rows = [
    ...phases.map(({ phase, ms, usual, pauseMs, turns }) => ({
      name: PHASE_LABELS[phase],
      fill: phaseFill(phase, usual?.change),
      ms,
      usual,
      pauseMs,
      turns: turns ?? 0,
      speed: perSecond(turns ?? 0, ms),
    })),
    {
      name: "Solve",
      fill: null,
      ms: totalMs,
      usual: hasUsual ? total : null,
      pauseMs: sum((phase) => phase.pauseMs),
      turns,
      // A +2 isn't time spent turning.
      speed: perSecond(turns, solveMs),
    },
  ];

  return (
    <table className="w-full text-[13.5px]">
      <thead className="text-[12px] text-faint">
        <tr>
          <th scope="col" className="pb-1 text-left font-normal">
            Phase
          </th>
          <Head>Time</Head>
          {hasUsual ? (
            <>
              <Head>Usual</Head>
              <Head>Change</Head>
            </>
          ) : (
            <Head>Share</Head>
          )}
          <Head className="max-sm:hidden">Paused</Head>
          {counted ? (
            <>
              <Head>Est. turns</Head>
              <Head>
                <abbr title="Turns per second" className="no-underline">
                  Est. TPS
                </abbr>
              </Head>
            </>
          ) : null}
        </tr>
      </thead>
      <tbody className="font-mono tabular-nums">
        {rows.map(({ name, fill, ms, usual, pauseMs, turns, speed }) => (
          <tr key={name} className="border-t border-white/[0.13] [&>td]:pl-2 [&>td]:text-right">
            <th
              scope="row"
              className="py-1 tall:py-1.5 text-left leading-5 font-sans font-normal whitespace-nowrap"
            >
              <span
                className={cn("mr-2 inline-block size-2 rounded-sm", fill)}
                aria-hidden="true"
              />
              {name}
            </th>
            <td className="text-chalk">{seconds(ms)}</td>
            {hasUsual ? (
              <>
                <td className="text-faint">{usual ? seconds(usual.usualMs) : null}</td>
                <td className={usual ? CHANGE_TEXT[usual.change] : undefined}>
                  {usual ? changeText(usual) : null}
                </td>
              </>
            ) : (
              <td className="text-faint">{fill ? share(ms) : null}</td>
            )}
            <td className="text-faint max-sm:hidden">{seconds(pauseMs)}</td>
            {counted ? (
              <>
                <td className="text-faint">{turns}</td>
                <td className="text-faint">{speed}</td>
              </>
            ) : null}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
