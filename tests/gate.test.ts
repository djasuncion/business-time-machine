import { describe, expect, it } from "vitest";
import { PASS_MARKS, evaluateMarks, gateState, type Interval } from "../src/model/gate.ts";

const late: Interval = { p5: 0.22, median: 0.28, p95: 0.36 };
const cycle: Interval = { p5: 2700, median: 3000, p95: 3300 };
const actual = { lateRate: 0.3, medianCycleMin: 3100 };

const failed = (l: Interval, c: Interval, a = actual) =>
  evaluateMarks({ lateRate: l, medianCycleMin: c }, a)
    .filter((m) => !m.pass)
    .map((m) => m.id);

describe("evaluateMarks", () => {
  it("passes all six when everything is inside", () => {
    expect(evaluateMarks({ lateRate: late, medianCycleMin: cycle }, actual)).toHaveLength(6);
    expect(failed(late, cycle)).toEqual([]);
  });

  it("limits the late rate error to 5 points, inclusive", () => {
    expect(failed(late, cycle, { ...actual, lateRate: 0.33 })).toEqual([]);
    expect(failed(late, cycle, { ...actual, lateRate: 0.3301 })).toEqual(["late-error"]);
    expect(failed(late, cycle, { ...actual, lateRate: 0.2299 })).toEqual(["late-error"]);
  });

  it("limits the cycle error to 10% of the actual value, inclusive", () => {
    const wide: Interval = { p5: 2600, median: 3000, p95: 3450 };
    expect(failed(late, wide, { ...actual, medianCycleMin: 3333 })).toEqual([]);
    expect(failed(late, wide, { ...actual, medianCycleMin: 3334 })).toEqual(["cycle-error"]);
    expect(failed(late, wide, { ...actual, medianCycleMin: 2727 })).toEqual(["cycle-error"]);
    expect(failed(late, wide, { ...actual, medianCycleMin: 2728 })).toEqual([]);
  });

  it("needs each actual value inside its 90% range, ends included", () => {
    expect(failed({ p5: 0.28, median: 0.28, p95: 0.3 }, cycle)).toEqual([]);
    expect(failed({ p5: 0.26, median: 0.28, p95: 0.299 }, cycle)).toEqual(["late-range"]);
    expect(failed(late, { p5: 2900, median: 3000, p95: 3100 })).toEqual([]);
    expect(failed(late, { p5: 2900, median: 3000, p95: 3099 })).toEqual(["cycle-range"]);
  });

  it("caps the late range at 15 points and the cycle range at 30% of the predicted median", () => {
    expect(failed({ p5: 0.2, median: 0.28, p95: 0.35 }, cycle)).toEqual([]);
    expect(failed({ p5: 0.2, median: 0.28, p95: 0.3501 }, cycle)).toEqual(["late-width"]);
    expect(failed(late, { p5: 2600, median: 3000, p95: 3500 })).toEqual([]);
    expect(failed(late, { p5: 2600, median: 3000, p95: 3501 })).toEqual(["cycle-width"]);
  });

  it("treats a value that is not a number as a miss", () => {
    expect(failed({ ...late, median: Number.NaN }, cycle)).toContain("late-error");
    expect(failed(late, { ...cycle, p95: Number.NaN })).toEqual(["cycle-range", "cycle-width"]);
  });

  it("keeps the limits from the spec", () => {
    expect(PASS_MARKS).toEqual({ latePoints: 0.05, cycleShare: 0.1, lateWidth: 0.15, cycleWidthShare: 0.3 });
  });
});

describe("gateState", () => {
  const marks = evaluateMarks({ lateRate: late, medianCycleMin: cycle }, actual);
  const score = { freezeHash: "abc", marks };

  it("opens only for a matching hash and six passes", () => {
    expect(gateState(score, "abc")).toEqual({ open: true });
  });
  it("stays shut without a score", () => {
    expect(gateState(null, "abc")).toEqual({ open: false, reason: "not-scored", missed: [] });
  });
  it("stays shut without a frozen fit", () => {
    expect(gateState(score, null)).toEqual({ open: false, reason: "not-scored", missed: [] });
    expect(gateState({ ...score, freezeHash: "" }, "")).toMatchObject({ open: false });
  });
  it("stays shut on a hash mismatch", () => {
    expect(gateState(score, "abd")).toMatchObject({ open: false, reason: "hash-mismatch" });
  });
  it.each(marks.map((m) => m.id))("stays shut when %s is missed", (id) => {
    const bad = marks.map((m) => (m.id === id ? { ...m, pass: false } : m));
    const state = gateState({ ...score, marks: bad }, "abc");
    expect(state.open).toBe(false);
    expect(!state.open && state.missed.map((m) => m.id)).toEqual([id]);
  });
  it.each(marks.map((m) => m.id))("stays shut when %s is absent or duplicated", (id) => {
    const without = marks.filter((m) => m.id !== id);
    expect(gateState({ ...score, marks: without }, "abc")).toMatchObject({ open: false, reason: "incomplete" });
    expect(gateState({ ...score, marks: [...without, without[0]!] }, "abc")).toMatchObject({ open: false, reason: "incomplete" });
  });
});
