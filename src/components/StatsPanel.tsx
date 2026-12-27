import { memo } from "react";
import { ArrowUpRight } from "lucide-react";
import { formatStat } from "../lib/format";
import { fitDigits } from "../lib/fit";
import type { SessionStats } from "../lib/stats";
import { cn } from "../lib/cn";

interface StatsPanelProps {
  /** Name of the session the panel is showing. */
  sessionName: string;
  eventLabel: string;
  /** Stats for the open session only. */
  stats: SessionStats;
  trend: number[];
  onOpenStats: () => void;
  disabled?: boolean;
}

function StatTile({ label, value, sub }: { label: string; value: string; sub: string }) {
  const dnf = value === "DNF";
  const hasSub = sub !== "—";
  return (
    <div className="@container px-1 py-2 even:pl-4">
      <span className="eyebrow">{label}</span>
      {/* Sized against the column rather than fixed, so a long average steps
          down instead of running into its neighbour. */}
      <div
        className={cn(
          "mt-1 font-mono text-[22px] leading-none tabular-nums tracking-[-0.02em] whitespace-nowrap",
          dnf ? "text-bad" : "text-chalk",
        )}
      >
        <span style={{ fontSize: fitDigits(value, { max: "1em" }) }}>{value}</span>
      </div>
      <div className="mt-1 truncate text-[12px] text-faint">
        best <span className={cn("font-mono", hasSub ? "text-accent" : "text-muted")}>{sub}</span>
      </div>
    </div>
  );
}

export const StatsPanel = memo(function StatsPanel({
  sessionName,
  eventLabel,
  stats,
  trend,
  onOpenStats,
  disabled = false,
}: StatsPanelProps) {
  return (
    <section className="px-3 pt-3 sm:px-4 sm:pt-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex min-w-0 items-baseline gap-1.5">
          <span className="truncate text-[14px] font-medium text-chalk">{sessionName}</span>
          <span className="shrink-0 font-mono text-[12px] text-faint">{eventLabel}</span>
        </h2>
        <button
          type="button"
          onClick={onOpenStats}
          disabled={disabled}
          className="inline-flex cursor-pointer items-center gap-0.5 rounded-md px-1 py-0.5 text-[12px] text-accent transition-colors hover:underline disabled:pointer-events-none disabled:opacity-40 pointer-coarse:px-2 pointer-coarse:py-1.5"
        >
          All stats
          <ArrowUpRight className="size-3" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-2 grid grid-cols-2 divide-x divide-white/[0.13] border-y border-white/[0.13]">
        <StatTile label="Ao5" value={formatStat(stats.ao5)} sub={formatStat(stats.bestAo5)} />
        <StatTile label="Ao12" value={formatStat(stats.ao12)} sub={formatStat(stats.bestAo12)} />
      </div>

      <div className="grid grid-cols-3 border-b border-white/[0.13]">
        <MiniStat label="Best" value={formatStat(stats.best)} />
        <MiniStat label="Mean" value={formatStat(stats.mean)} />
        <MiniStat
          label="Solves"
          value={String(stats.count)}
          sub={stats.dnfCount > 0 ? `${stats.dnfCount} DNF` : undefined}
        />
      </div>

      <div className="px-1 pt-3 [@media(min-width:1024px)_and_(max-height:760px)]:hidden">
        <div className="flex items-center justify-between text-[12px] text-faint">
          <span className="eyebrow">Trend</span>
          <span>last {trend.length || 30}</span>
        </div>
        <TrendChart values={trend} />
      </div>
    </section>
  );
});

function MiniStat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="@container flex min-w-0 flex-col px-1 py-1.5">
      <div className="text-[12px] text-faint">{label}</div>
      <div
        className={cn(
          "mt-0.5 w-full font-mono text-[14px] tabular-nums whitespace-nowrap",
          value === "DNF" ? "text-bad" : "text-chalk-dim",
        )}
      >
        <span style={{ fontSize: fitDigits(value, { max: "1em" }) }}>{value}</span>
      </div>
      {/* Always drawn so all three values share one baseline, with or without a DNF count. */}
      <div className="text-[12px] leading-[1.2] text-faint">{sub ?? "\u00a0"}</div>
    </div>
  );
}

function TrendChart({ values }: { values: number[] }) {
  const hasData = values.length >= 2;

  const width = 300;
  const height = 34;
  const padding = 3;

  let points = "";
  if (hasData) {
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    points = values
      .map((value, index) => {
        const x = (index / (values.length - 1)) * width;
        const y = height - padding - ((value - min) / span) * (height - padding * 2);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  }

  return (
    <div className="mt-1 h-9">
      {hasData ? (
        <svg
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          className="h-full w-full"
          aria-hidden="true"
        >
          <polyline
            points={points}
            fill="none"
            stroke="var(--color-accent)"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      ) : (
        <div className="flex h-full items-center text-[12px] text-faint">
          Do two solves to see your trend.
        </div>
      )}
    </div>
  );
}
