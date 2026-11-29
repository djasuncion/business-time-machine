import { fitModel, type Fit } from "./fit.ts";
import { evaluateMarks, type Actual, type Mark, type Prediction } from "./gate.ts";
import { median, summarizeLate } from "./metrics.ts";
import { buildScenario, simulateMany, toPrediction, type RunStats } from "./predict.ts";
import type { DevData } from "./store.ts";
import { buildTimelines } from "./timeline.ts";

const DAY = 1440;
const UNSEEN = 1e9;

export type Backtest = { fit: Fit; scoredOrders: number; prediction: Prediction; actual: Actual; marks: Mark[]; stats: RunStats };

/**
 * Fits on everything before startMin and predicts what happened up to endMin.
 * Only orders promised before endMin count, and anything handed off later is unseen on both sides.
 */
export function backtest(dev: DevData, startMin: number, endMin: number, runs: number, seed: number): Backtest {
  const seen = dev.orders.filter((o) => o.placedAtMin < endMin);
  const before = buildTimelines(dev.events, startMin);
  const truth = buildTimelines(dev.events, endMin);
  const fit = fitModel(before.values(), dev.store.calendar, startMin);
  const scenario = buildScenario(seen, before, startMin, (o) => o.promisedByMin < endMin);
  const stats = simulateMany(dev.store, fit, scenario, { runs, seed, automation: null, horizonMin: endMin });

  const scored = scenario.orders
    .map((o, i) => ({ ...o, handoffAtMin: truth.get(scenario.ids[i]!)?.handoffAtMin ?? UNSEEN }))
    .filter((_, i) => scenario.scored[i]);
  const actual: Actual = {
    lateRate: summarizeLate(scored).lateRate,
    medianCycleMin: median(scored.map((o) => o.handoffAtMin - o.placedAtMin)),
  };
  const prediction = toPrediction(stats);
  return { fit, scoredOrders: scored.length, prediction, actual, marks: evaluateMarks(prediction, actual), stats };
}

export const weekTwoBacktest = (dev: DevData, runs: number, seed: number): Backtest => backtest(dev, 7 * DAY, 14 * DAY, runs, seed);
