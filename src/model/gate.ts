export type Interval = { p5: number; median: number; p95: number };
export type Prediction = { lateRate: Interval; medianCycleMin: Interval };
export type Actual = { lateRate: number; medianCycleMin: number };

export const PASS_MARKS = { latePoints: 0.05, cycleShare: 0.1, lateWidth: 0.15, cycleWidthShare: 0.3 } as const;

export const MARK_IDS = ["late-error", "cycle-error", "late-range", "cycle-range", "late-width", "cycle-width"] as const;
export type MarkId = (typeof MARK_IDS)[number];
export type Mark = { id: MarkId; value: number; limit: number; pass: boolean };

export type Score = { freezeHash: string; marks: readonly Mark[] };
export type GateState =
  | { open: true }
  | { open: false; reason: "not-scored" | "hash-mismatch" | "incomplete" | "missed"; missed: Mark[] };

const EPSILON = 1e-9;

const atMost = (id: MarkId, value: number, limit: number): Mark => ({ id, value, limit, pass: value <= limit + EPSILON });

/** Distance outside the range, so 0 means inside. */
const outside = (actual: number, r: Interval): number => Math.max(r.p5 - actual, actual - r.p95, 0);

export function evaluateMarks(predicted: Prediction, actual: Actual): Mark[] {
  const { lateRate, medianCycleMin } = predicted;
  return [
    atMost("late-error", Math.abs(lateRate.median - actual.lateRate), PASS_MARKS.latePoints),
    atMost("cycle-error", Math.abs(medianCycleMin.median - actual.medianCycleMin) / actual.medianCycleMin, PASS_MARKS.cycleShare),
    atMost("late-range", outside(actual.lateRate, lateRate), 0),
    atMost("cycle-range", outside(actual.medianCycleMin, medianCycleMin), 0),
    atMost("late-width", lateRate.p95 - lateRate.p5, PASS_MARKS.lateWidth),
    atMost("cycle-width", (medianCycleMin.p95 - medianCycleMin.p5) / medianCycleMin.median, PASS_MARKS.cycleWidthShare),
  ];
}

export function gateState(score: Score | null, freezeHash: string | null): GateState {
  if (!score || !freezeHash) return { open: false, reason: "not-scored", missed: [] };
  if (score.freezeHash !== freezeHash) return { open: false, reason: "hash-mismatch", missed: [] };
  const complete = score.marks.length === MARK_IDS.length && MARK_IDS.every((id) => score.marks.some((m) => m.id === id));
  if (!complete) return { open: false, reason: "incomplete", missed: [] };
  const missed = score.marks.filter((m) => m.pass !== true);
  return missed.length === 0 ? { open: true } : { open: false, reason: "missed", missed };
}
