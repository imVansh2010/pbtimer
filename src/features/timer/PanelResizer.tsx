import { useCallback, useEffect, useRef, type CSSProperties, type PointerEvent } from "react";
import { clampPanel, DEFAULT_PANEL, PANEL_MAX, PANEL_MIN } from "./usePanelWidth";

interface PanelResizerProps {
  width: number;
  onResize: (width: number) => void;
}

/**
 * Sits on the seam rather than inside the panel: a finger needs a wide target,
 * but every pixel of the strip over the panel is a pixel of a solve row that
 * cannot be tapped.
 */
export function PanelResizer({ width, onResize }: PanelResizerProps) {
  const resizeFrom = useRef<{ x: number; width: number } | null>(null);

  // An attempt can start mid-drag and remove the handle before the pointer lifts.
  useEffect(() => () => document.body.classList.remove("resizing-panel"), []);

  const start = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      resizeFrom.current = { x: event.clientX, width };
      event.currentTarget.setPointerCapture(event.pointerId);
      document.body.classList.add("resizing-panel");
    },
    [width],
  );

  const move = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      const from = resizeFrom.current;
      if (!from) return;
      onResize(clampPanel(from.width + (from.x - event.clientX)));
    },
    [onResize],
  );

  const end = useCallback((event: PointerEvent<HTMLDivElement>) => {
    if (!resizeFrom.current) return;
    resizeFrom.current = null;
    document.body.classList.remove("resizing-panel");
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }, []);

  return (
    <div
      role="separator"
      aria-label="Resize side panel"
      aria-orientation="vertical"
      aria-valuenow={width}
      aria-valuemin={PANEL_MIN}
      aria-valuemax={PANEL_MAX}
      tabIndex={0}
      title="Drag to resize · double-click to reset"
      style={{ right: "var(--panel-width)" } as CSSProperties}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onDoubleClick={() => onResize(DEFAULT_PANEL)}
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          onResize(clampPanel(width + 16));
        } else if (event.key === "ArrowRight") {
          event.preventDefault();
          onResize(clampPanel(width - 16));
        }
      }}
      className="absolute top-0 bottom-0 z-30 hidden w-2 translate-x-1/2 cursor-col-resize touch-none transition-colors hover:bg-accent/25 focus-visible:bg-accent/25 pointer-coarse:w-6 lg:block"
    >
      {/* Drawn, because a handle nobody can see is a handle nobody uses. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-1/2 h-12 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/15 pointer-coarse:bg-white/30"
      />
    </div>
  );
}
