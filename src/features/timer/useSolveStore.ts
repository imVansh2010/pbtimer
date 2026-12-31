import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PbEvent } from "../../components/PbNotice";
import { uid } from "../../lib/cn";
import { findPersonalBest } from "../../lib/personalBest";
import {
  adoptOrphans,
  cleanSessionName,
  createSession,
  importGroups,
  readActiveSessions,
  readSessions,
  resolveActiveSession,
  solvesOfSession,
  type ImportGroup,
} from "../../lib/sessions";
import { isSolve, withCheckedAnalysis } from "../../lib/solve";
import { computeStats, effectiveMs } from "../../lib/stats";
import { readStore, STORAGE_KEYS, writeStore } from "../../lib/storage";
import type { Analysis, Penalty, PuzzleId, Session, Solve } from "../../lib/types";

const MAX_SOLVES = 5000;
/** How long the undo button for a deleted solve stays in the panel. */
const UNDO_MS = 5000;

function readSolves(): Solve[] {
  const stored = readStore<unknown>(STORAGE_KEYS.solves, []);
  return Array.isArray(stored) ? stored.filter(isSolve).map(withCheckedAnalysis) : [];
}

interface SolveStoreOptions {
  puzzle: PuzzleId;
  setPuzzle: (puzzle: PuzzleId) => void;
  /** Clears a finished time off the timer when its view is left. */
  resetDisplay: () => void;
}

