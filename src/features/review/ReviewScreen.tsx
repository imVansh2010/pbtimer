import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Flag,
  Hourglass,
  Pause as PauseIcon,
  Play,
  RotateCcw,
  Undo2,
  VideoOff,
  X,
} from "lucide-react";
import { fastestText, phasesText, totalText } from "../../analysis/compare";
import { buildReport, MIN_HISTORY, seconds } from "../../analysis/report";
import { addPause, MARK_LABELS, splitsFromMarks } from "../../analysis/splits";
import { Button, IconButton } from "../../components/ui/Button";
import { Modal } from "../../components/ui/Modal";
import { Segmented } from "../../components/ui/Segmented";
import { cn } from "../../lib/cn";
import { formatDateTime, formatTime } from "../../lib/format";
import { NO_SCRAMBLE } from "../../lib/solve";
import { effectiveMs } from "../../lib/stats";
import type { Analysis, Solve, Split } from "../../lib/types";
import type { Clip } from "../../vision/useRecorder";
import { CasesMet } from "./CasesMet";
import { PhaseTable } from "./PhaseTable";
import { ReplayCube, type Player, type Replay } from "./ReplayCube";
import { Timeline } from "./Timeline";

const SPEEDS = [
  { value: "0.25", label: "0.25×" },
  { value: "0.5", label: "0.5×" },
  { value: "1", label: "1×" },
];

interface ReviewScreenProps {
  open: boolean;
  solve: Solve;
  solves: Solve[];
  clip: Clip | null;
  /** The camera's frames are still being read. */
  reading: boolean;
  /** The camera couldn't read this solve, so its phases can be marked by hand. */
  canMark: boolean;
  /** Drawn in place of a video, for the sample. It can be watched but not edited. */
  replay?: Replay;
  /** Instead of the date. */
  description?: string;
  onChange: (id: string, analysis: Analysis | undefined) => void;
  onClose: () => void;
}

export default function ReviewScreen(props: ReviewScreenProps) {
  const { open, solve, description, onClose } = props;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={formatTime(effectiveMs(solve))}
      description={description ?? formatDateTime(solve.date)}
      size="full"
    >
      <Review {...props} />
    </Modal>
  );
}

