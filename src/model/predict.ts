import type { Automation } from "../engine/automation.ts";
import type { Calendar } from "../engine/calendar.ts";
import { uniformAt } from "../engine/random.ts";
import { simulateRun, type Model, type SimOrder } from "../engine/simulate.ts";
import { drawFit, type Fit } from "./fit.ts";
import type { Interval, Prediction } from "./gate.ts";
import { median, percentile } from "./metrics.ts";
import { openState, type OrderTimeline } from "./timeline.ts";

export type Store = { calendar: Calendar; cutoffMin: number; staff: readonly number[] };
export type PlacedOrder = { orderId: string; placedAtMin: number; promisedByMin: number };
export type Scenario = { orders: SimOrder[]; ids: string[]; scored: boolean[] };

export type RunStats = {
  lateCount: Float64Array;
  lateRate: Float64Array;
  medianCycleMin: Float64Array;
  staffMinutes: Float64Array;
};

const PARAMETER_ORDER = 0x7fffff;

/** Open orders come first, oldest first, so they are ahead in every queue when the clock starts. */
export function buildScenario(
  placed: readonly PlacedOrder[],
  timelines: ReadonlyMap<string, OrderTimeline>,
  startMin: number,
  isScored: (o: PlacedOrder) => boolean,
): Scenario {
  const open = placed
    .filter((o) => o.placedAtMin < startMin)
    .map((o) => ({ o, s: openState(timelines.get(o.orderId), o.placedAtMin) }))
    .filter((x): x is { o: PlacedOrder; s: NonNullable<typeof x.s> } => x.s !== null && x.s.stage < 5)
    .sort((a, b) => Number(b.s.inProgress) - Number(a.s.inProgress) || a.s.since - b.s.since);
  const fresh = placed.filter((o) => o.placedAtMin >= startMin).sort((a, b) => a.placedAtMin - b.placedAtMin);
  const all = [
    ...open.map(({ o, s }) => ({
      o,
      start: { stage: s.stage, readyAtMin: startMin, elapsedMin: s.stage === 3 ? startMin - s.since : 0 },
    })),
    ...fresh.map((o) => ({ o, start: { stage: 0, readyAtMin: o.placedAtMin, elapsedMin: 0 } })),
  ];
  return {
    orders: all.map(({ o, start }) => ({ placedAtMin: o.placedAtMin, promisedByMin: o.promisedByMin, start })),
    ids: all.map(({ o }) => o.orderId),
    scored: all.map(({ o }) => o.placedAtMin >= startMin && isScored(o)),
  };
}

export function modelForRun(store: Store, fit: Fit, seed: number, run: number): Model {
  return {
    calendar: store.calendar,
    cutoffMin: store.cutoffMin,
    staff: store.staff,
    poolOf: { payment: 0, stock: 1, proof: 2, pack: 3 },
    ...drawFit(fit, (slot) => uniformAt(seed, run, PARAMETER_ORDER, slot)),
  };
}

/** horizonMin caps what can be seen, so a backtest treats both sides alike. */
export function simulateMany(
  store: Store,
  fit: Fit,
  scenario: Scenario,
  options: { runs: number; seed: number; automation: Automation | null; firstRun?: number; horizonMin?: number; onRun?: (run: number) => void },
): RunStats {
  const { runs, seed, automation, firstRun = 0, horizonMin = Infinity } = options;
  const index = scenario.scored.flatMap((s, i) => (s ? [i] : []));
  if (index.length === 0) throw new Error("the scenario has no scored orders");
  const stats: RunStats = {
    lateCount: new Float64Array(runs),
    lateRate: new Float64Array(runs),
    medianCycleMin: new Float64Array(runs),
    staffMinutes: new Float64Array(runs),
  };
  const cycles = new Float64Array(index.length);
  for (let k = 0; k < runs; k++) {
    const run = firstRun + k;
    const result = simulateRun(modelForRun(store, fit, seed, run), scenario.orders, automation, seed, run);
    let late = 0;
    index.forEach((i, j) => {
      const o = scenario.orders[i]!;
      const at = result.handoffAtMin[i]!;
      if (at > o.promisedByMin) late++;
      cycles[j] = at < horizonMin ? at - o.placedAtMin : 1e9;
    });
    stats.lateCount[k] = late;
    stats.lateRate[k] = late / index.length;
    stats.medianCycleMin[k] = median(cycles);
    stats.staffMinutes[k] = result.staffMinutes;
    options.onRun?.(run);
  }
  return stats;
}

export const toInterval = (values: ArrayLike<number>): Interval => ({
  p5: percentile(values, 0.05),
  median: percentile(values, 0.5),
  p95: percentile(values, 0.95),
});

export const toPrediction = (s: RunStats): Prediction => ({
  lateRate: toInterval(s.lateRate),
  medianCycleMin: toInterval(s.medianCycleMin),
});