/** Every solve and session, what is on screen, and the ways to change them. */
export function useSolveStore({ puzzle, setPuzzle, resetDisplay }: SolveStoreOptions) {
  const [solves, setSolves] = useState<Solve[]>(readSolves);
  const [sessions, setSessions] = useState<Session[]>(readSessions);
  const [activeByPuzzle, setActiveByPuzzle] = useState<Record<string, string>>(readActiveSessions);

  const [pb, setPb] = useState<PbEvent | null>(null);
  const pbSeq = useRef(0);

  /** The solve the timer just produced, so its penalty can be shown and edited. */
  const [settledId, setSettledId] = useState<string | null>(null);

  /** Solves deleted moments ago, kept so the panel can offer an undo. */
  const [undoBuffer, setUndoBuffer] = useState<{
    solves: Solve[];
    settledId: string | null;
  } | null>(null);
  const undoTimer = useRef<number | null>(null);
  /** True while the digits on the timer belong to a solve that was deleted. */
  const [deletedSettled, setDeletedSettled] = useState(false);

  useEffect(() => {
    writeStore(STORAGE_KEYS.solves, solves);
  }, [solves]);

  useEffect(() => {
    writeStore(STORAGE_KEYS.sessions, sessions);
  }, [sessions]);

  useEffect(() => {
    writeStore(STORAGE_KEYS.activeSessions, activeByPuzzle);
  }, [activeByPuzzle]);

  // Each tab saves its whole list, so without this a second tab would overwrite
  // the solves done in the first. Solves and sessions arrive as separate events;
  // waiting for both keeps one from being read without the other.
  useEffect(() => {
    let timer: number | undefined;
    function onStorage(event: StorageEvent) {
      if (event.key !== STORAGE_KEYS.solves && event.key !== STORAGE_KEYS.sessions) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        setSolves(readSolves());
        setSessions(readSessions());
      }, 50);
    }
    window.addEventListener("storage", onStorage);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  // Solves written before sessions existed get a session of their own instead
  // of vanishing from a panel that only shows the open session.
  useEffect(() => {
    const adopted = adoptOrphans(solves, sessions);
    if (!adopted) return;
    setSolves(adopted.solves);
    setSessions(adopted.sessions);
  }, [solves, sessions]);

  useEffect(() => {
    return () => {
      if (undoTimer.current !== null) window.clearTimeout(undoTimer.current);
    };
  }, []);

  const activeSession = useMemo(
    () => resolveActiveSession(sessions, activeByPuzzle, puzzle),
    [sessions, activeByPuzzle, puzzle],
  );
  const sessionSolves = useMemo(
    () => solvesOfSession(solves, activeSession?.id),
    [solves, activeSession],
  );
  const eventSolves = useMemo(
    () => solves.filter((solve) => solve.puzzle === puzzle),
    [solves, puzzle],
  );
  const stats = useMemo(() => computeStats(sessionSolves), [sessionSolves]);
  const allTime = useMemo(() => computeStats(eventSolves), [eventSolves]);

  // Reading the solve off the list keeps the timer in step with edits, and stops
  // it showing a stale penalty if that solve is deleted.
  const settledSolve = useMemo(
    () => solves.find((solve) => solve.id === settledId) ?? null,
    [solves, settledId],
  );

  const record = useCallback(
    ({ ms, penalty }: { ms: number; penalty: Penalty }, scramble: string) => {
      // The first solve of an event opens its session, so a solve is never
      // recorded outside one and always shows up in the panel.
      const session = activeSession ?? createSession(puzzle, sessions);
      if (!activeSession) {
        setSessions((previous) => [...previous, session]);
        setActiveByPuzzle((previous) => ({ ...previous, [puzzle]: session.id }));
      }

      const solve: Solve = {
        id: uid(),
        ms,
        penalty,
        scramble,
        puzzle,
        date: Date.now(),
        sessionId: session.id,
      };

      setSolves((previous) => [solve, ...previous].slice(0, MAX_SOLVES));
      setSettledId(solve.id);
      setDeletedSettled(false);

      const effective = effectiveMs(solve);
      const best = findPersonalBest(
        solve,
        effective,
        { solves: eventSolves, stats: allTime },
        { solves: sessionSolves, stats },
      );
      if (best) {
        pbSeq.current += 1;
        setPb({ id: pbSeq.current, ms: effective, kind: best.kind, scope: best.scope });
      }
      return solve.id;
    },
    [activeSession, allTime, eventSolves, puzzle, sessionSolves, sessions, stats],
  );

  /** The solve on the timer and any pending undo belong to a view being left. */
  const leaveView = useCallback(() => {
    setSettledId(null);
    setDeletedSettled(false);
    setUndoBuffer(null);
    resetDisplay();
  }, [resetDisplay]);

  /** The next attempt takes the digits back, so the deleted mark goes with it. */
  const clearDeletedMark = useCallback(() => setDeletedSettled(false), []);

  const applyPenalty = useCallback((id: string, penalty: Penalty) => {
    setSolves((previous) =>
      previous.map((solve) => (solve.id === id ? { ...solve, penalty } : solve)),
    );
  }, []);

  const setAnalysis = useCallback((id: string, analysis: Analysis | undefined) => {
    setSolves((previous) =>
      previous.map((solve) => {
        if (solve.id !== id) return solve;
        const next = { ...solve };
        if (analysis) next.analysis = analysis;
        else delete next.analysis;
        return next;
      }),
    );
  }, []);

  /** Splits found by the camera. Anything marked by hand in the meantime wins. */
  const addDetected = useCallback((id: string, analysis: Analysis) => {
    setSolves((previous) =>
      previous.map((solve) =>
        solve.id === id && !solve.analysis ? { ...solve, analysis } : solve,
      ),
    );
  }, []);

  const deleteSolves = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const targets = new Set(ids);
      const removed = solves.filter((solve) => targets.has(solve.id));
      const removedSettled = settledId !== null && targets.has(settledId) ? settledId : null;

      setSolves((previous) => previous.filter((solve) => !targets.has(solve.id)));
      if (removedSettled) {
        setSettledId(null);
        setDeletedSettled(true);
      }

      // A delete is easy to misclick, so it stays reversible for a few seconds.
      if (removed.length > 0) {
        // Deletes in quick succession share one undo, so none of them is lost.
        setUndoBuffer((previous) => ({
          solves: [...(previous?.solves ?? []), ...removed],
          settledId: removedSettled ?? previous?.settledId ?? null,
        }));
        if (undoTimer.current !== null) window.clearTimeout(undoTimer.current);
        undoTimer.current = window.setTimeout(() => {
          undoTimer.current = null;
          setUndoBuffer(null);
        }, UNDO_MS);
      }
    },
    [solves, settledId],
  );

  const deleteSolve = useCallback((id: string) => deleteSolves([id]), [deleteSolves]);

  const undoDelete = useCallback(() => {
    if (!undoBuffer) return;
    if (undoTimer.current !== null) {
      window.clearTimeout(undoTimer.current);
      undoTimer.current = null;
    }
    const restored = undoBuffer.solves;
    setSolves((previous) =>
      [...previous, ...restored].sort((a, b) => b.date - a.date).slice(0, MAX_SOLVES),
    );
    // Only while its time is still on screen; a newer solve keeps the timer.
    if (undoBuffer.settledId && deletedSettled) {
      setSettledId(undoBuffer.settledId);
      setDeletedSettled(false);
    }
    setUndoBuffer(null);
  }, [undoBuffer, deletedSettled]);

  /** Finishes the open session and opens a fresh one for the same event. */
  const startSession = useCallback(() => {
    const session = createSession(puzzle, sessions);
    setSessions((previous) => [...previous, session]);
    setActiveByPuzzle((previous) => ({ ...previous, [puzzle]: session.id }));
    leaveView();
  }, [puzzle, sessions, leaveView]);

  const openSession = useCallback(
    (session: Session) => {
      setPuzzle(session.puzzle);
      setActiveByPuzzle((previous) => ({ ...previous, [session.puzzle]: session.id }));
      leaveView();
    },
    [setPuzzle, leaveView],
  );

  const renameSession = useCallback((session: Session, name: string) => {
    const cleaned = cleanSessionName(name, session.name);
    setSessions((previous) =>
      previous.map((entry) => (entry.id === session.id ? { ...entry, name: cleaned } : entry)),
    );
  }, []);

  const deleteSession = useCallback(
    (session: Session) => {
      const removedSettled =
        settledId !== null &&
        solves.some((solve) => solve.id === settledId && solve.sessionId === session.id);
      setSolves((previous) => previous.filter((solve) => solve.sessionId !== session.id));
      setSessions((previous) => previous.filter((entry) => entry.id !== session.id));
      setUndoBuffer(null);
      if (removedSettled) {
        setSettledId(null);
        setDeletedSettled(true);
      }
    },
    [solves, settledId],
  );

  const resetAll = useCallback(() => {
    setSolves([]);
    setSessions([]);
    setActiveByPuzzle({});
    leaveView();
  }, [leaveView]);

  const importSolveGroups = useCallback(
    (groups: ImportGroup[]) => {
      const result = importGroups({ sessions, solves }, groups, MAX_SOLVES);
      if (result.added > 0) {
        setSessions(result.sessions);
        setSolves(result.solves);
        leaveView();
        // Show what arrived: open the first imported session of its event.
        const first = result.created[0];
        if (first) {
          setPuzzle(first.puzzle);
          setActiveByPuzzle((previous) => ({ ...previous, [first.puzzle]: first.id }));
        }
      }
      return {
        sessions: result.created.length,
        added: result.added,
        duplicates: result.duplicates,
      };
    },
    [sessions, solves, leaveView, setPuzzle],
  );

  return {
    solves,
    sessions,
    activeSession,
    sessionSolves,
    stats,
    pb,
    settledSolve,
    deletedSettled,
    undoCount: undoBuffer?.solves.length ?? 0,
    record,
    leaveView,
    clearDeletedMark,
    applyPenalty,
    setAnalysis,
    addDetected,
    deleteSolve,
    deleteSolves,
    undoDelete,
    startSession,
    openSession,
    renameSession,
    deleteSession,
    resetAll,
    importSolveGroups,
  };
}
