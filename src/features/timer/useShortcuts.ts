import { useEffect } from "react";
import type { Penalty, Solve } from "../../lib/types";

interface ShortcutOptions {
  /** False while a dialog is open. */
  enabled: boolean;
  /** An attempt is in progress. */
  focusing: boolean;
  lastSolve: Solve | null;
  nextScramble: () => void;
  applyPenalty: (id: string, penalty: Penalty) => void;
  deleteSolve: (id: string) => void;
  cancelInspection: () => void;
}

/** The keys that act on the scramble and the last solve. The timer owns space. */
export function useShortcuts({
  enabled,
  focusing,
  lastSolve,
  nextScramble,
  applyPenalty,
  deleteSolve,
  cancelInspection,
}: ShortcutOptions) {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!enabled) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      const target = event.target;
      if (target instanceof HTMLElement) {
        const tag = target.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        if (target.isContentEditable) return;
        // An open menu owns its keys: N, 2, D and Delete must not act behind it.
        if (target.closest('[role="dialog"], [role="listbox"]')) return;
      }

      if (event.key === "Escape") {
        cancelInspection();
        return;
      }

      // Changing the scramble or the last solve mid-attempt would attach the
      // wrong scramble to the result, so these wait for the timer to stop.
      // This covers inspection too: the scramble is already on the clock, and
      // the header is hidden, so a shortcut must not swap it unseen.
      if (focusing) return;

      const key = event.key.toLowerCase();

      if (key === "n") {
        event.preventDefault();
        nextScramble();
        return;
      }

      // A held key must not eat its way through the session.
      if (!lastSolve || event.repeat) return;

      if (event.key === "2") {
        applyPenalty(lastSolve.id, lastSolve.penalty === "plus2" ? "ok" : "plus2");
      } else if (key === "d") {
        applyPenalty(lastSolve.id, lastSolve.penalty === "dnf" ? "ok" : "dnf");
      } else if (event.key === "Delete") {
        deleteSolve(lastSolve.id);
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled, lastSolve, focusing, nextScramble, applyPenalty, deleteSolve, cancelInspection]);
}
