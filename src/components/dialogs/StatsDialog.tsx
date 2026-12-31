import { useMemo, useState, type ReactNode } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { Tabs } from "../ui/Tabs";
import { Segmented } from "../ui/Segmented";
import { cn } from "../../lib/cn";
import { fitDigits } from "../../lib/fit";
import { formatDate, formatStat, formatTotalTime } from "../../lib/format";
import {
  bestSingle,
  computeStats,
  meanOf,
  medianOfValues,
  trendSeries,
  validTimes,
  type SessionStats,
} from "../../lib/stats";
import { PUZZLES } from "../../lib/puzzles";
import { solvesOfSession } from "../../lib/sessions";
import { DistributionChart, TrendChart } from "../charts";
import { CaseList } from "../../features/review/CaseList";
import { PhaseChart } from "../../features/review/PhaseChart";
import type { PuzzleId, Session, Solve } from "../../lib/types";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "charts", label: "Charts" },
  { id: "cases", label: "Cases" },
  { id: "sessions", label: "Sessions" },
] as const;

type TabId = (typeof TABS)[number]["id"];
type Scope = "session" | "all";

interface StatsContentProps {
  tab: TabId;
  setTab: (tab: TabId) => void;
  scope: Scope;
  setScope: (scope: Scope) => void;
  sessions: Session[];
  solves: Solve[];
  puzzle: PuzzleId;
  activeSession: Session | null;
  onOpenSession: (session: Session) => void;
  onNewSession: () => void;
  onDeleteSession: (session: Session) => void;
  onRenameSession: (session: Session, name: string) => void;
}

interface StatsDialogProps extends Omit<
  StatsContentProps,
  "tab" | "setTab" | "scope" | "setScope"
> {
  open: boolean;
  onClose: () => void;
}

export function StatsDialog({ open, onClose, ...content }: StatsDialogProps) {
  // Kept here so the dialog reopens where it was left.
  const [tab, setTab] = useState<TabId>("overview");
  const [scope, setScope] = useState<Scope>("session");

  return (
    <Modal open={open} onClose={onClose} title="Statistics" size="xl">
      <StatsContent {...content} tab={tab} setTab={setTab} scope={scope} setScope={setScope} />
    </Modal>
  );
}

/** Its own component so none of this is computed while the dialog is closed. */
function StatsContent({
  tab,
  setTab,
  scope,
  setScope,
  sessions,
  solves,
  puzzle,
  activeSession,
  onOpenSession,
  onNewSession,
  onDeleteSession,
  onRenameSession,
}: StatsContentProps) {
  // Only 3×3 solves are read by the camera, so only they have cases.
  const tabs = puzzle === "333" ? TABS : TABS.filter((entry) => entry.id !== "cases");
  const shownTab = tabs.some((entry) => entry.id === tab) ? tab : "overview";
  // With no session yet there is nothing to narrow down to.
  const shownScope: Scope = activeSession ? scope : "all";
  const scoped = useMemo(
    () =>
      shownScope === "session"
        ? solvesOfSession(solves, activeSession?.id)
        : solves.filter((solve) => solve.puzzle === puzzle),
    [shownScope, solves, activeSession, puzzle],
  );

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 sm:mb-5">
        <Tabs
          id="stats"
          label="Statistics sections"
          tabs={tabs}
          value={shownTab}
          onChange={setTab}
          className="min-w-56"
          tabClassName="text-[14px] sm:text-[14px]"
        />

        {shownTab === "sessions" ? (
          <Button variant="default" size="sm" onClick={onNewSession}>
            <Plus className="size-3.5" aria-hidden="true" />
            New session
          </Button>
        ) : activeSession ? (
          <Segmented
            label="Which solves to show"
            value={shownScope}
            onChange={setScope}
            options={[
              { value: "session", label: "Session" },
              { value: "all", label: "All time" },
            ]}
          />
        ) : null}
      </div>

      <div
        key={shownTab}
        role="tabpanel"
        id={`stats-panel-${shownTab}`}
        aria-labelledby={`stats-tab-${shownTab}`}
        className="animate-fade-in sm:min-h-[380px]"
      >
        {shownTab === "sessions" ? (
          <SessionBrowser
            sessions={sessions}
            solves={solves}
            activeSession={activeSession}
            onOpenSession={onOpenSession}
            onDeleteSession={onDeleteSession}
            onRenameSession={onRenameSession}
          />
        ) : scoped.length === 0 ? (
          <p className="py-16 text-center text-[14px] text-faint sm:text-[14.5px]">
            No solves here yet.
          </p>
        ) : shownTab === "overview" ? (
          <Overview solves={scoped} />
        ) : shownTab === "cases" ? (
          <CaseList solves={scoped} />
        ) : (
          <Charts solves={scoped} />
        )}
      </div>
    </>
  );
}

