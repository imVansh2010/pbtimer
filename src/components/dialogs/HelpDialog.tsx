import { useState, type ReactNode } from "react";
import {
  Timer,
  Eye,
  ListOrdered,
  Layers,
  ChartNoAxesColumn,
  SlidersHorizontal,
  Download,
  FolderSync,
  Video,
} from "lucide-react";
import { Modal } from "../ui/Modal";
import { Tabs } from "../ui/Tabs";
import { ShortcutList } from "../ShortcutList";

interface HelpDialogProps {
  open: boolean;
  onClose: () => void;
}

interface SectionProps {
  icon: ReactNode;
  title: string;
  children: ReactNode;
}

function Section({ icon, title, children }: SectionProps) {
  return (
    <section className="flex gap-2.5 sm:gap-3">
      <span className="mt-0.5 flex h-6 w-5 shrink-0 items-center justify-center text-faint">
        {icon}
      </span>
      <div className="min-w-0">
        <h3 className="text-[14.5px] font-semibold tracking-[-0.01em] text-chalk sm:text-[15.5px]">
          {title}
        </h3>
        <div className="mt-1 space-y-1.5 text-[13.5px] leading-[1.65] text-muted sm:text-[14.5px]">
          {children}
        </div>
      </div>
    </section>
  );
}

const TABS = [
  { id: "basics", label: "Basics" },
  { id: "solving", label: "Solving" },
  { id: "sessions", label: "Sessions" },
  { id: "stats", label: "Stats" },
  { id: "camera", label: "Camera" },
  { id: "data", label: "Data" },
  { id: "keys", label: "Keys" },
] as const;

type TabId = (typeof TABS)[number]["id"];

