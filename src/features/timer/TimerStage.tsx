import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { CubeNet, supportsNet } from "../../components/CubeNet";
import { ScrambleBar } from "../../components/ScrambleBar";
import { Button } from "../../components/ui/Button";
import { Segmented } from "../../components/ui/Segmented";
import { TimerDisplay } from "../../components/TimerDisplay";
import { TypeInTimer } from "../../components/TypeInTimer";
import type { useTimer } from "../../hooks/useTimer";
import { cn } from "../../lib/cn";
import { puzzleById } from "../../lib/puzzles";
import type { Penalty, PuzzleId, Settings } from "../../lib/types";
import type { Camera } from "../../vision/useCamera";
import type { Reader } from "../../vision/useReader";
import { CameraTile } from "./CameraTile";

interface TimerStageProps {
  timer: ReturnType<typeof useTimer>;
  settings: Settings;
  puzzle: PuzzleId;
  scramble: string;
  loading: boolean;
  onNextScramble: () => void;
  onTypedTime: (ms: number) => void;
  /** Penalty and deleted mark of the solve still on the digits. */
  penalty: Penalty;
  deleted: boolean;
  showNet: boolean;
  onToggleNet: () => void;
  /** An attempt is in progress, so everything but the digits and the preview steps back. */
  focusing: boolean;
  touch: boolean;
  typedMode: boolean;
  modalOpen: boolean;
  /** Set while the camera is in use. */
  camera: Camera | null;
  reader: Reader;
  /** Set while the camera could be turned on and isn't. */
  onEnableCamera: (() => void) | null;
  /** What the last solve showed, placed under the time. */
  result: ReactNode;
}

