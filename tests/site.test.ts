import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fitProject, loadProject, readJson, readText, RUNS, SEED } from "../scripts/project.ts";
import { evaluateMarks } from "../src/model/gate.ts";
import { toEventMap } from "../src/model/process-map.ts";
import { scheduleOf } from "../src/model/store.ts";
import {
  actualTracks,
  buildSite,
  chosen,
  defaultAssumptions,
  isEdited,
  laneAt,
  lastMinute,
  mapProblems,
  mayRun,
  monthOrders,
  refit,
  simulatedTracks,
  storeFor,
  type SiteData,
  type Track,
} from "../src/site/site.ts";

const root = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const dev = loadProject(root);
const fit = fitProject(dev);
const schedule = scheduleOf(dev.company);
const interval = (v: number) => ({ p5: v, median: v, p95: v });
const prediction = { lateRate: interval(0.2), medianCycleMin: interval(3000) };
const actual = { lateRate: 0.2, medianCycleMin: 3000 };
const marks = evaluateMarks(prediction, actual);

// Made-up weeks 3 and 4, not the real holdout.
const holdout = {
  inputs: { cutoffAt: "2026-03-16T00:00:00-07:00", openOrders: [], arrivals: [{ orderId: "X-1", placedAt: "2026-03-16T08:00:00-07:00", promisedShipDate: "2026-03-17" }] },
  expected: {
    scoredOrders: 1,
    lateCount: 0,
    lateRate: 0,
    medianCycleHours: 32.5,
    orders: [{ orderId: "X-1", handoffAt: "2026-03-17T16:30:00-07:00" }],
    events: [{ orderId: "X-1", step: "pack", type: "done", at: "2026-03-17T11:00:00-07:00" }],
  },
};
const base: SiteData = {
  fixture: true,
  company: readJson(root, "data/dev/company.json"),
  ordersCsv: readText(root, "data/dev/orders.csv"),
  eventsCsv: readText(root, "data/dev/events.csv"),
  draft: JSON.parse(readFileSync(new URL("../data/replay/process-map-draft.json", import.meta.url), "utf8")) as SiteData["draft"],
  fit,
  runs: RUNS,
  seed: SEED,
  freezeHash: null,
  score: null,
  holdout: null,
};
const scored: SiteData = { ...base, freezeHash: "h", holdout, score: { freezeHash: "h", marks, prediction, actual, runs: 1, scoredOrders: 1 } };

describe("the only door to what-if results", () => {
  it("needs both a confirmed map and an open gate", () => {
    const open = buildSite(scored);
    expect(mayRun(open, true)).toBe(true);
    expect(mayRun(open, false)).toBe(false);
  });
  it.each<[string, SiteData]>([
    ["nothing is scored", base],
    ["the score is missing", { ...scored, score: null }],
    ["the hash differs", { ...scored, freezeHash: "other" }],
    ["a mark is missed", { ...scored, score: { ...scored.score!, marks: marks.map((m, i) => (i === 3 ? { ...m, pass: false } : m)) } }],
    ["pass flags were edited onto a missed result", { ...scored, score: { ...scored.score!, actual: { lateRate: 0.5, medianCycleMin: 3000 } } }],
    ["there is no holdout", { ...scored, holdout: null }],
  ])("stays shut when %s", (_, data) => {
    expect(mayRun(buildSite(data), true)).toBe(false);
  });
  it("has no weeks 3 and 4 orders to replay before scoring", () => {
    expect(monthOrders(buildSite(base))).toEqual([]);
  });
});

describe("process map", () => {
  it("cannot be confirmed once a step has nothing mapped to it", () => {
    const map = toEventMap(buildSite(base).draft);
    expect(mapProblems(map)).toEqual([]);
    const noHandoff = Object.fromEntries(Object.entries(map).map(([k, t]) => [k, t.step === "handoff" ? { step: "pack" as const, type: "done" as const } : t]));
    expect(mapProblems(noHandoff)).toEqual(["nothing is mapped to handoff collected"]);
  });
  it("passes the code checks and refits to the saved fit", () => {
    const site = buildSite(base);
    expect(site.flags).toEqual([]);
    expect(refit(site.dev)).toEqual(fit);
  });
});

