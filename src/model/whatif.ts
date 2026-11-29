import type { Interval } from "./gate.ts";
import { toInterval, type RunStats, type Scenario, type PlacedOrder } from "./predict.ts";

export type Costs = { staffHour: number; lateOrder: number; setup: number; monthly: number };

export type WhatIf = {
  runs: number;
  orders: number;
  baseline: { lateCount: Interval; lateRate: Interval; medianCycleMin: Interval; staffHours: Interval };
  automated: { lateCount: Interval; lateRate: Interval; medianCycleMin: Interval; staffHours: Interval };
  /** Paired per run, so shared luck cancels out. */
  lateAvoided: Interval;
  staffHoursSaved: Interval;
  valueOfLateAvoided: Interval;
  valueOfStaffSaved: Interval;
  netMonth: Interval;
  netAfterSetup: Interval;
  clearEffect: boolean;
  /** The run whose late count is closest to the median, for the replay. */
  medianRun: number;
};

/** The whole month from an empty shop, every order scored. */
export function monthScenario(orders: readonly PlacedOrder[]): Scenario {
  const sorted = [...orders].sort((a, b) => a.placedAtMin - b.placedAtMin);
  return {
    orders: sorted.map((o) => ({ placedAtMin: o.placedAtMin, promisedByMin: o.promisedByMin, start: { stage: 0, readyAtMin: o.placedAtMin } })),
    ids: sorted.map((o) => o.orderId),
    scored: sorted.map(() => true),
  };
}

/** Joins results that workers computed on separate ranges of runs. */
export function joinStats(parts: readonly RunStats[]): RunStats {
  const join = (pick: (s: RunStats) => Float64Array): Float64Array => {
    const out = new Float64Array(parts.reduce((n, p) => n + pick(p).length, 0));
    let at = 0;
    for (const p of parts) {
      out.set(pick(p), at);
      at += pick(p).length;
    }
    return out;
  };
  return {
    lateCount: join((s) => s.lateCount),
    lateRate: join((s) => s.lateRate),
    medianCycleMin: join((s) => s.medianCycleMin),
    staffMinutes: join((s) => s.staffMinutes),
  };
}

export function closestRun(values: Float64Array, target: number): number {
  let best = 0;
  for (let i = 1; i < values.length; i++) if (Math.abs(values[i]! - target) < Math.abs(values[best]! - target)) best = i;
  return best;
}

export function compare(base: RunStats, auto: RunStats, orders: number, costs: Costs): WhatIf {
  const runs = base.lateCount.length;
  if (runs === 0 || auto.lateCount.length !== runs) throw new Error("both scenarios need the same runs");
  const each = (f: (i: number) => number): Float64Array => Float64Array.from({ length: runs }, (_, i) => f(i));
  const side = (s: RunStats) => ({
    lateCount: toInterval(s.lateCount),
    lateRate: toInterval(s.lateRate),
    medianCycleMin: toInterval(s.medianCycleMin),
    staffHours: toInterval(each((i) => s.staffMinutes[i]! / 60)),
  });
  const avoided = each((i) => base.lateCount[i]! - auto.lateCount[i]!);
  const hoursSaved = each((i) => (base.staffMinutes[i]! - auto.staffMinutes[i]!) / 60);
  const lateValue = each((i) => avoided[i]! * costs.lateOrder);
  const staffValue = each((i) => hoursSaved[i]! * costs.staffHour);
  const net = each((i) => lateValue[i]! + staffValue[i]! - costs.monthly);
  const lateAvoided = toInterval(avoided);
  const automated = side(auto);
  return {
    runs,
    orders,
    baseline: side(base),
    automated,
    lateAvoided,
    staffHoursSaved: toInterval(hoursSaved),
    valueOfLateAvoided: toInterval(lateValue),
    valueOfStaffSaved: toInterval(staffValue),
    netMonth: toInterval(net),
    netAfterSetup: toInterval(each((i) => net[i]! - costs.setup)),
    clearEffect: lateAvoided.p5 > 0 || lateAvoided.p95 < 0,
    medianRun: closestRun(auto.lateCount, automated.lateCount.median),
  };
}
