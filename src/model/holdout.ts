import { z } from "zod";
import { STEP_IDS, type SimOrder } from "../engine/simulate.ts";
import { evaluateMarks, type Actual, type Mark, type Prediction } from "./gate.ts";
import type { Fit } from "./fit.ts";
import { median, summarizeLate } from "./metrics.ts";
import { simulateMany, toPrediction, type Scenario } from "./predict.ts";
import { minuteOf, placedOrder, type DevData } from "./store.ts";
import { buildTimelines, openState } from "./timeline.ts";

const orderFields = { orderId: z.string(), placedAt: z.string(), promisedShipDate: z.string() };
const inputsSchema = z.object({
  cutoffAt: z.string(),
  openOrders: z.array(z.object({ ...orderFields, step: z.enum(STEP_IDS), stepState: z.enum(["queued", "in_progress", "with_customer"]) })),
  arrivals: z.array(z.object(orderFields)).min(1),
});
const expectedSchema = z.object({
  scoredOrders: z.int(),
  lateCount: z.int(),
  lateRate: z.number(),
  medianCycleHours: z.number(),
  orders: z.array(z.object({ orderId: z.string(), handoffAt: z.string() })),
  events: z.array(
    z.object({ orderId: z.string(), step: z.enum(STEP_IDS), type: z.enum(["start", "done", "sent", "changes", "approved", "collected"]), at: z.string() }),
  ),
});
export type HoldoutInputs = z.infer<typeof inputsSchema>;
export type HoldoutExpected = z.infer<typeof expectedSchema>;
export const parseInputs = (json: unknown): HoldoutInputs => inputsSchema.parse(json);
export const parseExpected = (json: unknown): HoldoutExpected => expectedSchema.parse(json);

const STAGE_OF = { payment: 0, stock: 1, proof: 2, pack: 4, handoff: 5 } as const;

/** Uses only what was known at the cutoff: the open orders, the arrivals and the dev log. */
export function buildHoldoutScenario(dev: DevData, inputs: HoldoutInputs): Scenario {
  const startMin = minuteOf(inputs.cutoffAt, dev.week1StartMin);
  const timelines = buildTimelines(dev.events, startMin);
  const open = inputs.openOrders
    .map((o) => {
      const placed = placedOrder(o.orderId, o.placedAt, o.promisedShipDate, dev.week1StartMin);
      const stage = o.stepState === "with_customer" ? 3 : STAGE_OF[o.step];
      const since = openState(timelines.get(o.orderId), placed.placedAtMin)?.since ?? placed.placedAtMin;
      return { placed, stage, since, inProgress: o.stepState === "in_progress" };
    })
    .filter((o) => o.stage < 5)
    .sort((a, b) => Number(b.inProgress) - Number(a.inProgress) || a.since - b.since);
  const arrivals = inputs.arrivals
    .map((o) => placedOrder(o.orderId, o.placedAt, o.promisedShipDate, dev.week1StartMin))
    .sort((a, b) => a.placedAtMin - b.placedAtMin);
  const openOrders: SimOrder[] = open.map(({ placed, stage, since }) => ({
    placedAtMin: placed.placedAtMin,
    promisedByMin: placed.promisedByMin,
    start: { stage, readyAtMin: startMin, elapsedMin: stage === 3 ? startMin - since : 0 },
  }));
  return {
    orders: [...openOrders, ...arrivals.map((a) => ({ placedAtMin: a.placedAtMin, promisedByMin: a.promisedByMin, start: { stage: 0, readyAtMin: a.placedAtMin } }))],
    ids: [...open.map((o) => o.placed.orderId), ...arrivals.map((a) => a.orderId)],
    scored: [...open.map(() => false), ...arrivals.map(() => true)],
  };
}

/**
 * Recomputes the actual results from the per-order handoffs, which alone are scored. The file's totals are a sanity
 * check: counts must match exactly, while the rate and median may have been rounded.
 */
export function actualFrom(dev: DevData, inputs: HoldoutInputs, expected: HoldoutExpected): Actual {
  const handoff = new Map(expected.orders.map((o) => [o.orderId, minuteOf(o.handoffAt, dev.week1StartMin)]));
  const done = inputs.arrivals.map((a) => {
    const at = handoff.get(a.orderId);
    if (at === undefined) throw new Error(`expected.json has no handoff for ${a.orderId}`);
    return { ...placedOrder(a.orderId, a.placedAt, a.promisedShipDate, dev.week1StartMin), handoffAtMin: at };
  });
  const late = summarizeLate(done);
  const medianCycleMin = median(done.map((o) => o.handoffAtMin - o.placedAtMin));
  const agrees =
    expected.scoredOrders === done.length &&
    expected.lateCount === late.lateCount &&
    Math.abs(expected.lateRate - late.lateRate) <= 0.005 + 1e-9 &&
    Math.abs(expected.medianCycleHours - medianCycleMin / 60) <= 0.5;
  if (!agrees) throw new Error("expected.json does not agree with its own per-order times");
  return { lateRate: late.lateRate, medianCycleMin };
}

export type HoldoutScore = { runs: number; seed: number; scoredOrders: number; prediction: Prediction; actual: Actual; marks: Mark[] };

export function scoreHoldout(dev: DevData, fit: Fit, inputs: HoldoutInputs, expected: HoldoutExpected, runs: number, seed: number): HoldoutScore {
  const scenario = buildHoldoutScenario(dev, inputs);
  const prediction = toPrediction(simulateMany(dev.store, fit, scenario, { runs, seed, automation: null }));
  const actual = actualFrom(dev, inputs, expected);
  return { runs, seed, scoredOrders: inputs.arrivals.length, prediction, actual, marks: evaluateMarks(prediction, actual) };
}
