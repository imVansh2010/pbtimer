import { memo } from "react";
import { caseName, caseState, SKIP, type LastLayerPhase } from "../lib/cases";
import { FACE_COLORS } from "../lib/cubeColors";
import { FACES, solvedState } from "../lib/cube";
import { cn } from "../lib/cn";

/** Drawn with yellow on top, the way most people meet these cases. */
const SHOWN = { U: "D", R: "L", F: "F", D: "U", L: "R", B: "B" } as const;
const BLANK = "var(--color-ink-500)";
const LAST = 0;

/** The last layer from above: its top, and the edge of each side around it. */
const PLACES = [
  ...Array.from({ length: 9 }, (_, i) => ({
    at: i,
    x: 1 + (i % 3),
    y: 1 + Math.floor(i / 3),
    w: 1,
    h: 1,
  })),
  // Top rows of front, right, back and left. The right and back read backwards from above.
  ...[0, 1, 2].flatMap((i) => [
    { at: 18 + i, x: 1 + i, y: 4.1, w: 1, h: 0.45 },
    { at: 9 + i, x: 4.1, y: 3 - i, w: 0.45, h: 1 },
    { at: 45 + i, x: 3 - i, y: 0.45, w: 1, h: 0.45 },
    { at: 36 + i, x: 0.45, y: 1 + i, w: 0.45, h: 1 },
  ]),
];

/** A small picture of an OLL or PLL case, as you would see it before solving it. */
export const CaseDiagram = memo(function CaseDiagram({
  phase,
  id,
  className = "size-12",
}: {
  phase: LastLayerPhase;
  id: string;
  className?: string;
}) {
  const state = id === SKIP ? solvedState(3) : caseState(phase, id);
  if (!state) return null;
  return (
    <svg
      viewBox="0.35 0.35 4.3 4.3"
      role="img"
      aria-label={`Diagram of ${caseName(phase, id)}`}
      className={cn("block shrink-0", className)}
    >
      {PLACES.map(({ at, x, y, w, h }) => {
        const face = FACES[state[at]!]!;
        // OLL is only about which stickers are yellow.
        const fill = phase === "oll" && state[at] !== LAST ? BLANK : FACE_COLORS[SHOWN[face]];
        return (
          <rect
            key={at}
            x={x + 0.06}
            y={y + 0.06}
            width={w - 0.12}
            height={h - 0.12}
            rx={0.1}
            fill={fill}
          />
        );
      })}
    </svg>
  );
});
