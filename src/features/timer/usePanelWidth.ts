import { useEffect, useState } from "react";
import { readStore, STORAGE_KEYS, writeStore } from "../../lib/storage";
import { readCoarsePointer } from "./useCoarsePointer";

export const PANEL_MIN = 300;
export const PANEL_MAX = 620;
export const DEFAULT_PANEL = 420;

/** Keeps the panel usable while leaving the timer at least 460px on desktop. */
export function clampPanel(value: number): number {
  const viewportMax =
    typeof window === "undefined" ? PANEL_MAX : Math.min(PANEL_MAX, window.innerWidth - 460);
  const max = Math.max(PANEL_MIN, viewportMax);
  return Math.round(Math.min(max, Math.max(PANEL_MIN, value)));
}

/** The side panel's remembered width, kept inside the window as it resizes. */
export function usePanelWidth() {
  const [width, setWidth] = useState<number>(() => {
    // A tablet has no pointer to aim with, so the panel starts as narrow as it
    // goes and the timer takes the rest of the screen; dragging widens it.
    const fallback = readCoarsePointer() ? PANEL_MIN : DEFAULT_PANEL;
    const stored = readStore<unknown>(STORAGE_KEYS.panel, fallback);
    return clampPanel(typeof stored === "number" && Number.isFinite(stored) ? stored : fallback);
  });

  useEffect(() => {
    const id = window.setTimeout(() => writeStore(STORAGE_KEYS.panel, width), 250);
    return () => window.clearTimeout(id);
  }, [width]);

  useEffect(() => {
    function onResize() {
      setWidth((current) => clampPanel(current));
    }
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  return [width, setWidth] as const;
}
