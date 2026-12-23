const SHORTCUTS = [
  { key: "space", action: "Hold, then release to start" },
  { key: "any", action: "Stop a running solve" },
  { key: "N", action: "New scramble" },
  { key: "2", action: "Add or remove +2 on the last solve" },
  { key: "D", action: "Add or remove DNF on the last solve" },
  { key: "del", action: "Delete the last solve" },
  { key: "esc", action: "Cancel inspection or close a dialog" },
];

/** The keyboard shortcuts, as shown in both Settings and Help. */
export function ShortcutList() {
  return (
    <section>
      <ul className="space-y-3 sm:space-y-3.5">
        {SHORTCUTS.map(({ key, action }) => (
          <li key={key} className="flex items-center gap-3">
            <span className="flex w-[88px] shrink-0 items-center sm:w-[92px]">
              <kbd className="kbd">{key}</kbd>
            </span>
            <span className="text-[13px] leading-[1.5] sm:text-[14.5px] text-muted">{action}</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-[12.5px] leading-[1.5] text-faint sm:text-[14px]">
        Shortcuts are off while you're typing in a text field.
      </p>
    </section>
  );
}
