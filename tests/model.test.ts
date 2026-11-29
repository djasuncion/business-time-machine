import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { makeCalendar } from "../src/engine/calendar.ts";
import { lognormalFrom, remainingLognormal, uniformAt } from "../src/engine/random.ts";
import type { CleanEvent, EventType } from "../src/model/clean.ts";
import { backtest } from "../src/model/backtest.ts";
import { drawFit, fitLognormal, fitModel, type Fit } from "../src/model/fit.ts";
import { buildScenario, simulateMany, toInterval, toPrediction } from "../src/model/predict.ts";
import { parseDraft, toEventMap } from "../src/model/process-map.ts";
import { buildStore, loadDev, minuteOf, parseCompany, promisedByMinute, week1StartOf } from "../src/model/store.ts";
import { buildTimelines, openState } from "../src/model/timeline.ts";
import type { StepId } from "../src/engine/simulate.ts";

const DAY = 1440;
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const companyJson = JSON.parse(read("data/dev/company.json")) as Record<string, unknown>;
const ev = (recordId: string, step: StepId, type: EventType, atMin: number | null, orderId = "A"): CleanEvent => ({ recordId, orderId, step, type, atMin });

describe("timelines", () => {
  it("orders by record id and fills a missing time from the row before it", () => {
    const line = buildTimelines([ev("R3", "payment", "done", 620), ev("R1", "payment", "start", 600), ev("R2", "stock", "start", null, "B")], 1e6);
    expect(line.get("B")!.events[0]).toMatchObject({ atMin: 600, imputed: true });
    expect(line.get("A")!.events.map((e) => e.recordId)).toEqual(["R1", "R3"]);
  });
  it("hides everything at or after the cutoff", () => {
    const line = buildTimelines([ev("R1", "pack", "done", 600), ev("R2", "handoff", "collected", 990)], 990);
    expect(line.get("A")!.handoffAtMin).toBeNull();
    expect(buildTimelines([ev("R2", "handoff", "collected", 990)], 991).get("A")!.handoffAtMin).toBe(990);
  });
  it.each([
    ["payment", "start", 0, true], ["payment", "done", 1, false], ["stock", "start", 1, true], ["stock", "done", 2, false],
    ["proof", "start", 2, true], ["proof", "sent", 3, false], ["proof", "changes", 2, false], ["proof", "approved", 4, false],
    ["pack", "start", 4, true], ["pack", "done", 5, false],
  ] as const)("reads an order last seen at %s %s", (step, type, stage, inProgress) => {
    const line = buildTimelines([ev("R1", step, type, 600)], 1e6).get("A");
    expect(openState(line, 0)).toEqual({ stage, since: 600, inProgress });
  });
  it("treats an unseen order as waiting for payment and a collected one as closed", () => {
    expect(openState(undefined, 55)).toEqual({ stage: 0, since: 55, inProgress: false });
    expect(openState(buildTimelines([ev("R1", "handoff", "collected", 990)], 1e6).get("A"), 0)).toBeNull();
  });
});

describe("fitLognormal", () => {
  const sample = Array.from({ length: 4000 }, (_, i) => lognormalFrom(uniformAt(3, 0, i, 0), 160, 0.7));
  it("recovers the mean and spread", () => {
    const f = fitLognormal(sample);
    expect(Math.abs(f.meanMin / 160 - 1)).toBeLessThan(0.04);
    expect(Math.abs(f.sigma - 0.7)).toBeLessThan(0.03);
  });
  it("uses censored waits instead of dropping them", () => {
    const seen = sample.filter((v) => v < 200);
    const cut = sample.filter((v) => v >= 200).map(() => 200);
    const f = fitLognormal(seen, cut);
    expect(Math.abs(f.meanMin / 160 - 1)).toBeLessThan(0.06);
    expect(Math.abs(f.sigma - 0.7)).toBeLessThan(0.05);
    expect(fitLognormal(seen).meanMin).toBeLessThan(f.meanMin * 0.8);
    expect(f).toMatchObject({ n: 4000, censored: cut.length });
  });
  it("needs data", () => {
    expect(() => fitLognormal([5])).toThrow();
    expect(() => fitModel([], makeCalendar({ openMin: 540, closeMin: 1020, workdays: [0], closedDays: [], days: 7 }), 0)).toThrow();
  });
});

describe("remainingLognormal", () => {
  it("matches the plain distribution when nothing has passed", () => {
    expect(remainingLognormal(0.3, 160, 0.7, 0)).toBe(lognormalFrom(0.3, 160, 0.7));
  });
  it("agrees with brute-force conditioning", () => {
    const all = Array.from({ length: 60_000 }, (_, i) => lognormalFrom(uniformAt(9, 0, i, 0), 160, 0.7));
    const left = all.filter((v) => v > 150).map((v) => v - 150);
    const mean = left.reduce((a, b) => a + b, 0) / left.length;
    let drawn = 0;
    for (let i = 0; i < 20_000; i++) drawn += remainingLognormal(uniformAt(10, 0, i, 0), 160, 0.7, 150);
    expect(Math.abs(drawn / 20_000 / mean - 1)).toBeLessThan(0.05);
  });
  it("never goes negative", () => {
    expect(remainingLognormal(0.5, 10, 0, 30)).toBe(0);
    expect(remainingLognormal(0.5, 10, 0.2, 1e6)).toBeGreaterThanOrEqual(0);
  });
});

