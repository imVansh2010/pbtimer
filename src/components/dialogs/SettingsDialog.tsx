import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Check, Download, FileJson, RotateCcw, Upload } from "lucide-react";
import { Modal } from "../ui/Modal";
import { Tabs } from "../ui/Tabs";
import { Toggle } from "../ui/Toggle";
import { ShortcutList } from "../ShortcutList";
import { Segmented } from "../ui/Segmented";
import { Button } from "../ui/Button";
import { cn } from "../../lib/cn";
import { ACCENTS, accentById } from "../../lib/accents";
import { HOLD_OPTIONS } from "../../lib/settings";
import { parseImportFile } from "../../lib/import";
import type { ImportGroup } from "../../lib/sessions";
import type { Settings } from "../../lib/types";

interface SettingsDialogProps {
  open: boolean;
  settings: Settings;
  /** False on touch screens, where there is no keyboard to type a time on. */
  typeInAvailable: boolean;
  onChange: (patch: Partial<Settings>) => void;
  onClose: () => void;
  onExport: () => void;
  onBackup: () => void;
  onImport: (groups: ImportGroup[]) => { sessions: number; added: number; duplicates: number };
  onReset: () => void;
}

const TABS = [
  { id: "appearance", label: "Look" },
  { id: "timer", label: "Timer" },
  { id: "data", label: "Data" },
  { id: "keys", label: "Keys" },
] as const;

type TabId = (typeof TABS)[number]["id"];

