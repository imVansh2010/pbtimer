import { memo, useEffect, useState } from "react";
import { Check, Copy, RefreshCw } from "lucide-react";
import { IconButton } from "./ui/Button";
import { copyText } from "../lib/export";
import { cn } from "../lib/cn";

interface ScrambleBarProps {
  scramble: string;
  loading: boolean;
  puzzleLabel: string;
  onNext: () => void;
  className?: string;
}

export const ScrambleBar = memo(function ScrambleBar({
  scramble,
  loading,
  puzzleLabel,
  onNext,
  className,
}: ScrambleBarProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function handleCopy() {
    if (!scramble) return;
    const ok = await copyText(scramble);
    if (ok) setCopied(true);
  }

  // A 4×4 scramble is about twice as long as a 3×3's, so it steps down in type
  // size instead of wrapping into a tall stack that shoves the timer down.
  const long = scramble.length > 90;

  // The box takes the width of the timer column, up to 64rem. A 3×3 scramble is
  // about 737px of type at this size, so the old 3xl (768px box, 726px of room)
  // wrapped the longest ones by a hair while the column sat half empty beside
  // it. The cap only exists to stop the box sprawling on a wide monitor.
  const width = "max-w-[64rem]";

  const type = long
    ? "text-[18.5px] leading-[1.45] sm:text-[23px] sm:leading-[1.5]"
    : "text-[21px] leading-[1.5] sm:text-[26.5px] sm:leading-[1.55]";

  return (
    <section className={cn("px-3 pt-3 sm:px-6 sm:pt-5", className)}>
      <div className={cn("mx-auto w-full", width)}>
        <div className="mb-1.5 flex items-center justify-between pl-0.5">
          <span className="text-[9px] font-medium uppercase tracking-[0.15em] text-faint">
            Scramble · {puzzleLabel}
          </span>
          <div className="flex items-center gap-0.5">
            <IconButton
              label={copied ? "Scramble copied" : "Copy scramble"}
              size="icon-xs"
              onClick={handleCopy}
              disabled={loading || !scramble}
            >
              {copied ? <Check className="size-3.5 text-good" /> : <Copy className="size-3.5" />}
            </IconButton>
            <IconButton label="New scramble (N)" size="icon-xs" onClick={onNext}>
              <RefreshCw className="size-3.5" />
            </IconButton>
          </div>
        </div>

        <div
          className={cn(
            "panel flex min-h-[60px] items-center justify-center rounded-xl border border-white/[0.055] bg-ink-900/55 px-3 py-3",
            "sm:min-h-[74px] sm:px-5 sm:py-3.5",
          )}
        >
          {loading || !scramble ? (
            <div className="flex w-full flex-col items-center gap-2" aria-hidden="true">
              <span className="h-2.5 w-[76%] animate-pulse rounded-full bg-white/[0.06]" />
              <span className="h-2.5 w-[48%] animate-pulse rounded-full bg-white/[0.04]" />
            </div>
          ) : (
            <p
              className={cn(
                "text-center tracking-[0.02em] text-chalk",
                long ? "text-pretty" : "text-balance",
                type,
              )}
            >
              {scramble}
            </p>
          )}
        </div>
      </div>
    </section>
  );
});