describe("store", () => {
  const company = parseCompany(companyJson);
  const week1 = week1StartOf(company);
  it("reads hours, staff and carrier cutoff", () => {
    const s = buildStore(company);
    expect(s).toMatchObject({ staff: [2, 1, 2, 2], cutoffMin: 990 });
    expect(s.calendar).toMatchObject({ openMin: 540, minutesPerDay: 480 });
  });
  it("counts minutes from week 1 and keeps orders on time through the promised date", () => {
    expect(minuteOf("2026-03-02T00:00:00-07:00", week1)).toBe(0);
    const by = promisedByMinute("2026-03-03", week1);
    expect(by).toBeGreaterThan(DAY + 1439);
    expect(by).toBeLessThan(2 * DAY);
  });
  it("rejects files that do not match", () => {
    expect(() => parseCompany({})).toThrow();
    expect(() => week1StartOf({ ...company, calendar: { ...company.calendar, week1Start: "soon" } })).toThrow();
    expect(() => minuteOf("soon", 0)).toThrow();
    expect(() => promisedByMinute("soon", 0)).toThrow();
    expect(() => buildStore({ ...company, carrier: { ...company.carrier, days: ["Mon"] } })).toThrow();
  });
});

describe("prediction on the dev data", () => {
  const map = toEventMap(parseDraft((JSON.parse(read("data/replay/process-map-draft.json")) as { rawOutput: string }).rawOutput));
  const dev = loadDev(companyJson, read("data/dev/orders.csv"), read("data/dev/events.csv"), map);

  it("accounts for every row in the log", () => {
    const { rows, kept, duplicates, unreadableTimes, unknownOrders } = dev.report;
    expect(kept + duplicates + unreadableTimes + unknownOrders).toBe(rows);
  });
  it("puts open orders first and scores only new ones", () => {
    const s = buildScenario(dev.orders, buildTimelines(dev.events, 7 * DAY), 7 * DAY, () => true);
    const firstNew = s.scored.indexOf(true);
    expect(firstNew).toBeGreaterThan(0);
    s.orders.forEach((o, i) => {
      expect(s.scored[i]).toBe(i >= firstNew);
      expect(o.placedAtMin < 7 * DAY).toBe(i < firstNew);
    });
  });
  it("does not change when later events change", () => {
    const firstLater = Math.min(...dev.events.filter((e) => e.atMin !== null && e.atMin >= 7 * DAY).map((e) => Number(e.recordId.slice(1))));
    const trimmed = { ...dev, events: dev.events.filter((e) => Number(e.recordId.slice(1)) < firstLater) };
    const a = backtest(dev, 7 * DAY, 14 * DAY, 20, 5);
    const b = backtest(trimmed, 7 * DAY, 14 * DAY, 20, 5);
    expect(b.prediction).toEqual(a.prediction);
    expect(b.actual).not.toEqual(a.actual);
  });
  it("is reproducible and seed-dependent", () => {
    const p = (seed: number) => backtest(dev, 7 * DAY, 14 * DAY, 20, seed).prediction;
    expect(p(5)).toEqual(p(5));
    expect(p(5)).not.toEqual(p(6));
  });
  it("reports progress and refuses a scenario with nothing to score", () => {
    const line = buildTimelines(dev.events, 7 * DAY);
    const fit = fitModel(line.values(), dev.store.calendar, 7 * DAY);
    const runs: number[] = [];
    const scenario = buildScenario(dev.orders, line, 7 * DAY, () => true);
    const stats = simulateMany(dev.store, fit, scenario, { runs: 3, seed: 1, automation: null, onRun: (r) => runs.push(r) });
    expect(runs).toEqual([0, 1, 2]);
    expect(toPrediction(stats).lateRate).toEqual(toInterval(stats.lateRate));
    expect(() => simulateMany(dev.store, fit, { ...scenario, scored: scenario.scored.map(() => false) }, { runs: 1, seed: 1, automation: null })).toThrow();
  });
});

describe("drawFit", () => {
  const d = { meanMin: 10, sigma: 0.5, n: 100, censored: 0 };
  const fit: Fit = { work: { payment: d, stock: d, proof: d, pack: d }, customerWait: d, changesRate: 0.1, answers: 100 };
  it("returns the fitted values at the middle draw", () => {
    const m = drawFit(fit, () => 0.5);
    expect(m.work.payment.meanMin).toBeCloseTo(10, 6);
    expect(m.changesRate).toBeCloseTo(0.1, 6);
  });
  it("spreads by the standard error and keeps the changes rate possible", () => {
    const hi = drawFit(fit, () => 0.975);
    expect(hi.customerWait.meanMin).toBeCloseTo(10 * Math.exp(1.96 * 0.05), 2);
    expect(drawFit({ ...fit, answers: 1 }, () => 0.001).changesRate).toBe(0);
    expect(drawFit({ ...fit, answers: 1, changesRate: 0.5 }, () => 0.999).changesRate).toBe(0.9);
  });
});
