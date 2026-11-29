import { describe, expect, it } from "vitest";
import { DEFAULT_AUTOMATIONS } from "../src/engine/automation.ts";
import { makeCalendar } from "../src/engine/calendar.ts";
import { uniformAt } from "../src/engine/random.ts";
import { modelForRun, simulateMany, type RunStats } from "../src/model/predict.ts";
import { closestRun, compare, joinStats, monthScenario, type Costs } from "../src/model/whatif.ts";

const calendar = makeCalendar({ openMin: 540, closeMin: 1020, workdays: [0, 1, 2, 3, 4], closedDays: [], days: 60 });
const store = { calendar, cutoffMin: 990, staff: [2, 1, 2, 2] as const };
const d = { meanMin: 11, sigma: 0.2, n: 400, censored: 0 };
const fit = {
  work: { payment: d, stock: { ...d, meanMin: 4 }, proof: { ...d, meanMin: 7 }, pack: { ...d, meanMin: 8 } },
  customerWait: { meanMin: 160, sigma: 0.7, n: 400, censored: 0 },
  changesRate: 0.1,
  answers: 400,
};
const costs: Costs = { staffHour: 25, lateOrder: 15, setup: 300, monthly: 40 };
const orders = Array.from({ length: 300 }, (_, i) => {
  const placedAtMin = Math.floor(i / 85) * 1440 + 540 + (i % 85) * 5;
  return { orderId: `A${i}`, placedAtMin, promisedByMin: placedAtMin + 1440 };
});
const scenario = monthScenario(orders);
const run = (automation: Parameters<typeof simulateMany>[3]["automation"], runs = 40, firstRun = 0) =>
  simulateMany(store, fit, scenario, { runs, firstRun, seed: 7, automation });

const stats = (late: number[], staff: number[]): RunStats => ({
  lateCount: Float64Array.from(late),
  lateRate: Float64Array.from(late.map((x) => x / 100)),
  medianCycleMin: Float64Array.from(late.map(() => 600)),
  staffMinutes: Float64Array.from(staff),
});

describe("compare", () => {
  it("pairs runs before taking ranges", () => {
    const w = compare(stats([10, 20, 30], [600, 600, 600]), stats([5, 15, 25], [540, 540, 540]), 100, costs);
    expect(w.lateAvoided).toEqual({ p5: 5, median: 5, p95: 5 });
    expect(w.staffHoursSaved.median).toBe(1);
    expect(w.valueOfLateAvoided.median).toBe(75);
    expect(w.valueOfStaffSaved.median).toBe(25);
    expect(w.netMonth.median).toBe(75 + 25 - 40);
    expect(w.netAfterSetup.median).toBe(60 - 300);
    expect(w).toMatchObject({ runs: 3, orders: 100, clearEffect: true, medianRun: 1 });
  });
  it("reports no clear effect when the range includes zero", () => {
    const base = stats(Array.from({ length: 50 }, () => 20), Array.from({ length: 50 }, () => 0));
    const same = stats(Array.from({ length: 50 }, (_, i) => 20 + (i % 5) - 2), Array.from({ length: 50 }, () => 0));
    expect(compare(base, same, 100, costs).clearEffect).toBe(false);
    expect(compare(base, base, 100, costs).clearEffect).toBe(false);
  });
  it("calls it clear when automation makes things worse in every run", () => {
    const w = compare(stats([10, 10], [0, 0]), stats([20, 20], [60, 60]), 100, costs);
    expect(w).toMatchObject({ clearEffect: true });
    expect(w.lateAvoided.median).toBe(-10);
    expect(w.staffHoursSaved.median).toBe(-1);
  });
  it("rejects scenarios with different runs", () => {
    expect(() => compare(stats([1], [1]), stats([1, 2], [1, 2]), 1, costs)).toThrow();
    expect(() => compare(stats([], []), stats([], []), 1, costs)).toThrow();
  });
});

describe("month simulation", () => {
  it("starts from an empty shop with every order scored, in time order", () => {
    expect(scenario.scored.every(Boolean)).toBe(true);
    expect(scenario.orders.every((o) => o.start.stage === 0 && o.start.readyAtMin === o.placedAtMin)).toBe(true);
    const shuffled = monthScenario([...orders].reverse());
    expect(shuffled.orders).toEqual(scenario.orders);
  });
  it("gives the same numbers in one go or split across workers", () => {
    const split = joinStats([run(null, 15, 0), run(null, 25, 15)]);
    expect(split).toEqual(run(null, 40, 0));
  });
  it("speeding up the overloaded step cuts late orders, and the labels agree", () => {
    const base = run(null);
    const auto = run(DEFAULT_AUTOMATIONS["payment-check"]);
    const w = compare(base, auto, orders.length, costs);
    expect(w.lateAvoided.median).toBeGreaterThan(0);
    expect(w.automated.lateCount.median).toBeLessThan(w.baseline.lateCount.median);
    const other = compare(base, run(DEFAULT_AUTOMATIONS["label-printing"]), orders.length, costs);
    expect(Math.abs(other.lateAvoided.median)).toBeLessThan(w.lateAvoided.median);
  });
  it("picks the run whose late count sits at the median", () => {
    const s = run(null, 41);
    const at = closestRun(s.lateCount, [...s.lateCount].sort((a, b) => a - b)[20]!);
    expect(s.lateCount[at]).toBe([...s.lateCount].sort((a, b) => a - b)[20]);
  });
  it("rebuilds the same model for a chosen run", () => {
    const m = modelForRun(store, fit, 7, 3);
    expect(m.work.payment.meanMin).toBe(modelForRun(store, fit, 7, 3).work.payment.meanMin);
    expect(m.work.payment.meanMin).not.toBe(modelForRun(store, fit, 7, 4).work.payment.meanMin);
    expect(uniformAt(7, 3, 0x7fffff, 0)).toBeGreaterThan(0);
  });
});