/** The scramble, the digits and the hint. The whole area works as the timer. */
export function TimerStage({
  timer,
  settings,
  puzzle,
  scramble,
  loading,
  onNextScramble,
  onTypedTime,
  penalty,
  deleted,
  showNet,
  onToggleNet,
  focusing,
  touch,
  typedMode,
  modalOpen,
  camera,
  reader,
  onEnableCamera,
  result,
}: TimerStageProps) {
  /** The typed-time field, so a click anywhere on the stage can refocus it. */
  const typedTimeInput = useRef<HTMLInputElement>(null);
  /** True while a press that started on the stage is still waiting for its up. */
  const stagePress = useRef(false);
  const netAvailable = supportsNet(puzzle);
  // With the camera on, the preview has the corner unless the net is asked for.
  const [netOverCamera, setNetOverCamera] = useState(false);
  const netShown = camera ? netAvailable && netOverCamera : showNet;
  /** You can keep an eye on the preview while solving. The net only helps before that. */
  const previewStays = focusing && camera !== null && !netShown;
  const toggleLabel = netShown ? "Hide cube state" : "Show cube state";

  // The typed-time field is the timer, so it holds focus unless a dialog owns
  // it; clicking anywhere on the stage puts the caret back.
  useEffect(() => {
    if (!typedMode || modalOpen) return;
    typedTimeInput.current?.focus();
  }, [typedMode, modalOpen]);

  // Hidden during an attempt, so it only ever covers what to do before one.
  const hint = (() => {
    if (typedMode) return "Type a time, then press Enter";
    if (!settings.inspection) {
      return touch ? "Hold anywhere, then release to start" : "Hold space, then release to start";
    }
    return touch ? "Tap anywhere to start inspection" : "Press space to start inspection";
  })();

  /**
   * The stage as a whole is the timer: pressing almost anywhere arms it, and on
   * a touch screen a tap begins inspection outright. Anything interactive keeps
   * its own presses, and a press that started elsewhere never releases one here.
   */
  function onStagePointerDown(event: ReactPointerEvent<HTMLElement>) {
    if (event.button !== 0) return;

    // The typing field owns the stage: a press only puts the caret back, and
    // must never arm the clock that is not on screen.
    if (typedMode) {
      typedTimeInput.current?.focus();
      return;
    }

    const target = event.target;
    if (
      target instanceof Element &&
      target.closest(
        "button, a, input, select, textarea, video, [role='separator'], [role='listbox']",
      )
    ) {
      return;
    }

    // A finger rarely gives a clean press and release: the layout moves under
    // it, and the browser may cancel the pointer. Starting inspection on the
    // press itself is what makes a single tap enough.
    if (
      touch &&
      settings.inspection &&
      !timer.inspecting &&
      (timer.status === "idle" || timer.status === "stopped")
    ) {
      timer.startInspection();
      return;
    }

    // Captured, so the release still arrives if the layout shifts mid-press.
    event.currentTarget.setPointerCapture(event.pointerId);
    stagePress.current = true;
    timer.press();
  }

  function onStagePointerUp() {
    if (!stagePress.current) return;
    stagePress.current = false;
    timer.release();
  }

  function onStagePointerCancel() {
    if (!stagePress.current) return;
    stagePress.current = false;
    timer.abortPress();
  }

  return (
    <section
      onPointerDown={onStagePointerDown}
      onPointerUp={onStagePointerUp}
      onPointerCancel={onStagePointerCancel}
      className={cn(
        // `overflow-x-clip` keeps a sub-pixel of glyph overflow from ever
        // producing a horizontal scrollbar under the timer. `manipulation`
        // removes the double-tap zoom without blocking a scroll.
        "@container relative touch-manipulation select-none min-h-[calc(100svh-6.5rem)] overflow-x-clip sm:min-h-[calc(100svh-7rem)] lg:min-h-0 lg:overflow-y-auto",
        // While focusing the stage stops being a three-row grid and becomes
        // a single column holding only the timer, which then fills it. With
        // the panel collapsed too (below), the digits are centred in the
        // whole window rather than in the leftover column.
        focusing
          ? "flex flex-col"
          : cn(
              // The digits glide, not jump, when the camera changes the rows.
              "grid grid-cols-1 transition-[grid-template-rows] duration-600 ease-[cubic-bezier(0.45,0,0.2,1)]",
              camera ? "grid-rows-[3fr_auto_4fr]" : "grid-rows-[7fr_auto_8fr]",
              // On a phone the result and the preview share the last row, one above the other.
              camera !== null && Boolean(result) && "max-sm:grid-rows-[3fr_auto_minmax(19rem,4fr)]",
            ),
      )}
    >
      {/* Hidden rather than unmounted while focusing: keeping the children in
          the same positions means the timer element is never remounted, so a
          pointer held down to arm it never loses its capture. `display: none`
          also stops the cube net painting for a frame while the layout
          changes, which is what made it flash to the side. */}
      <ScrambleBar
        scramble={scramble}
        loading={loading}
        puzzleLabel={puzzleById(puzzle).label}
        onNext={onNextScramble}
        className={cn("col-start-1 row-start-1 self-start", focusing && "hidden")}
      />

      {/* The stage is three rows: the scramble, the digits, the hint. The two
          outer rows share the leftover height equally, so the digits land in
          the middle of the screen however tall the scramble is. Centring them
          in the space left under the scramble instead pulled the timer down
          with the scramble — a 7×7 or a wrapped 4×4 moved the digits 45px —
          which is why no single padding value ever sat right. Equal rows also
          keep the digits clear of the scramble: when the scramble is too tall
          for its half, that row grows to fit it and pushes the digits down
          instead of letting them land behind the text.

          Once an attempt starts, only the digits and the preview stay, and
          the stage turns into one flexible cell, so the digits are centred
          no matter how long the scramble is. */}
      <div
        className={cn(
          "col-start-1 row-start-2 flex items-center justify-center px-3 py-2 sm:px-4",
          focusing ? "relative z-10 flex-1 py-0" : "relative",
        )}
      >
        <div
          className={cn(
            "w-full max-w-[1100px] rounded-2xl px-2 py-3 @container",
            typedMode ? "cursor-text" : "cursor-pointer",
          )}
        >
          {typedMode ? (
            <TypeInTimer inputRef={typedTimeInput} onSubmit={onTypedTime} disabled={modalOpen} />
          ) : (
            <TimerDisplay
              status={timer.status}
              elapsed={timer.elapsed}
              clock={timer.clock}
              inspecting={timer.inspecting}
              inspectionLeft={timer.inspectionLeft}
              hideRunningTime={settings.hideRunningTime}
              inspectionEnabled={settings.inspection}
              penalty={penalty}
              zoomed={focusing}
              deleted={deleted}
            />
          )}
        </div>
        {/* Out of the flow, so the digits don't move when it appears. */}
        {result ? (
          <div
            className={cn(
              "absolute inset-x-0 top-full z-10",
              // Narrower beside the preview, which takes the left corner.
              camera && "@min-[700px]:mx-auto @min-[700px]:max-w-xs",
            )}
          >
            {result}
          </div>
        ) : null}
      </div>

      <div
        className={cn(
          "col-start-1 row-start-3 items-center self-end pb-2 sm:pb-5",
          // Out of the flow while solving, so the preview stays put and the digits still centre.
          previewStays ? "absolute inset-x-0 bottom-0" : "relative",
          focusing && !previewStays ? "hidden" : "flex flex-col",
        )}
      >
        {/* Above the hint on phones, anchored to the bottom corner on wider
            screens where there is room beside the hint. The toggle shares
            the same 16px left/bottom inset as the net so the block reads as
            one corner widget. */}
        {/* The preview, or the cube net. Above the hint on a narrow stage,
            in the bottom corner where there is room beside it. */}
        {netAvailable || camera ? (
          <div className="pointer-events-none absolute bottom-full left-4 mb-2 @min-[700px]:bottom-4 @min-[700px]:mb-0">
            {camera ? (
              // Side by side on a narrow stage, so the digits keep their room.
              <div className="flex animate-rise-in flex-row-reverse items-end justify-end gap-3 @min-[700px]:flex-col @min-[700px]:items-start @min-[700px]:gap-2">
                {netAvailable ? (
                  <Segmented
                    label="Corner view"
                    className={cn("pointer-events-auto", focusing && "invisible")}
                    value={netShown ? "cube" : "camera"}
                    onChange={(view) => setNetOverCamera(view === "cube")}
                    options={[
                      { value: "camera", label: "Camera" },
                      { value: "cube", label: "Cube" },
                    ]}
                  />
                ) : null}
                {netShown ? (
                  <CubeNet scramble={scramble} puzzle={puzzle} />
                ) : (
                  <CameraTile
                    camera={camera}
                    reader={reader}
                    compact={result !== null}
                    attempting={focusing}
                    running={timer.status === "running"}
                  />
                )}
              </div>
            ) : (
              <div className="relative animate-rise-in">
                {netShown ? <CubeNet scramble={scramble} puzzle={puzzle} /> : null}
                <button
                  type="button"
                  onClick={onToggleNet}
                  aria-pressed={netShown}
                  aria-label={toggleLabel}
                  title={toggleLabel}
                  className={cn(
                    "pointer-events-auto grid size-6 cursor-pointer place-items-center rounded-md border border-white/[0.13] text-faint transition-colors hover:border-white/[0.16] hover:text-chalk pointer-coarse:size-8",
                    netShown ? "absolute -bottom-2 -left-2 bg-ink-950" : "relative",
                  )}
                >
                  {netShown ? (
                    <ArrowDownLeft className="size-3.5" aria-hidden="true" />
                  ) : (
                    <ArrowUpRight className="size-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>
            )}
          </div>
        ) : null}

        {/* The way into the camera for someone who hasn't found it. */}
        {onEnableCamera ? (
          <div className="mb-2 flex items-center gap-3 px-4 lg:hidden @min-[700px]:absolute @min-[700px]:right-4 @min-[700px]:bottom-4 @min-[700px]:mb-0 @min-[700px]:max-w-[13rem] @min-[700px]:flex-col @min-[700px]:items-end @min-[700px]:gap-2 @min-[700px]:px-0">
            <p className="text-[13px] leading-5 text-muted @min-[700px]:text-right">
              Film your solves to see where they slow down.
            </p>
            <Button variant="default" size="sm" onClick={onEnableCamera}>
              Turn on camera
            </Button>
          </div>
        ) : null}

        {/* A phone drives the timer by touch, so the keyboard hint is just
            a line of text eating the vertical space the digits want. */}
        <p
          className={cn(
            "hidden h-5 items-center gap-2 text-[12px] text-faint transition-opacity duration-200 sm:flex",
            // The preview has the left corner, so the hint moves out of its way.
            camera && "@min-[700px]:mr-4 @min-[700px]:self-end",
            focusing && "invisible",
          )}
        >
          {touch ? null : typedMode ? (
            <kbd className="kbd">enter</kbd>
          ) : (
            <kbd className="kbd">space</kbd>
          )}
          <span>{hint}</span>
        </p>
      </div>
    </section>
  );
}