function Overview({ solves }: { solves: Solve[] }) {
  const stats = useMemo(() => computeStats(solves), [solves]);
  const median = useMemo(() => medianOfValues(validTimes(solves)), [solves]);

  const details = [
    { label: "Slowest", value: formatStat(stats.worst) },
    { label: "Std deviation", value: formatStat(stats.stdDev) },
    {
      label: "DNFs",
      value: `${stats.dnfCount} (${Math.round((stats.dnfCount / stats.count) * 100)}%)`,
    },
    { label: "Total time", value: formatTotalTime(stats.totalMs) },
  ];

  return (
    <div className="space-y-5 sm:space-y-7">
      <div className="grid grid-cols-2 border-b border-white/[0.13] sm:grid-cols-4">
        <Figure label="Best" value={formatStat(stats.best)} highlight />
        <Figure label="Mean" value={formatStat(stats.mean)} />
        <Figure label="Median" value={formatStat(median)} />
        <Figure label="Solves" value={String(stats.count)} />
      </div>

      <AveragesTable stats={stats} />

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4 sm:gap-x-3">
        {details.map(({ label, value }) => (
          <div key={label} className="px-2.5 sm:px-4">
            <dt className="text-[12.5px] text-faint sm:text-[14px]">{label}</dt>
            <dd className="mt-0.5 font-mono text-[14px] tabular-nums text-chalk-dim sm:text-[15px]">
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Charts({ solves }: { solves: Solve[] }) {
  const series = useMemo(() => trendSeries(solves), [solves]);
  const times = useMemo(() => validTimes(solves), [solves]);

  return (
    <div className="space-y-6 sm:space-y-8">
      <ChartSection
        title="Every solve"
        caption="The dashed line is the mean of your last five. The green dot is your best."
      >
        <TrendChart points={series} height={220} />
      </ChartSection>
      <ChartSection title="Spread" caption="Taller bars mean more solves around that time.">
        <DistributionChart values={times} height={190} />
      </ChartSection>
      <PhaseChart solves={solves} />
    </div>
  );
}

function ChartSection({
  title,
  caption,
  children,
}: {
  title: string;
  caption: string;
  children: ReactNode;
}) {
  return (
    <section>
      <h3 className="text-[14.5px] font-semibold text-chalk sm:text-[15.5px]">{title}</h3>
      <p className="mt-0.5 mb-2 text-[13px] leading-[1.5] text-faint sm:text-[14.5px]">{caption}</p>
      {children}
    </section>
  );
}

function AveragesTable({ stats }: { stats: SessionStats }) {
  const rows = [
    { label: "ao5", current: stats.ao5, best: stats.bestAo5, worst: stats.worstAo5 },
    { label: "ao12", current: stats.ao12, best: stats.bestAo12, worst: stats.worstAo12 },
    { label: "ao50", current: stats.ao50, best: stats.bestAo50, worst: stats.worstAo50 },
    { label: "ao100", current: stats.ao100, best: stats.bestAo100, worst: stats.worstAo100 },
  ];
  const cell = "px-2.5 py-2.5 text-right font-mono tabular-nums sm:px-4 sm:py-3";

  return (
    <div className="border-b border-white/[0.13]">
      <table className="w-full table-fixed border-collapse text-[14px] sm:text-[15px]">
        <thead>
          <tr className="border-b border-white/[0.13] text-[12.5px] text-faint sm:text-[14px]">
            {["Average", "Current", "Best", "Worst"].map((heading, index) => (
              <th
                key={heading}
                scope="col"
                className={cn(
                  "px-2.5 py-2 font-medium sm:px-4 sm:py-2.5",
                  index === 0 ? "text-left" : "text-right",
                )}
              >
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-white/[0.13]">
          {rows.map((row) => (
            <tr key={row.label}>
              <th scope="row" className="px-2.5 text-left font-medium text-muted sm:px-4">
                {row.label}
              </th>
              <td className={cn(cell, row.current === Infinity ? "text-bad" : "text-chalk")}>
                {formatStat(row.current)}
              </td>
              <td className={cn(cell, row.best === null ? "text-faint" : "text-accent")}>
                {formatStat(row.best)}
              </td>
              <td className={cn(cell, "text-muted")}>{formatStat(row.worst)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const NO_SOLVES: Solve[] = [];

function SessionBrowser({
  sessions,
  solves,
  activeSession,
  onOpenSession,
  onDeleteSession,
  onRenameSession,
}: {
  sessions: Session[];
  solves: Solve[];
  activeSession: Session | null;
  onOpenSession: (session: Session) => void;
  onDeleteSession: (session: Session) => void;
  onRenameSession: (session: Session, name: string) => void;
}) {
  const bySession = useMemo(() => {
    const groups = new Map<string, Solve[]>();
    for (const solve of solves) {
      if (!solve.sessionId) continue;
      const group = groups.get(solve.sessionId);
      if (group) group.push(solve);
      else groups.set(solve.sessionId, [solve]);
    }
    return groups;
  }, [solves]);

  if (sessions.length === 0) {
    return (
      <p className="rounded-xl border border-white/[0.13] bg-ink-950/30 px-3 py-6 text-center text-[13px] leading-5 text-faint">
        No sessions yet. You'll get one when you do your first solve.
      </p>
    );
  }

  // Listed puzzle by puzzle, newest session first within each.
  const rows = PUZZLES.flatMap((item) =>
    sessions
      .filter((session) => session.puzzle === item.id)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((session) => ({ session, item })),
  );

  return (
    <ul className="divide-y divide-white/[0.13] overflow-hidden rounded-xl border border-white/[0.13]">
      {rows.map(({ session, item }) => (
        <SessionRow
          key={session.id}
          session={session}
          puzzleLabel={item.short}
          active={session.id === activeSession?.id}
          solves={bySession.get(session.id) ?? NO_SOLVES}
          onOpen={onOpenSession}
          onDelete={onDeleteSession}
          onRename={onRenameSession}
        />
      ))}
    </ul>
  );
}

function SessionRow({
  session,
  puzzleLabel,
  active,
  solves,
  onOpen,
  onDelete,
  onRename,
}: {
  session: Session;
  puzzleLabel: string;
  active: boolean;
  solves: Solve[];
  onOpen: (session: Session) => void;
  onDelete: (session: Session) => void;
  onRename: (session: Session, name: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(session.name);
  const best = useMemo(() => bestSingle(solves), [solves]);
  const mean = useMemo(() => meanOf(solves), [solves]);

  function save() {
    const next = draft.trim();
    if (next.length > 0 && next !== session.name) onRename(session, next);
    setEditing(false);
  }

  return (
    <li
      className={cn(
        "flex items-center gap-2 border-l-2 px-3 py-3 sm:px-4",
        active ? "border-l-accent bg-white/[0.05]" : "border-l-transparent",
      )}
    >
      {editing ? (
        <form
          className="flex min-w-0 flex-1 items-center gap-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <input
            autoFocus
            value={draft}
            maxLength={48}
            autoComplete="off"
            aria-label={`Rename ${session.name}`}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.stopPropagation();
                setDraft(session.name);
                setEditing(false);
              }
            }}
            className="h-7 min-w-0 flex-1 rounded-md border border-white/[0.2] bg-ink-950 px-2 text-[13.5px] text-chalk outline-none focus:border-accent-line"
          />
          <Button type="submit" size="sm" variant="default" className="h-7! px-2 text-[12px]!">
            Save
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7! px-2 text-[12px]!"
            onClick={() => {
              setDraft(session.name);
              setEditing(false);
            }}
          >
            Cancel
          </Button>
        </form>
      ) : (
        <>
          <button
            type="button"
            onClick={() => onOpen(session)}
            className="min-w-0 flex-1 cursor-pointer text-left"
          >
            <span className="block truncate text-[15px] font-medium text-chalk">
              {session.name}
              {active ? <span className="sr-only"> (open)</span> : null}
            </span>
            <span className="mt-0.5 block truncate text-[13px] text-faint">
              {puzzleLabel} · {solves.length} solve{solves.length === 1 ? "" : "s"} ·{" "}
              {formatDate(session.createdAt)}
              {session.source === "import" ? " · imported" : ""}
            </span>
          </button>
          {best !== null ? (
            <dl className="mr-2 hidden shrink-0 gap-6 text-right sm:flex">
              {[
                { label: "Best", value: best },
                { label: "Mean", value: mean },
              ].map(({ label, value }) => (
                <div key={label} className="min-w-16">
                  <dt className="text-[13px] text-faint">{label}</dt>
                  <dd className="font-mono text-[14px] tabular-nums text-chalk-dim">
                    {formatStat(value)}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
          <button
            type="button"
            onClick={() => {
              setDraft(session.name);
              setEditing(true);
            }}
            aria-label={`Rename ${session.name}`}
            title="Rename session"
            className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-faint transition-colors hover:bg-white/[0.06] hover:text-chalk pointer-coarse:size-9"
          >
            <Pencil className="size-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(session)}
            aria-label={`Delete ${session.name}`}
            title="Delete session and its solves"
            className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-faint transition-colors hover:bg-bad/12 hover:text-bad pointer-coarse:size-9"
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
          </button>
        </>
      )}
    </li>
  );
}

function Figure({
  label,
  value,
  highlight = false,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div className="@container px-2.5 pb-3 sm:px-4 sm:pb-4">
      <div className="text-[12.5px] text-faint sm:text-[14px]">{label}</div>
      <div
        className={cn(
          "mt-1 font-mono text-[20px] leading-tight tabular-nums whitespace-nowrap sm:text-[28px]",
          highlight ? "text-accent" : "text-chalk",
        )}
      >
        <span style={{ fontSize: fitDigits(value, { max: "1em" }) }}>{value}</span>
      </div>
    </div>
  );
}