function Review({ solve, solves, clip, reading, canMark, replay, onChange }: ReviewScreenProps) {
  const video = useRef<Player>(null);
  const playhead = useRef<HTMLDivElement>(null);
  const clock = useRef<HTMLSpanElement>(null);
  /** Position in the solve. Kept out of state: it changes every frame. */
  const position = useRef(0);

  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState("1");
  const [marks, setMarks] = useState<number[]>([]);
  const [pauseFrom, setPauseFrom] = useState<number | null>(null);

  const analysis = solve.analysis;
  const playable = clip !== null || replay !== undefined;
  /** Where the solve starts in the video. */
  const offsetMs = clip?.offsetMs ?? 0;
  const splits = useMemo(() => analysis?.splits ?? [], [analysis]);
  const pauses = useMemo(() => analysis?.pauses ?? [], [analysis]);
  const report = useMemo(() => buildReport(solve, solves), [solve, solves]);
  const marking = canMark && splits.length === 0;

  const show = useCallback(
    (ms: number) => {
      position.current = ms;
      const share = Math.min(1, Math.max(0, ms / solve.ms));
      if (playhead.current) playhead.current.style.left = `${share * 100}%`;
      if (clock.current) clock.current.textContent = (ms / 1000).toFixed(2);
    },
    [solve.ms],
  );

  const seek = useCallback(
    (ms: number) => {
      const next = Math.min(solve.ms, Math.max(0, ms));
      if (video.current) video.current.currentTime = (offsetMs + next) / 1000;
      show(next);
    },
    [solve.ms, offsetMs, show],
  );

  // Set as the element appears: its load events can fire before React is
  // listening, and a time set early is kept as the starting position.
  const attach = useCallback(
    (element: Player | null) => {
      video.current = element;
      if (element) element.currentTime = (offsetMs + position.current) / 1000;
    },
    [offsetMs],
  );

  useEffect(() => {
    if (!playing) return;
    let frame = requestAnimationFrame(function tick() {
      const element = video.current;
      if (!element) return;
      const ms = element.currentTime * 1000 - offsetMs;
      // Stop at the end of the solve, not at the end of the recording.
      if (ms >= solve.ms) element.pause();
      show(Math.max(0, Math.min(ms, solve.ms)));
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, offsetMs, solve.ms, show]);

  const togglePlay = useCallback(() => {
    const element = video.current;
    if (!element) return;
    if (!element.paused) return element.pause();
    if (position.current >= solve.ms - 20) seek(0);
    element.playbackRate = Number(speed);
    void element.play().catch(() => setPlaying(false));
  }, [solve.ms, speed, seek]);

  const step = useCallback(
    (frames: number) => {
      video.current?.pause();
      seek(position.current + (frames * 1000) / (clip?.frameRate || 30));
    },
    [clip, seek],
  );

  const save = useCallback(
    (next: Partial<Analysis>) => {
      const value: Analysis = { ...analysis, splits, pauses, ...next };
      const empty = value.splits.length === 0 && value.pauses.length === 0;
      onChange(solve.id, empty ? undefined : value);
    },
    [analysis, splits, pauses, onChange, solve.id],
  );

  const mark = useCallback(() => {
    if (!marking) return;
    // Marks must run forwards, so an earlier playhead lands on the last one.
    const next = [...marks, Math.round(Math.max(position.current, marks.at(-1) ?? 0))];
    if (next.length < MARK_LABELS.length) return setMarks(next);
    setMarks([]);
    save({ splits: splitsFromMarks(next) });
  }, [marking, marks, save]);

  const markPause = useCallback(() => {
    if (!canMark) return;
    if (pauseFrom === null) return setPauseFrom(position.current);
    save({ pauses: addPause(pauses, pauseFrom, position.current) });
    setPauseFrom(null);
  }, [canMark, pauseFrom, pauses, save]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const onControl = event.target instanceof Element && event.target.closest("button, a");
      const key = event.key.toLowerCase();
      if (key === " " && !onControl) togglePlay();
      else if (key === "arrowleft") step(-1);
      else if (key === "arrowright") step(1);
      else if (key === "m" && !event.repeat) mark();
      else if (key === "p" && !event.repeat) markPause();
      else if (/^[1-4]$/.test(key) && splits[Number(key) - 1]) {
        seek(splits[Number(key) - 1]!.startMs);
      } else return;
      event.preventDefault();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [togglePlay, step, mark, markPause, seek, splits]);

  const emptyText = reading
    ? "Finding your splits."
    : canMark
      ? "Mark the phases to see this."
      : "This solve has no splits.";
  const total = report && totalText(report);
  const fastest = report && fastestText(report);
  const scramble = solve.scramble && solve.scramble !== NO_SCRAMBLE ? solve.scramble : null;

  const onPause = (seconds: number) => {
    setPlaying(false);
    // The last animation frame can be a little behind the video.
    show(Math.max(0, Math.min(seconds * 1000 - offsetMs, solve.ms)));
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_27rem] lg:gap-6 tall:lg:gap-8">
      <div className="flex min-w-0 flex-col gap-3 tall:lg:gap-4">
        {playable ? (
          // Its own shape, unless a short window needs the height for what's underneath.
          <div
            className={cn(
              "relative aspect-video max-h-[46svh] w-full lg:min-h-48",
              canMark ? "lg:max-h-[calc(100dvh-28rem)]" : "lg:max-h-[calc(100dvh-21rem)]",
            )}
          >
            {clip ? (
              <video
                ref={attach}
                src={clip.url}
                muted
                playsInline
                preload="auto"
                aria-label="Video of this solve"
                onPlay={() => setPlaying(true)}
                onPause={(event) => onPause(event.currentTarget.currentTime)}
                onClick={togglePlay}
                className="absolute inset-0 size-full cursor-pointer rounded-xl bg-black"
              />
            ) : null}
            {replay ? (
              <ReplayCube
                ref={attach}
                replay={replay}
                onPlay={() => setPlaying(true)}
                onPause={onPause}
                onClick={togglePlay}
                className="absolute inset-0 size-full cursor-pointer rounded-xl bg-ink-900"
              />
            ) : null}
          </div>
        ) : (
          <div className="flex items-center gap-3 rounded-xl border border-white/[0.13] px-4 py-3 text-[14px] text-faint">
            <VideoOff className="size-4 shrink-0" aria-hidden="true" />
            The video is gone. pbtimer only keeps the latest solve's clip, until you close the page.
          </div>
        )}

        {playable ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <div className="flex items-center gap-1">
              <IconButton label="Back one frame" onClick={() => step(-1)}>
                <ChevronLeft className="size-4" aria-hidden="true" />
              </IconButton>
              <IconButton label={playing ? "Pause" : "Play"} variant="default" onClick={togglePlay}>
                {playing ? (
                  <PauseIcon className="size-4" aria-hidden="true" />
                ) : (
                  <Play className="size-4" aria-hidden="true" />
                )}
              </IconButton>
              <IconButton label="Forward one frame" onClick={() => step(1)}>
                <ChevronRight className="size-4" aria-hidden="true" />
              </IconButton>
            </div>
            <p className="font-mono text-[14px] tabular-nums text-faint">
              <span ref={clock} className="text-chalk">
                0.00
              </span>{" "}
              / {formatTime(solve.ms)}
            </p>
            <Segmented
              label="Playback speed"
              value={speed}
              options={SPEEDS}
              onChange={(value) => {
                setSpeed(value);
                if (video.current) video.current.playbackRate = Number(value);
              }}
              className="ml-auto"
            />
            {clip ? (
              <a
                href={clip.url}
                download={`pbtimer-${new Date(solve.date).toISOString().slice(0, 19).replace(/:/g, "")}.${clip.extension}`}
                aria-label="Download video"
                title="Download video"
                className="grid size-9 place-items-center rounded-xl text-muted transition-colors hover:bg-white/[0.05] hover:text-chalk pointer-coarse:size-11"
              >
                <Download className="size-4" aria-hidden="true" />
              </a>
            ) : null}
          </div>
        ) : null}

        <Timeline
          solveMs={solve.ms}
          splits={splits}
          pauses={pauses}
          changes={report?.phases.map((phase) => phase.usual?.change) ?? []}
          marks={marks}
          playheadRef={playhead}
          onSeek={seek}
          onSplitsChange={
            replay ? null : (next: Split[]) => save({ splits: next, turns: undefined })
          }
        />

        {canMark ? (
          <div className="flex flex-wrap items-center gap-2">
            {marking ? (
              <Button variant="primary" onClick={mark}>
                <Flag className="size-3.5" aria-hidden="true" />
                Mark: {MARK_LABELS[marks.length]}
                <kbd className="kbd max-sm:hidden">M</kbd>
              </Button>
            ) : null}
            {marks.length > 0 ? (
              <Button variant="ghost" onClick={() => setMarks(marks.slice(0, -1))}>
                <Undo2 className="size-3.5" aria-hidden="true" />
                Undo mark
              </Button>
            ) : null}
            <Button variant="outline" onClick={markPause}>
              <Hourglass className="size-3.5" aria-hidden="true" />
              {pauseFrom === null ? "Pause starts here" : "Pause ends here"}
              <kbd className="kbd max-sm:hidden">P</kbd>
            </Button>
            {splits.length > 0 ? (
              <Button variant="ghost" onClick={() => save({ splits: [] })}>
                <RotateCcw className="size-3.5" aria-hidden="true" />
                Mark again
              </Button>
            ) : null}
          </div>
        ) : null}

        {marking ? (
          <p className="text-[13.5px] leading-5 text-faint">
            The camera couldn't read this solve, but you can still mark it yourself. Move the video
            to each moment and mark it. You need five marks, from your first turn to your last.
          </p>
        ) : null}

        {pauses.length > 0 ? (
          <section className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="eyebrow">Pauses</h3>
            <ul className="contents">
              {pauses.map((pause) => (
                <li key={pause.startMs} className="flex items-center">
                  <button
                    type="button"
                    onClick={() => seek(pause.startMs)}
                    className="cursor-pointer rounded-md px-1.5 py-1 font-mono text-[13px] tabular-nums text-chalk-dim transition-colors hover:bg-white/[0.05] hover:text-chalk pointer-coarse:py-2.5"
                  >
                    {seconds(pause.endMs - pause.startMs)} at {seconds(pause.startMs)}
                  </button>
                  {replay ? null : (
                    <IconButton
                      label={`Remove the pause at ${seconds(pause.startMs)}`}
                      size="icon-xs"
                      onClick={() => save({ pauses: pauses.filter((other) => other !== pause) })}
                    >
                      <X className="size-3" aria-hidden="true" />
                    </IconButton>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {scramble ? (
          <p className="text-[13px] leading-5 text-faint">
            <span className="eyebrow mr-2">Scramble</span>
            <span className="font-mono">{scramble}</span>
          </p>
        ) : null}

        {playable ? null : <CasesMet solve={solve} solves={solves} />}
      </div>

      <aside
        // Spread out, so it ends level with the video side.
        className="flex min-w-0 flex-col gap-3 tall:gap-6 lg:justify-between"
        aria-label="What this solve shows"
      >
        {report && report.phases.length > 0 ? (
          <section>
            <h3 className="text-[15px] leading-5 text-chalk">{total ?? "Time per phase"}</h3>
            {report.hasUsual ? (
              <p className="mt-0.5 text-[14px] leading-5 text-chalk-dim">{phasesText(report)}</p>
            ) : (
              <p className="mt-0.5 text-[13px] leading-5 text-faint">
                Each phase gets compared once {MIN_HISTORY} earlier solves have splits. You have{" "}
                {report.reviewed} before this one.
              </p>
            )}
            {fastest ? <p className="mt-0.5 text-[14px] leading-5 text-good">{fastest}</p> : null}
            <div className="mt-2 tall:mt-4">
              <PhaseTable report={report} solveMs={solve.ms} />
            </div>
            <p className="mt-1.5 tall:mt-3 text-[12.5px] leading-[1.125rem] text-faint">
              {report.hasUsual
                ? `Your usual is the median of your last ${report.reviewed} solves with splits. `
                : ""}
              First turn {seconds(report.startDelayMs!)} after the start, timer stopped{" "}
              {seconds(report.stopDelayMs!)} after the last turn.
              {report.phases.every((phase) => phase.turns !== null)
                ? " Turns and TPS are estimates from the video."
                : ""}
            </p>
          </section>
        ) : null}

        <section>
          <h3 className="eyebrow mb-1.5 tall:mb-2">Where you lost time</h3>
          {report && report.slowdowns.length > 0 ? (
            <ol className="divide-y divide-white/[0.13] border-y border-white/[0.13]">
              {report.slowdowns.map((slowdown) => (
                <li key={slowdown.text}>
                  <button
                    type="button"
                    onClick={() => seek(slowdown.atMs)}
                    className="w-full cursor-pointer py-1 tall:py-2 text-left text-[14px] leading-5 pointer-coarse:py-3 text-chalk-dim transition-colors hover:text-accent"
                  >
                    {slowdown.text}
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-[14px] leading-5 text-faint">
              {!report
                ? emptyText
                : report.hasUsual
                  ? "Nothing was much slower than usual."
                  : "No long pauses."}
            </p>
          )}
        </section>

        {playable ? <CasesMet solve={solve} solves={solves} /> : null}
      </aside>
    </div>
  );
}