export function SettingsDialog({
  open,
  settings,
  typeInAvailable,
  onChange,
  onClose,
  onExport,
  onBackup,
  onImport,
  onReset,
}: SettingsDialogProps) {
  const [tab, setTab] = useState<TabId>("appearance");
  const [importResult, setImportResult] = useState<{ tone: "good" | "bad"; text: string } | null>(
    null,
  );
  const fileRef = useRef<HTMLInputElement>(null);

  // A result from last time would be stale the next time the dialog opens.
  useEffect(() => {
    if (!open) setImportResult(null);
  }, [open]);

  async function readImportFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      setImportResult({ tone: "bad", text: "That file is too big. The limit is 8 MB." });
      return;
    }
    try {
      const parsed = parseImportFile(await file.text());
      if (parsed.groups.length === 0) {
        const text = parsed.rejected
          ? "Nothing to import. That file has no valid 2×2, 3×3 or 4×4 solves."
          : "No solves found in that file.";
        setImportResult({ tone: "bad", text });
        return;
      }
      const { sessions, added, duplicates } = onImport(parsed.groups);
      const parts =
        added === 0
          ? ["You already have every solve in that file"]
          : [
              `${added} solve${added === 1 ? "" : "s"} imported into ${sessions} new session${
                sessions === 1 ? "" : "s"
              }`,
              ...(duplicates > 0 ? [`${duplicates} you already had`] : []),
            ];
      if (parsed.rejected > 0) parts.push(`${parsed.rejected} skipped`);
      setImportResult({ tone: "good", text: `${parts.join(" · ")}.` });
    } catch (error) {
      setImportResult({
        tone: "bad",
        text: error instanceof Error ? error.message : "That file could not be read.",
      });
    }
  }
  const accent = accentById(settings.accent);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Settings"
      description="Change how the timer works and manage your solves."
      size="md"
      titleSize="lg"
    >
      <Tabs
        id="settings"
        label="Settings sections"
        tabs={TABS}
        value={tab}
        onChange={setTab}
        className="mb-4 rounded-xl border border-white/[0.06] bg-ink-950/60 p-1"
        tabClassName="flex-1 px-2 text-[13px] sm:py-1.5 sm:text-[14.5px]"
      />

      <div
        role="tabpanel"
        id={`settings-panel-${tab}`}
        aria-labelledby={`settings-tab-${tab}`}
        className="min-h-[242px] sm:min-h-[400px]"
      >
        {tab === "appearance" ? (
          <section>
            <div className="mb-2 flex items-baseline justify-between gap-3">
              <h3 className="text-[11px] font-medium uppercase tracking-[0.15em] text-faint">
                Accent colour
              </h3>
              <span className="text-[12px] text-faint">{accent.label}</span>
            </div>
            <p className="mb-6 text-[13px] leading-[1.5] text-faint sm:text-[14.5px]">
              Used for buttons, highlights and charts.
            </p>
            <div role="radiogroup" aria-label="Accent colour" className="flex flex-wrap gap-4">
              {ACCENTS.map((option) => {
                const selected = option.id === accent.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    aria-label={option.label}
                    title={option.label}
                    onClick={() => onChange({ accent: option.id })}
                    style={{ backgroundColor: option.base }}
                    className={cn(
                      "inline-flex size-9 cursor-pointer items-center justify-center rounded-full border-2 transition-transform duration-150 hover:scale-105 pointer-coarse:size-11",
                      selected
                        ? "border-white/85 shadow-[0_0_0_3px_rgba(255,255,255,0.1)]"
                        : "border-white/15 hover:border-white/40",
                    )}
                  >
                    {selected ? (
                      <Check
                        className="size-3.5 text-ink-950"
                        strokeWidth={3.5}
                        aria-hidden="true"
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>
          </section>
        ) : null}

        {tab === "timer" ? (
          <section className="divide-y divide-white/[0.05]">
            {typeInAvailable ? (
              <Toggle
                label="Type your time in"
                description="For when you time with something else. Type 12.34 or 1:02.34 and press Enter. Without a dot, the number is read as milliseconds."
                checked={settings.typeInTime}
                onChange={(typeInTime) => onChange({ typeInTime })}
              />
            ) : null}
            <Toggle
              label="Camera review"
              description="Records your 3×3 solves so you can mark each phase and see where the time went. Only the last video is kept, on this device. Put the cube in frame with yellow on top."
              checked={settings.camera}
              onChange={(camera) => onChange({ camera })}
            />
            <Toggle
              label="WCA inspection"
              description="Get 15 seconds to look at the cube before each solve. Going over is a +2, and 17 seconds is a DNF."
              checked={settings.inspection}
              onChange={(inspection) => onChange({ inspection })}
            />
            <Toggle
              label="Hide the time while solving"
              description="You'll see your time when you stop."
              checked={settings.hideRunningTime}
              onChange={(hideRunningTime) => onChange({ hideRunningTime })}
            />
            <div className="flex flex-wrap items-center justify-between gap-4 py-3.5">
              <div className="min-w-0">
                <div className="text-[14px] font-medium text-chalk sm:text-[15.5px]">
                  Hold to arm
                </div>
                <p className="mt-1 text-[12.5px] leading-[1.5] text-faint sm:text-[14px]">
                  How long you hold before the timer turns green.
                </p>
              </div>
              <Segmented
                label="Hold duration"
                value={String(settings.holdMs)}
                onChange={(value) => onChange({ holdMs: Number(value) })}
                options={HOLD_OPTIONS.map((ms) => ({ value: String(ms), label: `${ms / 1000}s` }))}
              />
            </div>
          </section>
        ) : null}

        {tab === "data" ? (
          <section>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="default" size="md" onClick={onExport}>
                <Download className="size-3.5" aria-hidden="true" />
                Export log
              </Button>
              <Button variant="outline" size="md" onClick={onBackup}>
                <FileJson className="size-3.5" aria-hidden="true" />
                Back up
              </Button>
              <Button variant="outline" size="md" onClick={() => fileRef.current?.click()}>
                <Upload className="size-3.5" aria-hidden="true" />
                Import
              </Button>
              <Button variant="danger" size="md" onClick={onReset}>
                <RotateCcw className="size-3.5" aria-hidden="true" />
                Reset
              </Button>
            </div>

            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json,.txt,text/plain"
              className="hidden"
              onChange={readImportFile}
            />

            {importResult ? (
              <p
                role="status"
                className={cn(
                  "mt-2.5 rounded-lg border px-2.5 py-2 text-[11.5px] leading-4",
                  importResult.tone === "good"
                    ? "border-good/25 bg-good/10 text-good"
                    : "border-bad/25 bg-bad/10 text-bad",
                )}
              >
                {importResult.text}
              </p>
            ) : null}

            <p className="mt-4 text-[13px] leading-[1.6] sm:text-[14.5px] text-faint">
              <strong className="font-medium text-chalk-dim">Export log</strong> makes a text file
              you can read. <strong className="font-medium text-chalk-dim">Back up</strong> saves
              everything as a .json file. You can import either one, and the solves go into new
              sessions.
            </p>
            <p className="mt-2.5 text-[13px] leading-[1.6] sm:text-[14.5px] text-faint">
              Your solves are only saved in this browser. If you clear its site data they're gone,
              so back up now and then.
            </p>
          </section>
        ) : null}

        {tab === "keys" ? <ShortcutList /> : null}
      </div>
    </Modal>
  );
}
