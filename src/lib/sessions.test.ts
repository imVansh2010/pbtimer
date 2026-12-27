import { afterEach, describe, expect, it, vi } from "vitest";
import {
  adoptOrphans,
  cleanSessionName,
  createSession,
  importGroups,
  readActiveSessions,
  readSessions,
  resolveActiveSession,
  sanitizeSession,
  type ImportGroup,
} from "./sessions";
import { STORAGE_KEYS } from "./storage";
import { solve } from "./testSolves";
import type { Session } from "./types";

function session(id: string, extra: Partial<Session> = {}): Session {
  return { id, puzzle: "333", name: id, createdAt: 1000, source: "timer", ...extra };
}

/** Puts the given JSON behind `window.localStorage` for one test. */
function stubStorage(entries: Record<string, unknown>) {
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => (key in entries ? JSON.stringify(entries[key]) : null),
    },
  });
}

afterEach(() => vi.unstubAllGlobals());

describe("names and sanitising", () => {
  it("strips the log separator and control characters", () => {
    expect(cleanSessionName("  a|b\u0000c  ")).toBe("a b c");
    expect(cleanSessionName("   ", "Fallback")).toBe("Fallback");
    expect(Array.from(cleanSessionName("x".repeat(80)))).toHaveLength(48);
  });

  it("rejects what cannot be a session", () => {
    expect(sanitizeSession({ id: "a", puzzle: "nope", createdAt: 1 })).toBeNull();
    expect(sanitizeSession({ puzzle: "333", createdAt: 1 })).toBeNull();
    expect(sanitizeSession({ id: "a", puzzle: "333", createdAt: 1 })?.source).toBe("timer");
  });
});

describe("stored sessions", () => {
  it("renames the old 'Earlier solves' session", () => {
    stubStorage({ [STORAGE_KEYS.sessions]: [session("a", { name: "Earlier solves" })] });
    expect(readSessions()).toMatchObject([{ name: "Session 1", adopted: true }]);
  });

  it("drops entries that are not sessions", () => {
    stubStorage({
      [STORAGE_KEYS.sessions]: [null, session("a")],
      [STORAGE_KEYS.activeSessions]: { "333": "a", nope: "b", "222": 4 },
    });
    expect(readSessions().map((entry) => entry.id)).toEqual(["a"]);
    expect(readActiveSessions()).toEqual({ "333": "a" });
  });
});

describe("choosing a session", () => {
  const sessions = [session("old", { createdAt: 1 }), session("new", { createdAt: 2 })];

  it("prefers the one last opened, then the newest", () => {
    expect(resolveActiveSession(sessions, { "333": "old" }, "333")?.id).toBe("old");
    expect(resolveActiveSession(sessions, {}, "333")?.id).toBe("new");
    expect(resolveActiveSession(sessions, {}, "222")).toBeNull();
  });

  it("does not reuse a taken number", () => {
    const taken = [session("a", { name: "Session 2" })];
    expect(createSession("333", taken).name).toBe("Session 3");
  });
});

describe("adoptOrphans", () => {
  it("gives stray solves one session per event", () => {
    const result = adoptOrphans([solve(1000), solve(2000, "ok", { puzzle: "222" })], []);
    expect(result?.sessions).toHaveLength(2);
    expect(result?.solves.every((entry) => entry.sessionId)).toBe(true);
    expect(adoptOrphans(result!.solves, result!.sessions)).toBeNull();
  });
});

describe("importGroups", () => {
  const group: ImportGroup = {
    puzzle: "333",
    name: "Practice",
    createdAt: 1000,
    solves: [solve(1000), solve(2000)],
  };

  it("files solves into a new session with a unique name", () => {
    const existing = session("a", { name: "Practice" });
    const result = importGroups({ sessions: [existing], solves: [] }, [group], 100);
    expect(result).toMatchObject({ added: 2, duplicates: 0 });
    expect(result.created[0]?.name).toBe("Practice (2)");
    expect(result.solves.every((entry) => entry.sessionId === result.created[0]?.id)).toBe(true);
  });

  it("skips solves that are already there, even under another id", () => {
    const copies = group.solves.map((entry) => ({ ...entry, id: crypto.randomUUID() }));
    const result = importGroups({ sessions: [], solves: copies }, [group], 100);
    expect(result).toMatchObject({ added: 0, duplicates: 2, created: [] });
  });

  it("keeps the newest solves at the limit", () => {
    const dated: ImportGroup = {
      ...group,
      solves: [solve(1000, "ok", { date: 1 }), solve(2000, "ok", { date: 2 })],
    };
    const result = importGroups({ sessions: [], solves: [] }, [dated], 1);
    expect(result.solves.map((entry) => entry.date)).toEqual([2]);
  });
});
