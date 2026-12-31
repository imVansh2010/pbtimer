import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Info } from "lucide-react";
import { cn } from "../../lib/cn";

/** Long enough that passing over the button doesn't open it. */
const OPEN_MS = 120;

/** Explains the camera next to its button, for as long as the mouse is there. Touch and keys toggle it. */
export function CameraInfo({ hidden, children }: { hidden: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  const id = useId();

  const show = (next: boolean) => {
    window.clearTimeout(timer.current);
    setOpen(next);
  };

  // An attempt hides the header, and the box shouldn't be back when it ends.
  useEffect(() => {
    if (!hidden) return;
    window.clearTimeout(timer.current);
    setOpen(false);
  }, [hidden]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: Event) {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div
      ref={container}
      // Touch sends these too, right before the click that would undo them.
      onPointerEnter={(event) => {
        if (event.pointerType !== "mouse") return;
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setOpen(true), OPEN_MS);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse") show(false);
      }}
      className="relative flex items-center sm:mr-2"
    >
      {children}
      <button
        type="button"
        aria-label="How the camera works"
        aria-expanded={open}
        aria-controls={id}
        onClick={(event) => {
          // A mouse is already hovering, so its click only skips the wait.
          const { pointerType } = event.nativeEvent as unknown as { pointerType?: string };
          show(pointerType === "mouse" || !open);
        }}
        className="grid size-8 cursor-pointer place-items-center rounded-lg text-faint transition-colors hover:text-chalk pointer-coarse:h-11 pointer-coarse:w-9"
      >
        <Info className="size-3.5" aria-hidden="true" />
      </button>
      {/* The space above the box is part of it, so the mouse can cross without closing it. */}
      <div
        id={id}
        hidden={!open}
        className={cn(
          "z-40 max-sm:fixed max-sm:inset-x-3 max-sm:top-14",
          "sm:absolute sm:top-full sm:right-0 sm:w-80 sm:pt-2",
        )}
      >
        <div className="panel animate-fade-in space-y-2.5 rounded-xl border border-white/[0.13] bg-ink-850 p-4 text-[13px] leading-5 text-chalk-dim">
          <h2 className="text-[14px] font-medium text-chalk">How the camera works</h2>
          <p>
            The camera watches your cube while you solve and figures out the turns you made. That's
            how pbtimer knows when you finished your cross, F2L, OLL and PLL, and where you stopped
            to think.
          </p>
          <p>
            It all runs on your computer. Your videos and solves don't get sent to me or anyone
            else.
          </p>
          <p>
            It won't eat up your storage either. Only your last video is kept, and it's gone once
            you film another solve or close the page. Your times are saved so you can compare
            solves, but they take up almost nothing. The first time you turn the camera on, it
            downloads about 12 MB.
          </p>
        </div>
      </div>
    </div>
  );
}
