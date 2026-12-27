import { Video, VideoOff } from "lucide-react";
import { cn } from "../../lib/cn";
import type { CameraState } from "../../vision/useCamera";

/** The camera's button in the header. Its icon lights up while the camera is on. */
export function CameraSwitch({
  on,
  state,
  onToggle,
}: {
  on: boolean;
  state: CameraState;
  onToggle: () => void;
}) {
  const problem = on && state !== "ready" && state !== "starting";
  const Icon = on && !problem ? Video : VideoOff;
  const label = on ? "Turn camera off" : "Turn camera on";
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      title={label}
      onClick={onToggle}
      className="flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.12] bg-white/[0.04] px-2.5 text-[13px] font-medium text-chalk transition-colors hover:bg-white/[0.1] sm:mr-2 pointer-coarse:h-10"
    >
      <Icon
        className={cn("size-4", problem ? "text-warn" : on ? "text-accent" : "text-faint")}
        aria-hidden="true"
      />
      <span className="max-sm:hidden">Camera</span>
    </button>
  );
}