describe("assumptions", () => {
  const a = defaultAssumptions(fit, [2, 1, 2, 2], schedule);
  it("rebuilds the same store from the defaults, and a different one after an edit", () => {
    expect(storeFor(schedule, a)).toEqual(dev.store);
    const later = storeFor(schedule, { staff: a.staff, hours: { ...a.hours, closeHour: 18, cutoffHour: 17.5 } });
    expect(later.cutoffMin).toBe(1050);
    expect(later.calendar.minutesPerDay).toBe(540);
  });
  it("starts from the values in the spec", () => {
    expect(chosen(a, "proof-reminders").costs).toEqual({ setup: 500, monthly: 60, staffHour: 25, lateOrder: 15 });
    expect(chosen(a, "payment-check").automation).toMatchObject({ coverage: 0.8, timeMultiplier: 0.1, failureRate: 0.03, failureExtraMin: 20 });
  });
  it("calls only process and map changes unchecked", () => {
    const edit = (f: (x: typeof a) => void) => {
      const next = structuredClone(a);
      f(next);
      return isEdited(next, a, false);
    };
    expect(edit(() => {})).toBe(false);
    expect(edit((x) => (x.lateOrder = 99))).toBe(false);
    expect(edit((x) => (x.automations["payment-check"].coverage = 0.1))).toBe(false);
    expect(edit((x) => (x.fit.work.pack.meanMin += 1))).toBe(true);
    expect(edit((x) => (x.staff[0] = 5))).toBe(true);
    expect(isEdited(a, a, true)).toBe(true);
    expect(edit((x) => (x.hours.cutoffHour = 18))).toBe(true);
  });
  it("does not let an edit reach the defaults", () => {
    const x = defaultAssumptions(fit, [1, 1, 1, 1], schedule);
    x.automations["payment-check"].coverage = 0;
    expect(defaultAssumptions(fit, [1, 1, 1, 1], schedule).automations["payment-check"].coverage).toBe(0.8);
  });
});

describe("replay", () => {
  const site = buildSite(scored);
  const tracks = actualTracks(site);

  it("covers all four weeks in order of placement", () => {
    expect(tracks).toHaveLength(site.dev.orders.length + 1);
    expect(tracks.every((t, i) => i === 0 || t.placedAtMin >= tracks[i - 1]!.placedAtMin)).toBe(true);
  });

  it("collects an order whose collection was logged without a time", () => {
    const untimed = new Set(site.dev.events.filter((e) => e.type === "collected" && e.atMin === null).map((e) => e.orderId));
    expect(untimed.size).toBeGreaterThan(0);
    const ids = monthOrders(site).map((o) => o.orderId);
    for (const id of untimed) expect(Number.isFinite(tracks[ids.indexOf(id)]!.ends[4]!)).toBe(true);
  });

  it("moves a ticket through the columns and marks it late once the promise passes", () => {
    const t: Track = { placedAtMin: 10, promisedByMin: 100, ends: [20, 30, 40, 50, 200] };
    const at = (min: number) => laneAt([t], min);
    expect(at(5).columns.every((c) => c.total === 0)).toBe(true);
    expect(at(10).columns[0]).toEqual({ total: 1, late: 0 });
    expect(at(35).columns[2]).toEqual({ total: 1, late: 0 });
    expect(at(60).columns[4]).toEqual({ total: 1, late: 0 });
    expect(at(101)).toMatchObject({ late: 1, out: 0 });
    expect(at(101).columns[4]).toEqual({ total: 1, late: 1 });
    expect(at(200)).toMatchObject({ late: 1, out: 1 });
    expect(laneAt([{ ...t, promisedByMin: 500 }], 300)).toMatchObject({ late: 0, out: 1 });
  });

  it("ends no earlier than week 4", () => {
    expect(lastMinute([])).toBe(28 * 1440);
    expect(lastMinute([{ placedAtMin: 0, promisedByMin: 0, ends: [0, 0, 0, 0, 50000] }])).toBe(50000);
  });

  it("builds a simulated lane for the same orders, never moving backwards", () => {
    const a = defaultAssumptions(fit, [2, 1, 2, 2], schedule);
    const sim = simulatedTracks(site.dev.store, fit, monthOrders(site), chosen(a, "label-printing").automation, SEED, 3);
    expect(sim).toHaveLength(tracks.length);
    expect(sim.every((t) => t.ends.every((e, i) => e >= (i === 0 ? t.placedAtMin : t.ends[i - 1]!)))).toBe(true);
  });
});
