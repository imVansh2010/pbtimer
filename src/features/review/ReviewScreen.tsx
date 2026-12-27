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
import { buildReport, historyFor, MIN_HISTORY, seconds } from "../../analysis/report";
import { addPause, MARK_LABELS, PHASE_LABELS, splitsFromMarks } from "../../analysis/splits";
import { Button, IconButton } from "../../components/ui/Button";
import { Modal } from "../../components/ui/Modal";
import { Segmented } from "../../components/ui/Segmented";
import { formatDateTime, formatTime } from "../../lib/format";
import { effectiveMs } from "../../lib/stats";
import type { Analysis, Solve, Split } from "../../lib/types";
import type { Clip } from "../../vision/useRecorder";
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
  onChange: (id: string, analysis: Analysis | undefined) => void;
  onClose: () => void;
}

export default function ReviewScreen(props: ReviewScreenProps) {
  const { open, solve, onClose } = props;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={formatTime(effectiveMs(solve))}
      description={formatDateTime(solve.date)}
      size="full"
      titleSize="lg"
    >
      <Review {...props} />
    </Modal>
  );
}

function Review({ solve, solves, clip, onChange }: ReviewScreenProps) {
  const video = useRef<HTMLVideoElement>(null);
  const playhead = useRef<HTMLDivElement>(null);
  const clock = useRef<HTMLSpanElement>(null);
  /** Position in the solve. Kept out of state: it changes every frame. */
  const position = useRef(0);

  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState("1");
  const [marks, setMarks] = useState<number[]>([]);
  const [pauseFrom, setPauseFrom] = useState<number | null>(null);

  const analysis = solve.analysis;
  const splits = useMemo(() => analysis?.splits ?? [], [analysis]);
  const pauses = useMemo(() => analysis?.pauses ?? [], [analysis]);
  const report = useMemo(() => buildReport(solve, solves), [solve, solves]);
  const marking = splits.length === 0 && clip !== null;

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
      if (video.current && clip) video.current.currentTime = (clip.offsetMs + next) / 1000;
      show(next);
    },
    [solve.ms, clip, show],
  );

  // Set as the element appears: its load events can fire before React is
  // listening, and a time set early is kept as the starting position.
  const attach = useCallback(
    (element: HTMLVideoElement | null) => {
      video.current = element;
      if (element && clip) element.currentTime = (clip.offsetMs + position.current) / 1000;
    },
    [clip],
  );

  useEffect(() => {
    if (!playing || !clip) return;
    let frame = requestAnimationFrame(function tick() {
      const element = video.current;
      if (!element) return;
      const ms = element.currentTime * 1000 - clip.offsetMs;
      // Stop at the end of the solve, not at the end of the recording.
      if (ms >= solve.ms) element.pause();
      show(Math.max(0, Math.min(ms, solve.ms)));
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, clip, solve.ms, show]);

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
      const value = { splits, pauses, ...next };
      const empty = value.splits.length === 0 && value.pauses.length === 0;
      onChange(solve.id, empty ? undefined : value);
    },
    [splits, pauses, onChange, solve.id],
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
    if (!clip) return;
    if (pauseFrom === null) return setPauseFrom(position.current);
    save({ pauses: addPause(pauses, pauseFrom, position.current) });
    setPauseFrom(null);
  }, [clip, pauseFrom, pauses, save]);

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

  const reviewed = historyFor(solve, solves).length;

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0 space-y-3">
        {clip ? (
          <video
            ref={attach}
            src={clip.url}
            muted
            playsInline
            preload="auto"
            aria-label="Video of this solve"
            onPlay={() => setPlaying(true)}
            onPause={(event) => {
              setPlaying(false);
              // The last animation frame can be a little behind the video.
              const ms = event.currentTarget.currentTime * 1000 - clip.offsetMs;
              show(Math.max(0, Math.min(ms, solve.ms)));
            }}
            onClick={togglePlay}
            className="mx-auto aspect-video max-h-[46svh] w-full cursor-pointer rounded-xl bg-black"
          />
        ) : (
          <div className="flex items-center gap-3 rounded-xl border border-white/[0.07] px-4 py-5 text-[13px] text-faint">
            <VideoOff className="size-4 shrink-0" aria-hidden="true" />
            The video is gone. pbtimer only keeps the latest solve's clip, until you close the page.
          </div>
        )}

        {clip ? (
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
            <p className="font-mono text-[13px] tabular-nums text-faint">
              <span ref={clock} className="text-chalk">
                0.00
              </span>{" "}
              / {(solve.ms / 1000).toFixed(2)}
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
            <a
              href={clip.url}
              download={`pbtimer-${new Date(solve.date).toISOString().slice(0, 19).replace(/:/g, "")}.${clip.extension}`}
              aria-label="Download video"
              title="Download video"
              className="grid size-9 place-items-center rounded-xl text-muted transition-colors hover:bg-white/[0.05] hover:text-chalk pointer-coarse:size-11"
            >
              <Download className="size-4" aria-hidden="true" />
            </a>
          </div>
        ) : null}

        <Timeline
          solveMs={solve.ms}
          splits={splits}
          pauses={pauses}
          marks={marks}
          playheadRef={playhead}
          onSeek={seek}
          onSplitsChange={(next: Split[]) => save({ splits: next })}
        />

        {clip ? (
          <div className="flex flex-wrap items-center gap-2">
            {marking ? (
              <Button variant="primary" onClick={mark}>
                <Flag className="size-3.5" aria-hidden="true" />
                Mark: {MARK_LABELS[marks.length]}
                <kbd className="kbd hidden sm:inline">M</kbd>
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
              <kbd className="kbd hidden sm:inline">P</kbd>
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
          <p className="text-[12.5px] leading-5 text-faint">
            Move the video to each moment and mark it. You need five marks, from your first turn to
            your last.
          </p>
        ) : null}
      </div>

      <aside className="min-w-0 space-y-5" aria-label="What this solve shows">
        <section>
          <h3 className="eyebrow mb-2">Where you lost time</h3>
          {report && report.slowdowns.length > 0 ? (
            <ol className="space-y-1">
              {report.slowdowns.map((slowdown) => (
                <li key={slowdown.text}>
                  <button
                    type="button"
                    onClick={() => seek(slowdown.atMs)}
                    className="w-full cursor-pointer rounded-lg border border-white/[0.07] px-3 py-2 text-left text-[13px] leading-5 text-chalk-dim transition-colors hover:border-accent-line hover:text-chalk"
                  >
                    {slowdown.text}
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-[13px] leading-5 text-faint">
              {!report
                ? "Mark the phases to see this."
                : report.hasUsual
                  ? "Nothing was much slower than usual."
                  : "No pauses marked."}
            </p>
          )}
          {report && report.phases.length > 0 && !report.hasUsual ? (
            <p className="mt-2 text-[12px] leading-5 text-faint">
              After {MIN_HISTORY} reviewed solves, pbtimer compares each one with your usual. You
              have {reviewed} before this one.
            </p>
          ) : null}
        </section>

        {report && report.phases.length > 0 ? (
          <section>
            <h3 className="eyebrow mb-2">Phases</h3>
            <table className="w-full text-[13px]">
              <thead className="sr-only">
                <tr>
                  <th>Phase</th>
                  <th>Time</th>
                  <th>Paused</th>
                </tr>
              </thead>
              <tbody className="font-mono tabular-nums">
                {report.phases.map((phase) => (
                  <tr key={phase.phase} className="border-b border-white/[0.055]">
                    <th scope="row" className="py-1.5 text-left font-sans font-normal">
                      <span
                        className={`phase-${phase.phase} mr-2 inline-block size-2 rounded-sm`}
                      />
                      {PHASE_LABELS[phase.phase]}
                    </th>
                    <td className="text-right text-chalk">{seconds(phase.ms)}</td>
                    <td className="w-24 text-right text-faint">
                      {phase.pauseMs > 0 ? `${seconds(phase.pauseMs)} paused` : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-[12px] leading-5 text-faint">
              First turn {seconds(report.startDelayMs!)} after the start. Timer stopped{" "}
              {seconds(report.stopDelayMs!)} after the last turn.
            </p>
          </section>
        ) : null}

        {pauses.length > 0 ? (
          <section>
            <h3 className="eyebrow mb-2">Pauses</h3>
            <ul className="space-y-0.5">
              {pauses.map((pause) => (
                <li key={pause.startMs} className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => seek(pause.startMs)}
                    className="flex-1 cursor-pointer rounded-md px-2 py-1 text-left font-mono text-[12.5px] tabular-nums text-chalk-dim hover:bg-white/[0.04]"
                  >
                    {seconds(pause.endMs - pause.startMs)} at {seconds(pause.startMs)}
                  </button>
                  <IconButton
                    label="Remove pause"
                    size="icon-xs"
                    onClick={() => save({ pauses: pauses.filter((other) => other !== pause) })}
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </IconButton>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </aside>
    </div>
  );
}
