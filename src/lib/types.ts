export type Penalty = "ok" | "plus2" | "dnf";

export type PuzzleId = "222" | "333" | "444";

export type Phase = "cross" | "f2l" | "oll" | "pll";

/** One phase of a solve. Times are milliseconds from the timer's start. */
export interface Split {
  phase: Phase;
  startMs: number;
  endMs: number;
  /** 1 for a mark placed by hand, lower for a detected one. */
  confidence: number;
  edited: boolean;
}

export interface Pause {
  startMs: number;
  endMs: number;
}

export interface Analysis {
  /** Empty, or all four phases in order. */
  splits: Split[];
  pauses: Pause[];
  /** Turns made in each phase, as read from the video. Gone once a split is moved by hand. */
  turns?: number[];
  /** Which last-layer cases came up, by the ids in `lib/cases`. */
  cases?: { oll?: string; pll?: string };
}

export interface Solve {
  /** UUID, so an import can tell which solves it already has. */
  id: string;
  /** Raw timer time in milliseconds, before penalty. */
  ms: number;
  penalty: Penalty;
  scramble: string;
  puzzle: PuzzleId;
  /** Epoch milliseconds. */
  date: number;
  /** Session this solve belongs to. Solves from older files have none until adopted. */
  sessionId?: string;
  /** Phase marks and pauses, once the solve has been reviewed. */
  analysis?: Analysis;
}

/**
 * A run of solves for one event. Sessions are kept separately from the solves
 * so a solve only carries its session's id, and a session can be browsed after
 * a newer one has taken over.
 */
export interface Session {
  id: string;
  puzzle: PuzzleId;
  /** Shown in the header, the side panel and the statistics section. */
  name: string;
  /** Epoch milliseconds when the session was started. */
  createdAt: number;
  /** Where it came from: recorded here, or created by an import. */
  source: "timer" | "import";
  /** The session that holds solves inherited from before sessions existed. */
  adopted?: boolean;
}

export interface Settings {
  /** WCA 15 second inspection before each attempt. */
  inspection: boolean;
  /** How long the space bar must be held before the timer arms. */
  holdMs: number;
  /** Keep the digits blank while the timer runs. */
  hideRunningTime: boolean;
  /** Replace the timer with a field you type a time into (desktop only). */
  typeInTime: boolean;
  /** Accent palette id from `lib/accents`. */
  accent: string;
  /** Record 3×3 solves with the camera. */
  camera: boolean;
}
