// Writes src/generated/site-data.json for the page. The holdout is included only after it has been scored.
// With --fixture=open or --fixture=missed it writes made-up weeks 3 and 4 for browser tests instead.
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { simulateRun, STAGES } from "../src/engine/simulate.ts";
import { evaluateMarks } from "../src/model/gate.ts";
import { median, summarizeLate } from "../src/model/metrics.ts";
import { modelForRun } from "../src/model/predict.ts";
import { monthScenario } from "../src/model/whatif.ts";
import { computeFreeze, fitProject, has, loadProject, readJson, readText, RUNS, SEED, writeJson } from "./project.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const fixture = process.argv.find((a) => a.startsWith("--fixture="))?.slice(10) ?? null;
const DAY = 1440;

function fixtureHoldout() {
  const dev = loadProject(root);
  const iso = (min: number): string => new Date((dev.week1StartMin + min - 420) * 60000).toISOString().replace(/\.\d+Z$/, "-07:00");
  const arrivals = dev.orders.map((o, i) => ({ orderId: `FX-${i}`, placedAtMin: o.placedAtMin + 14 * DAY, promisedByMin: o.promisedByMin + 14 * DAY }));
  const scenario = monthScenario(arrivals);
  const r = simulateRun(modelForRun(dev.store, fitProject(dev), SEED, 0), scenario.orders, null, SEED, 0);
  const names = { payment: ["start", "done"], stock: ["start", "done"], proof: ["start", "sent"], wait: [null, "approved"], pack: ["start", "done"] } as const;
  const events = scenario.ids.flatMap((orderId, i) =>
    [
      ...STAGES.flatMap((stage, k) => {
        const end = r.stageEndMin[i * STAGES.length + k]!;
        const [first, last] = names[stage];
        const step = stage === "wait" ? "proof" : stage;
        const begin = Math.max(end - r.stageWorkMin[i * STAGES.length + k]!, scenario.orders[i]!.placedAtMin);
        return [...(first ? [{ orderId, step, type: first, at: iso(begin) }] : []), { orderId, step, type: last, at: iso(end) }];
      }),
      { orderId, step: "handoff", type: "collected", at: iso(r.handoffAtMin[i]!) },
    ],
  );
  const done = scenario.orders.map((o, i) => ({ ...o, handoffAtMin: r.handoffAtMin[i]! }));
  const actual = { lateRate: summarizeLate(done).lateRate, medianCycleMin: median(done.map((o) => o.handoffAtMin - o.placedAtMin)) };
  const off = fixture === "missed" ? 0.2 : 0;
  const prediction = {
    lateRate: { p5: actual.lateRate + off - 0.04, median: actual.lateRate + off, p95: actual.lateRate + off + 0.04 },
    medianCycleMin: { p5: actual.medianCycleMin * 0.95, median: actual.medianCycleMin, p95: actual.medianCycleMin * 1.05 },
  };
  const freezeHash = "fixture";
  return {
    freezeHash,
    score: { freezeHash, runs: RUNS, seed: SEED, scoredOrders: done.length, prediction, actual, marks: evaluateMarks(prediction, actual) },
    holdout: {
      inputs: {
        cutoffAt: iso(14 * DAY),
        openOrders: [],
        arrivals: arrivals.map((a) => ({ orderId: a.orderId, placedAt: iso(a.placedAtMin), promisedShipDate: iso(Math.floor(a.promisedByMin / DAY) * DAY).slice(0, 10) })),
      },
      expected: {
        scoredOrders: done.length,
        lateCount: summarizeLate(done).lateCount,
        lateRate: actual.lateRate,
        medianCycleHours: actual.medianCycleMin / 60,
        orders: scenario.ids.map((orderId, i) => ({ orderId, handoffAt: iso(r.handoffAtMin[i]!) })),
        events: events.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)),
      },
    },
  };
}

function realHoldout() {
  if (!has(root, "eval/freeze.json") || !has(root, "eval/score.json")) return { freezeHash: null, score: null, holdout: null };
  return {
    freezeHash: computeFreeze(root).hash,
    score: readJson(root, "eval/score.json"),
    holdout: { inputs: readJson(root, "eval/holdout/inputs.json"), expected: readJson(root, "eval/holdout/expected.json") },
  };
}

mkdirSync(new URL("../src/generated/", import.meta.url), { recursive: true });
writeJson(root, "src/generated/site-data.json", {
  fixture: fixture !== null,
  company: readJson(root, "data/dev/company.json"),
  ordersCsv: readText(root, "data/dev/orders.csv"),
  eventsCsv: readText(root, "data/dev/events.csv"),
  draft: readJson(root, "data/replay/process-map-draft.json"),
  fit: readJson(root, "data/model/fitted.json"),
  runs: RUNS,
  seed: SEED,
  ...(fixture ? fixtureHoldout() : realHoldout()),
});
console.log("site data written", fixture ? `(test fixture: ${fixture})` : "(real data)");
