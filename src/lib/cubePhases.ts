/** How far a 3×3 state is through a CFOP solve, however the cube is held. */
import { FACES, stickersOf, type CubeState, type FaceKey } from "./cube";

export interface PhaseProgress {
  cross: boolean;
  /** Solved first-two-layers pairs, 0 to 4. */
  pairs: number;
  /** First two layers done and the last layer showing one colour. */
  oll: boolean;
  solved: boolean;
}

interface Layout {
  /** Sticker indices of the four cross edges. */
  cross: number[];
  /** Sticker indices of each corner and the edge under it. */
  pairs: number[][];
  /** The whole face opposite the cross. */
  last: number[];
}

const PER_FACE = 9;
const centreOf = (face: number) => face * PER_FACE + 4;

let layouts: Layout[] | null = null;

/** Which stickers matter for a cross on each of the six sides. */
function buildLayouts(): Layout[] {
  const pieces = new Map<string, { pos: readonly number[]; stickers: number[] }>();
  stickersOf(3).forEach(({ pos }, index) => {
    const id = pos.join();
    const piece = pieces.get(id) ?? { pos, stickers: [] };
    piece.stickers.push(index);
    pieces.set(id, piece);
  });
  const all = [...pieces.values()];
  const edges = all.filter((piece) => piece.stickers.length === 2);
  const corners = all.filter((piece) => piece.stickers.length === 3);

  return FACES.map((_, face) => {
    const { normal } = stickersOf(3)[centreOf(face)]!;
    const axis = normal.findIndex((part) => part !== 0);
    const onCross = (pos: readonly number[]) => pos[axis] === normal[axis]! * 2;

    return {
      cross: edges.filter((edge) => onCross(edge.pos)).flatMap((edge) => edge.stickers),
      pairs: corners
        .filter((corner) => onCross(corner.pos))
        .map((corner) => {
          // The middle-layer edge sits level with the centre, above its corner.
          const below = corner.pos.map((part, i) => (i === axis ? 0 : part)).join();
          return [...corner.stickers, ...pieces.get(below)!.stickers];
        }),
      // Opposite faces are three apart in U R F D L B.
      last: Array.from({ length: PER_FACE }, (_, i) => ((face + 3) % 6) * PER_FACE + i),
    };
  });
}

export function phaseProgress(state: CubeState, crossColour: FaceKey): PhaseProgress {
  layouts ??= buildLayouts();
  const colour = FACES.indexOf(crossColour);
  // Rotations move the centres, so find where this colour's centre is now.
  const face = FACES.findIndex((_, i) => state[centreOf(i)] === colour);
  const layout = layouts[face]!;

  const home = (i: number) => state[i] === state[centreOf(Math.floor(i / PER_FACE))];
  const cross = layout.cross.every(home);
  const pairs = layout.pairs.filter((pair) => pair.every(home)).length;
  const oll = cross && pairs === 4 && layout.last.every(home);
  const solved = oll && state.every((_, i) => home(i));

  return { cross, pairs, oll, solved };
}
