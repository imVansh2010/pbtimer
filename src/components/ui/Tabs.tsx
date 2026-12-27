import { useRef, type KeyboardEvent } from "react";
import { cn } from "../../lib/cn";

interface TabsProps<T extends string> {
  /** Prefix for the tab and panel ids; the panel must be `${id}-panel-${tab}`. */
  id: string;
  label: string;
  tabs: ReadonlyArray<{ id: T; label: string }>;
  value: T;
  onChange: (tab: T) => void;
  /** Layout of the strip itself. */
  className?: string;
  /** Layout of each tab. */
  tabClassName?: string;
}

/** The tab strip every dialog shares: arrow keys, Home and End move between tabs. */
export function Tabs<T extends string>({
  id,
  label,
  tabs,
  value,
  onChange,
  className,
  tabClassName,
}: TabsProps<T>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const targets: Record<string, number> = {
      ArrowRight: (index + 1) % tabs.length,
      ArrowLeft: (index - 1 + tabs.length) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    };
    const target = targets[event.key];
    if (target === undefined) return;
    event.preventDefault();
    onChange(tabs[target]!.id);
    refs.current[target]?.focus();
  }

  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn("flex gap-4 border-b border-white/[0.13]", className)}
    >
      {tabs.map((tab, index) => {
        const selected = tab.id === value;
        return (
          <button
            key={tab.id}
            ref={(element) => {
              refs.current[index] = element;
            }}
            type="button"
            role="tab"
            id={`${id}-tab-${tab.id}`}
            aria-selected={selected}
            // Only the open panel is in the document.
            aria-controls={selected ? `${id}-panel-${tab.id}` : undefined}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab.id)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={cn(
              "-mb-px cursor-pointer border-b py-2 font-medium transition-colors pointer-coarse:py-2.5",
              selected
                ? "border-accent text-chalk"
                : "border-transparent text-faint hover:text-chalk-dim",
              tabClassName,
            )}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
