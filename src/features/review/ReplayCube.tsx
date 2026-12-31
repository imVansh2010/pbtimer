import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import { cn } from "../../lib/cn";
import {
  applyMoves,
  FACES,
  stickersOf,
  turningOf,
  type CubeState,
  type Layer,
  type Vec,
} from "../../lib/cube";
import { FACE_COLORS } from "../../lib/cubeColors";
import type { Turn } from "../../lib/reading/track";

/** The parts of a video element the review screen uses, so a drawing can stand in for one. */
export type Player = Pick<
  HTMLVideoElement,
  "currentTime" | "paused" | "playbackRate" | "play" | "pause"
>;

export interface Replay {
  start: CubeState;
  /** In order. Each `ms` is when that turn ended. */
  turns: Turn[];
}

/** A turn lasts this long, unless the one before it ended later than that. */
const TURN_MS = 130;

type Point = [number, number, number];

/** Seen from the front, a little above and to the right. */
const YAW = -0.55;
const PITCH = 0.5;
const DISTANCE = 14;

function spin([x, y, z]: Point, axis: number, angle: number): Point {
  const [s, c] = [Math.sin(angle), Math.cos(angle)];
  if (axis === 0) return [x, y * c - z * s, y * s + z * c];
  if (axis === 1) return [x * c + z * s, y, z * c - x * s];
  return [x * c - y * s, x * s + y * c, z];
}

const toView = (point: Point) => spin(spin(point, 1, YAW), 0, PITCH);

/** The middle of each sticker or hidden side, with two directions along it. */
function square(pos: Vec, normal: Vec, half: number): Point[] {
  const axis = normal.findIndex((part) => part !== 0);
  const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([a, b]) => {
    const corner = pos.map((part, i) => part + normal[i]!) as Point;
    corner[u]! += a! * half;
    corner[v]! += b! * half;
    return corner;
  });
}

const PIECES = (() => {
  const colored = new Map(
    stickersOf(3).map(({ pos, normal }, i) => [`${pos.join()}|${normal.join()}`, i]),
  );
  const normals: Vec[] = [
    [0, 1, 0],
    [1, 0, 0],
    [0, 0, 1],
    [0, -1, 0],
    [-1, 0, 0],
    [0, 0, -1],
  ];
  const places = [-2, 0, 2];
  return places.flatMap((x) =>
    places.flatMap((y) =>
      places.flatMap((z) => {
        if (!x && !y && !z) return [];
        const pos: Vec = [x, y, z];
        const sides = normals.map((normal) => ({
          normal,
          sticker: colored.get(`${pos.join()}|${normal.join()}`) ?? null,
          body: square(pos, normal, 1),
          face: square(pos, normal, 0.86),
        }));
        return [{ pos, sides }];
      }),
    ),
  );
})();

function draw(
  context: CanvasRenderingContext2D,
  state: CubeState,
  turning: { layer: Layer; angle: number } | null,
) {
  const { width, height } = context.canvas;
  context.clearRect(0, 0, width, height);
  const scale = Math.min(width, height) * 1.3;
  const project = ([x, y, z]: Point): [number, number] => {
    const near = DISTANCE - z;
    return [width / 2 + (x * scale) / near, height / 2 - (y * scale) / near];
  };
  const fill = (corners: Point[], color: string) => {
    context.beginPath();
    corners.map(project).forEach(([x, y], i) => (i ? context.lineTo(x, y) : context.moveTo(x, y)));
    context.closePath();
    context.fillStyle = color;
    context.fill();
  };

  PIECES.map((piece) => {
    const moved = turning?.layer.has(piece.pos) ? turning : null;
    const place = (point: Point) =>
      toView(moved ? spin(point, moved.layer.axis, moved.angle) : point);
    return { ...piece, place, depth: place([...piece.pos])[2] };
  })
    // Far pieces first, so near ones cover them.
    .sort((a, b) => a.depth - b.depth)
    .forEach(({ pos, sides, place }) => {
      for (const { normal, sticker, body, face } of sides) {
        const out = place([...normal]);
        const middle = place(pos.map((part, i) => part + normal[i]!) as Point);
        // Sides facing away are never seen.
        if (out[0] * -middle[0] + out[1] * -middle[1] + out[2] * (DISTANCE - middle[2]) <= 0) {
          continue;
        }
        fill(body.map(place), "#0b0b10");
        if (sticker !== null) fill(face.map(place), FACE_COLORS[FACES[state[sticker]!]!]);
      }
    });
}

interface ReplayCubeProps {
  ref: Ref<Player>;
  replay: Replay;
  onPlay: () => void;
  onPause: (seconds: number) => void;
  onClick: () => void;
  className?: string;
}

/** Draws the turns of a solve on a cube, and plays and seeks like a video. */
export function ReplayCube({ ref, replay, onPlay, onPause, onClick, className }: ReplayCubeProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const player = useRef<(Player & { stop: () => void }) | null>(null);
  const events = useRef({ onPlay, onPause });
  useEffect(() => {
    events.current = { onPlay, onPause };
  });

  // Made on first use, so it is there when the review screen attaches to it.
  const getPlayer = () => {
    if (player.current) return player.current;
    const states = [replay.start];
    for (const { move } of replay.turns) states.push(applyMoves(states.at(-1)!, move)!);
    const endMs = (replay.turns.at(-1)?.ms ?? 0) + 5000;

    let ms = 0;
    let speed = 1;
    let frame = 0;
    let last = 0;

    const paint = () => {
      const context = canvas.current?.getContext("2d");
      if (!context) return;
      const done = replay.turns.findIndex((turn) => turn.ms > ms);
      const index = done === -1 ? replay.turns.length : done;
      const next = replay.turns[index];
      let turning = null;
      if (next) {
        const from = Math.max(next.ms - TURN_MS, replay.turns[index - 1]?.ms ?? -Infinity);
        const layer = turningOf(next.move);
        if (layer && ms > from) {
          turning = { layer, angle: (layer.angle * (ms - from)) / (next.ms - from) };
        }
      }
      draw(context, states[index]!, turning);
    };
    const tick = (now: number) => {
      ms = Math.min(endMs, ms + (now - last) * speed);
      last = now;
      paint();
      frame = requestAnimationFrame(tick);
    };

    return (player.current = {
      get currentTime() {
        return ms / 1000;
      },
      set currentTime(value) {
        ms = value * 1000;
        paint();
      },
      get playbackRate() {
        return speed;
      },
      set playbackRate(value) {
        speed = value;
      },
      get paused() {
        return frame === 0;
      },
      play() {
        if (frame === 0) {
          last = performance.now();
          frame = requestAnimationFrame(tick);
          events.current.onPlay();
        }
        return Promise.resolve();
      },
      pause() {
        if (frame === 0) return;
        cancelAnimationFrame(frame);
        frame = 0;
        events.current.onPause(ms / 1000);
      },
      stop() {
        cancelAnimationFrame(frame);
        frame = 0;
      },
    });
  };

  useImperativeHandle(ref, getPlayer);

  // The canvas has as many pixels as the screen gives it.
  useEffect(() => {
    const element = canvas.current!;
    const observer = new ResizeObserver(() => {
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      element.width = element.clientWidth * ratio;
      element.height = element.clientHeight * ratio;
      const shown = player.current;
      // Changing the size wiped the drawing, and setting the time draws it again.
      if (shown) shown.currentTime = Number(shown.currentTime);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      player.current?.stop();
    };
  }, []);

  return (
    <canvas
      ref={canvas}
      role="img"
      aria-label="A drawn cube playing back this solve"
      onClick={onClick}
      className={cn("block", className)}
    />
  );
}