export function HelpDialog({ open, onClose }: HelpDialogProps) {
  const [tab, setTab] = useState<TabId>("basics");
  return (
    <Modal open={open} onClose={onClose} title="How pbtimer works" size="lg">
      {/* A scroll container clips at its padding edge, and the focus ring is
          drawn outside the tab, so the strip keeps 6px of padding on every side.
          The negative margins put the row back where it was. */}
      <div className="-mx-1.5 -mt-1.5 mb-3.5 overflow-x-auto p-1.5 sm:mb-5">
        <Tabs
          id="help"
          label="Help sections"
          tabs={TABS}
          value={tab}
          onChange={setTab}
          className="w-max min-w-full"
          tabClassName="shrink-0 px-0.5 text-[13.5px] sm:text-[14.5px]"
        />
      </div>

      <div
        key={tab}
        role="tabpanel"
        id={`help-panel-${tab}`}
        aria-labelledby={`help-tab-${tab}`}
        className="animate-fade-in min-h-[258px] space-y-4 sm:min-h-[320px] sm:space-y-6"
      >
        {tab === "basics" ? (
          <>
            <Section
              icon={<Timer className="size-3.5" aria-hidden="true" />}
              title="Starting a solve"
            >
              <p>
                Hold <kbd className="kbd">space</kbd>, or press and hold the timer, until the digits
                turn green. Let go to start. Press any key or tap anywhere to stop.
              </p>
              <p>
                The short wait before green stops a stray tap from starting a solve. You can change
                it in Settings under{" "}
                <strong className="font-medium text-chalk-dim">Hold to arm</strong>.
              </p>
            </Section>

            <Section icon={<Eye className="size-3.5" aria-hidden="true" />} title="Inspection">
              <p>
                With WCA inspection on, your first press starts a 15-second countdown. Hold and
                release again to start the solve.
              </p>
              <p>
                Start after 15 seconds and you get a{" "}
                <strong className="font-medium text-warn">+2</strong>. At 17 seconds the timer
                starts by itself and the solve is a{" "}
                <strong className="font-medium text-bad">DNF</strong>. The countdown turns amber for
                the last three seconds and red once you're over. Press Esc to cancel.
              </p>
            </Section>

            <Section
              icon={<SlidersHorizontal className="size-3.5" aria-hidden="true" />}
              title="Side panel"
            >
              <p>
                On a computer, drag the panel's left edge to resize it. Double-click the edge to go
                back to the default width.
              </p>
            </Section>
          </>
        ) : null}

        {tab === "solving" ? (
          <>
            <Section
              icon={<ListOrdered className="size-3.5" aria-hidden="true" />}
              title="Your solves"
            >
              <p>
                Every solve is saved with its scramble. Click one in the side panel to see it. Use
                the <strong className="font-medium text-chalk-dim">+2</strong> and{" "}
                <strong className="font-medium text-chalk-dim">DNF</strong> buttons to add a
                penalty, and click again to remove it.
              </p>
              <p>
                For 2×2 and 3×3, the small cube under the timer shows what yours should look like
                after the scramble. Click the arrow in its corner to hide it.
              </p>
            </Section>

            <Section
              icon={<Layers className="size-3.5" aria-hidden="true" />}
              title="Deleting and undo"
            >
              <p>
                To delete several solves at once, click{" "}
                <strong className="font-medium text-chalk-dim">Select</strong>, tick the ones you
                want gone, then click Delete. Clear empties the whole session.
              </p>
              <p>
                You get five seconds to undo. If you delete the solve you just did, its time stays
                on the timer, marked <strong className="font-medium text-bad">deleted</strong>,
                until you start another.
              </p>
            </Section>
          </>
        ) : null}

        {tab === "sessions" ? (
          <Section icon={<Layers className="size-3.5" aria-hidden="true" />} title="Sessions">
            <p>
              Each event has its own sessions, and you can make as many as you like. Start a new one
              from the session button in the header. Your old sessions stay where they are.
            </p>
            <p>
              Rename or delete a session from that same menu, or from the Sessions tab in
              Statistics. Deleting a session also deletes its solves, and you can't undo that.
            </p>
            <p>The side panel shows the session you have open.</p>
          </Section>
        ) : null}

        {tab === "stats" ? (
          <Section
            icon={<ChartNoAxesColumn className="size-3.5" aria-hidden="true" />}
            title="Averages"
          >
            <p>
              An ao5 is the average of your last five solves, without the fastest and slowest. Ao12,
              ao50 and ao100 work the same way. One DNF counts as your slowest solve. Two or more
              make the whole average a DNF.
            </p>
            <p>
              Click the chart button in the header to see all your stats. Switch between Session and
              All time to see the open session or every solve for the event.
            </p>
            <p>
              When you beat your best single or average, the header tells you if it's a{" "}
              <strong className="font-medium text-chalk-dim">session PB</strong> or an{" "}
              <strong className="font-medium text-chalk-dim">all-time PB</strong>.
            </p>
          </Section>
        ) : null}

        {tab === "camera" ? (
          <>
            <Section
              icon={<Video className="size-3.5" aria-hidden="true" />}
              title="Reviewing a 3×3 solve"
            >
              <p>
                Turn the camera on with its button in the header, and time your solve as usual. The
                video stays on this device. Only the latest one is kept, until you close the page,
                so download it if you want it.
              </p>
              <p>
                pbtimer watches the cube and works out when your cross, F2L, OLL and PLL ended, and
                where you paused. It needs to see the top of the cube and one side, in good light.
                The first time, it downloads about 12 MB. On a slower computer the splits take a
                little longer to show up.
              </p>
              <p>
                After three solves on camera, each one is compared with your usual. Red means you
                lost time there, green means you gained some, and yellow is about the same. If a
                split looks off, drag its handle under the timeline.
              </p>
              <p>
                A review also shows how long you paused, about how many turns you made and your
                turns per second (TPS) in each phase. Both are estimates, because the turns are read
                from the video and a count can be off by a few. A half turn like R2 counts as one,
                and turning the whole cube doesn't count.
              </p>
              <p>
                pbtimer names your OLL and PLL too. Statistics has a{" "}
                <strong className="font-medium text-chalk-dim">Cases</strong> tab with your usual
                time for each one, slowest first.
              </p>
              <p>
                If it couldn't read a solve at all, a{" "}
                <strong className="font-medium text-chalk-dim">Mark it yourself</strong> button
                shows up instead. Move the video to your first turn, the end of the cross, F2L and
                OLL, and your last turn, and press <kbd className="kbd">M</kbd> at each. Press{" "}
                <kbd className="kbd">P</kbd> where a pause starts and again where it ends.
              </p>
              <p>
                In review, <kbd className="kbd">space</kbd> plays, the arrow keys step one frame and
                1 to 4 jump to a phase.
              </p>
            </Section>
          </>
        ) : null}

        {tab === "data" ? (
          <>
            <Section icon={<FolderSync className="size-3.5" aria-hidden="true" />} title="Saving">
              <p>
                Your solves are saved in this browser and never uploaded, so they won't show up on
                your other devices. pbtimer keeps your newest 5,000.
              </p>
              <p>
                Clearing your browser's site data deletes them for good, so make a backup now and
                then.
              </p>
            </Section>

            <Section
              icon={<Download className="size-3.5" aria-hidden="true" />}
              title="Export and import"
            >
              <p>
                In Settings, under Data,{" "}
                <strong className="font-medium text-chalk-dim">Export log</strong> makes a text file
                you can read, and <strong className="font-medium text-chalk-dim">Back up</strong>{" "}
                saves a .json file.
              </p>
              <p>
                You can import either one. The solves go into new sessions, and any you already have
                are skipped.
              </p>
            </Section>
          </>
        ) : null}

        {tab === "keys" ? <ShortcutList /> : null}
      </div>
    </Modal>
  );
}
