import { describe, expect, it } from "vitest";
import { buildBackupJson, buildExportText } from "./export";
import { parseImportFile } from "./import";
import { solve } from "./testSolves";
import type { PuzzleId, Session, Solve } from "./types";

const sessions: Session[] = [];
const solves: Solve[] = [];

/** One session per puzzle. */
function add(puzzle: PuzzleId, name: string, entries: Array<Partial<Solve>>) {
  const id = crypto.randomUUID();
  sessions.push({ id, puzzle, name, createdAt: Date.UTC(2026, 0, 1), source: "timer" });
  entries.forEach((entry, index) => {
    const date = Date.UTC(2026, 0, 2, 0, solves.length + index);
    solves.push(solve(12_345, "ok", { puzzle, sessionId: id, date, ...entry }));
  });
}

add("333", "Main", [{ penalty: "plus2" }, { penalty: "dnf" }, { ms: 62_005 }, { scramble: "" }]);
add("222", "Small", [{ scramble: "R U F'" }]);
add("444", "Big", [{ scramble: "Rw U2 Fw' D" }]);

/** What has to survive a round trip; ids and session ids are not in the text log. */
function essentials(list: Solve[]) {
  return list
    .map(({ puzzle, ms, penalty, date, scramble }) => ({
      puzzle,
      ms,
      penalty,
      date,
      scramble: scramble.replace(/\s+/g, " "),
    }))
    .sort((a, b) => a.date - b.date);
}

describe.each([
  ["JSON backup", () => buildBackupJson(sessions, solves)],
  ["text log", () => buildExportText(sessions, solves)],
])("round trip through the %s", (_name, build) => {
  const parsed = parseImportFile(build());

  it("keeps every solve", () => {
    expect(parsed.rejected).toBe(0);
    expect(essentials(parsed.groups.flatMap((group) => group.solves))).toEqual(essentials(solves));
  });

  it("keeps the sessions", () => {
    expect(parsed.groups.map((group) => [group.puzzle, group.name])).toEqual([
      ["333", "Main"],
      ["222", "Small"],
      ["444", "Big"],
    ]);
  });
});

describe("files with retired puzzles", () => {
  const old = { ...solve(1000), puzzle: "minx" };

  it("skips them in a backup", () => {
    const parsed = parseImportFile(JSON.stringify([solve(2000), old]));
    expect(parsed.rejected).toBe(1);
    expect(parsed.groups.map((group) => group.puzzle)).toEqual(["333"]);
  });

  it("reads a log that holds nothing else as empty, not as broken", () => {
    const log = [
      "session: minx|Mega|2026-01-01T00:00:00.000Z",
      "   1  9.870     OK    2026-01-01T00:00:01.000Z    R++ D--",
    ].join("\n");
    expect(parseImportFile(log)).toEqual({ groups: [], rejected: 2 });
  });
});

describe("parseImportFile", () => {
  it("gives the same log rows the same ids every time", () => {
    const text = buildExportText(sessions, solves);
    const ids = () =>
      parseImportFile(text).groups.flatMap((group) => group.solves.map((s) => s.id));
    expect(ids()).toEqual(ids());
  });

  it("counts bad and repeated entries", () => {
    const good = solve(1000);
    const parsed = parseImportFile(JSON.stringify([good, good, { ms: 5 }]));
    expect(parsed.rejected).toBe(2);
  });

  it("rejects files it did not write", () => {
    expect(() => parseImportFile("  ")).toThrow("empty");
    expect(() => parseImportFile("{oops")).toThrow("valid JSON");
    expect(() => parseImportFile('{"a":1}')).toThrow("backup");
    expect(() => parseImportFile("hello")).toThrow("log or backup");
  });
});
