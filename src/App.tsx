import {
  type CSSProperties,
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import { BarChart3, HelpCircle, Settings as SettingsIcon } from "lucide-react";
import { CameraInfo } from "./features/timer/CameraInfo";
import { CameraSwitch } from "./features/timer/CameraSwitch";
import { Wordmark } from "./components/Wordmark";
import { PuzzleSelect } from "./components/PuzzleSelect";
import { SessionMenu } from "./components/SessionMenu";
import { PbNotice } from "./components/PbNotice";
import { StatsPanel } from "./components/StatsPanel";
import { SolveList } from "./components/SolveList";
import { IconButton } from "./components/ui/Button";
import { SettingsDialog } from "./components/dialogs/SettingsDialog";
import { StatsDialog } from "./components/dialogs/StatsDialog";
import { ExportDialog } from "./components/dialogs/ExportDialog";
import { ConfirmDialog } from "./components/dialogs/ConfirmDialog";
import { HelpDialog } from "./components/dialogs/HelpDialog";
import { PanelResizer } from "./features/timer/PanelResizer";
import { TimerStage } from "./features/timer/TimerStage";
import { useCoarsePointer } from "./features/timer/useCoarsePointer";
import { usePanelWidth } from "./features/timer/usePanelWidth";
import { useShortcuts } from "./features/timer/useShortcuts";
import { useSolveStore } from "./features/timer/useSolveStore";
import { useScramble } from "./hooks/useScramble";
import { useTimer, type SolveResult } from "./hooks/useTimer";
import { recentValidTimes } from "./lib/stats";
import { buildBackupJson, backupFilename, buildExportText, downloadText } from "./lib/export";
import { solvesOfSession } from "./lib/sessions";
import { isPuzzleId, puzzleById } from "./lib/puzzles";
import { readStore, STORAGE_KEYS, writeStore } from "./lib/storage";
import { readSettings } from "./lib/settings";
import { applyAccent } from "./lib/accents";
import { cn } from "./lib/cn";
import type { PuzzleId, Session, Settings, Solve } from "./lib/types";
import { ResultBar } from "./features/timer/ResultBar";
import { AnalysisPanel } from "./features/analysis/AnalysisPanel";
import { useCamera } from "./vision/useCamera";
import { useReader } from "./vision/useReader";
import { useRecorder } from "./vision/useRecorder";
import { canMarkByHand, notesFor } from "./analysis/readerText";
import { compareEach } from "./analysis/report";
import type { Outcome } from "./lib/reading/solveReading";

const ReviewScreen = lazy(() => import("./features/review/ReviewScreen"));
const SampleReview = lazy(() => import("./features/review/SampleReview"));

type DialogId = "settings" | "stats" | "export" | "help" | null;

/** One confirmation slot, so every destructive action shares the same dialog. */
interface Confirmation {
  title: string;
  description: string;
  confirmLabel: string;
  action: () => void;
}

export default function App() {
  const [settings, setSettings] = useState<Settings>(readSettings);

  const [puzzle, setPuzzle] = useState<PuzzleId>(() => {
    const stored = readStore<unknown>(STORAGE_KEYS.puzzle, "333");
    return isPuzzleId(stored) ? stored : "333";
  });

  const [showNet, setShowNet] = useState<boolean>(
    () => readStore<unknown>(STORAGE_KEYS.cubeNet, true) !== false,
  );

  const [dialog, setDialog] = useState<DialogId>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [panelWidth, setPanelWidth] = usePanelWidth();

  const { scramble, loading, next: nextScramble } = useScramble(puzzle);

  useLayoutEffect(() => {
    applyAccent(settings.accent);
  }, [settings.accent]);

  useEffect(() => {
    writeStore(STORAGE_KEYS.settings, settings);
  }, [settings]);

  useEffect(() => {
    writeStore(STORAGE_KEYS.puzzle, puzzle);
  }, [puzzle]);

  useEffect(() => {
    writeStore(STORAGE_KEYS.cubeNet, showNet);
  }, [showNet]);

  // Space belongs to the timer, so pointer clicks must not park focus on a
  // control: a focused button would swallow the next space press, and pressing
  // space while it is focused draws a focus ring on it. The check is against
  // `Element`, not `HTMLElement`, because icon buttons receive the click on the
  // <svg> inside them and the resize handle is a plain div.
  useEffect(() => {
    function onMouseDown(event: MouseEvent) {
      const target = event.target;
      if (target instanceof Element && target.closest("button, [role='separator']")) {
        event.preventDefault();
      }
    }
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, []);

  const touch = useCoarsePointer();
  // The id stays after closing, so the dialog can play its exit.
  const [review, setReview] = useState<{ id: string | null; open: boolean }>({
    id: null,
    open: false,
  });
  const openReview = useCallback((id: string) => setReview({ id, open: true }), []);
  /** Loaded once it is asked for, and kept so the dialog can play its exit. */
  const [sample, setSample] = useState<"unused" | "open" | "closed">("unused");
  const openSample = useCallback(() => setSample("open"), []);
  const closeSample = useCallback(() => setSample("closed"), []);
  const closeReview = useCallback(() => setReview((r) => ({ ...r, open: false })), []);

  /**
   * Typed times replace the clock on a desktop. A touch screen has no keyboard
   * to type on, so the option is ignored there.
   */
  const typedMode = settings.typeInTime && !touch;
  const modalOpen = dialog !== null || confirmation !== null || review.open || sample === "open";

  // Only 3×3 solves are analyzed, and a typed time has nothing to film.
  const cameraOn = settings.camera && puzzle === "333" && !typedMode;
  const camera = useCamera(cameraOn);

  const timer = useTimer({
    inspection: settings.inspection,
    holdMs: settings.holdMs,
    active: !modalOpen && !typedMode,
    // Runs when a solve ends, by which time the store below exists.
    onSolveComplete: (result) => recordSolve(result),
  });
  const { cancelInspection, resetDisplay } = timer;

  const store = useSolveStore({ puzzle, setPuzzle, resetDisplay });
  const {
    solves,
    sessions,
    activeSession,
    sessionSolves,
    stats,
    record,
    leaveView,
    clearDeletedMark,
    applyPenalty,
    deleteSolve,
    deleteSolves,
    deleteSession,
    resetAll,
  } = store;

  function recordSolve(result: SolveResult) {
    const id = record(result, scramble);
    if (result.startedAt !== undefined) {
      recorder.finish(id, result.startedAt);
      reader.finish(id, result.startedAt, result.ms);
    }
    nextScramble();
  }

  /**
   * From the first press until the solve is recorded, everything except the
   * digits steps back — including the header. The page comes back only once the
   * solve is on the clock.
   */
  const focusing =
    timer.inspecting ||
    timer.status === "holding" ||
    timer.status === "ready" ||
    timer.status === "running";
  const running = timer.status === "running";
  const recorder = useRecorder(camera.stream, focusing);
  const clip = recorder.clip;

  const [lastRead, setLastRead] = useState<{ solveId: string; outcome: Outcome } | null>(null);
  const { addDetected } = store;
  const onRead = useCallback(
    (solveId: string, outcome: Outcome) => {
      if (outcome.analysis) addDetected(solveId, outcome.analysis);
      setLastRead({ solveId, outcome });
    },
    [addDetected],
  );
  const reader = useReader({
    stream: camera.stream,
    scramble,
    attempting: focusing,
    running,
    onRead,
  });

  const reviewSolve = solves.find((solve) => solve.id === review.id) ?? null;
  // Another tab can delete the solve under review, which must not leave the
  // timer locked behind a dialog that is no longer there.
  useEffect(() => {
    if (review.open && !reviewSolve) closeReview();
  }, [review.open, reviewSolve, closeReview]);
  const outcomeOf = (id: string) => (lastRead?.solveId === id ? lastRead.outcome : null);
  const canMark = (id: string) =>
    canMarkByHand({
      filmed: clip?.solveId === id,
      reading: reader.readingId === id,
      outcome: outcomeOf(id),
    });
  function notesOf(solve: Solve) {
    const outcome = outcomeOf(solve.id);
    const marked = (solve.analysis?.splits.length ?? 0) > 0;
    if (outcome) return notesFor(outcome, marked);
    return canMark(solve.id) && !marked
      ? ["The camera didn't read this solve, so it has no splits."]
      : [];
  }
  // The solve on the digits, if there is anything to review about it.
  const settled = store.settledSolve;
  const resultSolve =
    !focusing &&
    settled?.puzzle === "333" &&
    (settled.analysis ||
      settled.id === clip?.solveId ||
      settled.id === recorder.savingId ||
      settled.id === reader.readingId ||
      settled.id === lastRead?.solveId)
      ? settled
      : null;

  // The camera is only for 3×3 solves timed here, so the panel follows suit.
  const analyzing = puzzle === "333" && !typedMode;
  const compared = useMemo(() => compareEach(solves), [solves]);
  const enableCamera = useCallback(() => setSettings((s) => ({ ...s, camera: true })), []);

  useEffect(() => {
    if (focusing) clearDeletedMark();
  }, [focusing, clearDeletedMark]);

  useShortcuts({
    enabled: !modalOpen,
    focusing,
    lastSolve: sessionSolves[0] ?? null,
    nextScramble,
    applyPenalty,
    deleteSolve,
    cancelInspection,
  });

  const trend = useMemo(() => recentValidTimes(sessionSolves, 30), [sessionSolves]);

  const exportText = useMemo(
    () => (dialog === "export" ? buildExportText(sessions, solves) : ""),
    [dialog, sessions, solves],
  );

  const backup = useCallback(
    () => downloadText(backupFilename(), buildBackupJson(sessions, solves), "application/json"),
    [sessions, solves],
  );

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((previous) => ({ ...previous, ...patch }));
  }, []);

  const changePuzzle = useCallback(
    (next: PuzzleId) => {
      if (next === puzzle) return;
      setPuzzle(next);
      leaveView();
    },
    [puzzle, leaveView],
  );

  const { openSession: showSession } = store;
  const openSession = useCallback(
    (session: Session) => {
      showSession(session);
      setDialog(null);
    },
    [showSession],
  );

  const requestDeleteSession = useCallback(
    (session: Session) => {
      const owned = solvesOfSession(solves, session.id);
      setConfirmation({
        title: `Delete ${session.name}?`,
        description:
          owned.length === 0
            ? "This session has no solves in it."
            : `This also deletes the ${owned.length} ${puzzleById(session.puzzle).label} solve${
                owned.length === 1 ? "" : "s"
              } in it. You can't undo this, so export first if you want a copy.`,
        confirmLabel: "Delete session",
        action: () => {
          deleteSession(session);
          setDialog(null);
        },
      });
    },
    [solves, deleteSession],
  );

  /** The list's own button only touches the session it is showing. */
  const requestClearSession = useCallback(() => {
    const count = sessionSolves.length;
    setConfirmation({
      title: `Clear ${activeSession?.name ?? "this session"}?`,
      description: `This deletes the ${count} solve${count === 1 ? "" : "s"} in this session. Your other sessions aren't touched.`,
      confirmLabel: "Clear session",
      action: () => deleteSolves(sessionSolves.map((solve) => solve.id)),
    });
  }, [activeSession, sessionSolves, deleteSolves]);

  const requestReset = useCallback(() => {
    setConfirmation({
      title: "Reset everything?",
      description:
        "This deletes all your solves and sessions, for every event. You can't undo it, so export first if you want a copy.",
      confirmLabel: "Reset everything",
      action: resetAll,
    });
  }, [resetAll]);

  // A dialog would cover a running timer and leave it unstoppable.
  const openDialog = useCallback(
    (next: DialogId) => {
      if (next !== null && running) return;
      setDialog(next);
    },
    [running],
  );

  return (
    <div className="relative flex min-h-dvh flex-col bg-ink-950 lg:h-dvh lg:overflow-hidden">
      <header
        className={cn(
          "relative z-20 h-12 shrink-0 items-center gap-1.5 border-b-2 border-white/[0.13] px-2 sm:h-13 sm:gap-3 sm:px-6",
          // Gone entirely during an attempt, so the stage is the whole window
          // and the digits can sit at its exact centre.
          focusing ? "hidden" : "flex",
        )}
      >
        <PbNotice event={store.pb} />
        <Wordmark />
        <div aria-hidden="true" className="mx-0.5 hidden h-5 w-px bg-white/[0.07] sm:block" />
        <PuzzleSelect value={puzzle} onChange={changePuzzle} disabled={focusing} />
        <SessionMenu
          puzzle={puzzle}
          sessions={sessions}
          solves={solves}
          activeSession={activeSession}
          onSelect={openSession}
          onNew={store.startSession}
          onRename={store.renameSession}
          onDelete={requestDeleteSession}
          disabled={focusing}
        />
        <div className="ml-auto flex items-center gap-0.5">
          {analyzing ? (
            <CameraInfo hidden={focusing}>
              <CameraSwitch
                on={settings.camera}
                state={camera.state}
                onToggle={() => updateSettings({ camera: !settings.camera })}
              />
            </CameraInfo>
          ) : null}
          <IconButton label="Statistics" onClick={() => openDialog("stats")} disabled={running}>
            <BarChart3 className="size-4" aria-hidden="true" />
          </IconButton>
          <IconButton label="How it works" onClick={() => openDialog("help")} disabled={running}>
            <HelpCircle className="size-4" aria-hidden="true" />
          </IconButton>
          <IconButton label="Settings" onClick={() => openDialog("settings")} disabled={running}>
            <SettingsIcon className="size-4" aria-hidden="true" />
          </IconButton>
        </div>
      </header>

      <main
        className="app-main relative z-10 min-h-0 flex-1"
        style={{ "--panel-width": `${focusing ? 0 : panelWidth}px` } as CSSProperties}
      >
        {/* On a phone the timer owns the first screen, with the top of the side
            panel peeking out as a hint that there is more below. */}
        <TimerStage
          timer={timer}
          settings={settings}
          puzzle={puzzle}
          scramble={scramble}
          loading={loading}
          onNextScramble={nextScramble}
          onTypedTime={(ms) => recordSolve({ ms, penalty: "ok" })}
          penalty={settled?.penalty ?? "ok"}
          deleted={store.deletedSettled}
          showNet={showNet}
          onToggleNet={() => setShowNet((visible) => !visible)}
          focusing={focusing}
          touch={touch}
          typedMode={typedMode}
          modalOpen={modalOpen}
          camera={cameraOn ? camera : null}
          reader={reader}
          onEnableCamera={analyzing && !settings.camera ? enableCamera : null}
          result={
            resultSolve ? (
              <ResultBar
                solve={resultSolve}
                solves={solves}
                saving={resultSolve.id === recorder.savingId}
                reading={resultSolve.id === reader.readingId}
                slow={reader.state === "slow"}
                notes={notesOf(resultSolve)}
                canMark={canMark(resultSolve.id)}
                onReview={() => openReview(resultSolve.id)}
              />
            ) : null
          }
        />

        {focusing ? null : <PanelResizer width={panelWidth} onResize={setPanelWidth} />}

        <aside
          className={cn(
            "relative min-h-0 flex-col border-t-2 border-white/[0.13] bg-ink-950/50 lg:overflow-y-auto lg:border-l-2 lg:border-t-0",
            // Out of the layout while focusing, so the collapsed column cannot
            // overflow and the digits centre on the whole screen.
            focusing ? "hidden" : "flex",
          )}
        >
          {analyzing ? (
            <AnalysisPanel
              solves={solves}
              cameraOn={settings.camera}
              onEnableCamera={enableCamera}
              onReview={openReview}
              onSample={openSample}
              disabled={running}
            />
          ) : null}

          <StatsPanel
            sessionName={activeSession?.name ?? "Session"}
            eventLabel={puzzleById(puzzle).short}
            stats={stats}
            trend={trend}
            disabled={running}
            onOpenStats={() => openDialog("stats")}
          />

          <SolveList
            solves={sessionSolves}
            compared={compared}
            onPenalty={applyPenalty}
            onDelete={deleteSolve}
            onDeleteMany={deleteSolves}
            onClear={requestClearSession}
            undo={store.undoCount > 0 ? { count: store.undoCount } : null}
            onUndo={store.undoDelete}
            clipSolveId={clip?.solveId ?? null}
            onReview={openReview}
          />
        </aside>
      </main>

      {reviewSolve ? (
        <Suspense fallback={null}>
          <ReviewScreen
            key={reviewSolve.id}
            open={review.open}
            solve={reviewSolve}
            solves={solves}
            clip={clip?.solveId === reviewSolve.id ? clip : null}
            reading={reader.readingId === reviewSolve.id}
            canMark={canMark(reviewSolve.id)}
            onChange={store.setAnalysis}
            onClose={closeReview}
          />
        </Suspense>
      ) : null}

      {sample === "unused" ? null : (
        <Suspense fallback={null}>
          <SampleReview open={sample === "open"} onClose={closeSample} />
        </Suspense>
      )}

      <SettingsDialog
        open={dialog === "settings"}
        settings={settings}
        typeInAvailable={!touch}
        onChange={updateSettings}
        onClose={() => setDialog(null)}
        onExport={() => openDialog("export")}
        onBackup={backup}
        onImport={store.importSolveGroups}
        onReset={requestReset}
      />

      <StatsDialog
        open={dialog === "stats"}
        onClose={() => setDialog(null)}
        sessions={sessions}
        solves={solves}
        puzzle={puzzle}
        activeSession={activeSession}
        onOpenSession={openSession}
        onNewSession={store.startSession}
        onDeleteSession={requestDeleteSession}
        onRenameSession={store.renameSession}
      />

      <ExportDialog
        open={dialog === "export"}
        onClose={() => setDialog(null)}
        text={exportText}
        solveCount={solves.length}
        sessionCount={sessions.length}
        onBackup={backup}
      />

      <HelpDialog open={dialog === "help"} onClose={() => setDialog(null)} />

      <ConfirmDialog
        open={confirmation !== null}
        title={confirmation?.title ?? ""}
        description={confirmation?.description ?? ""}
        confirmLabel={confirmation?.confirmLabel ?? "Confirm"}
        onConfirm={() => {
          const action = confirmation?.action;
          setConfirmation(null);
          action?.();
        }}
        onClose={() => setConfirmation(null)}
      />
    </div>
  );
}
