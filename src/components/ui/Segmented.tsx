import { cn } from "../../lib/cn";

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

interface SegmentedProps<T extends string> {
  value: T;
  options: ReadonlyArray<SegmentedOption<T>>;
  onChange: (value: T) => void;
  disabled?: boolean;
  label: string;
  className?: string;
}

const selectedClass = "bg-white/[0.1] text-chalk";

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  disabled = false,
  label,
  className,
}: SegmentedProps<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn("inline-flex items-center gap-0.5", disabled && "opacity-45", className)}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={cn(
              "relative cursor-pointer rounded-md font-medium transition-colors duration-150",
              "disabled:cursor-not-allowed",
              "h-7 px-3 text-[12.5px] pointer-coarse:h-10 pointer-coarse:px-4",
              selected ? selectedClass : "text-faint hover:text-chalk-dim hover:bg-white/[0.04]",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
